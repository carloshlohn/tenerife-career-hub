// A porta de entrada dos dados: telas, importação, backup e regras usam só `repos`, `emTransacao` e os modelos.
import Dexie from 'dexie'
import { db, protegido, tabela, type NOMES } from './banco'
import type * as M from './modelos'

export { ErroArmazenamento } from './banco'

export interface Repositorio<T extends M.Registro> {
  /** Sem ordem garantida. Os arquivados só vêm com `{ arquivados: true }`, junto com os demais. */
  listar(opcoes?: { arquivados?: boolean }): Promise<T[]>
  obter(id: string): Promise<T | undefined>
  /** Cria ou substitui o registro inteiro. Uma lista é gravada toda ou nada. */
  salvar(registros: M.NovoRegistro<T> | M.NovoRegistro<T>[]): Promise<void>
  /** Apaga de vez. Para esconder sem apagar, salve com `arquivado: true`. */
  remover(ids: string | string[]): Promise<void>
}

const completo = <T extends M.Registro>(registro: M.NovoRegistro<T>): T =>
  ({ ...registro, arquivado: registro.arquivado ?? false }) as T

const visiveis = <T extends M.Registro>(todos: T[], arquivados = false): T[] =>
  arquivados ? todos : todos.filter((registro) => !registro.arquivado)

function repositorio<T extends M.Registro>(nome: (typeof NOMES)[number]): Repositorio<T> {
  const itens = tabela<T>(nome)
  return {
    listar: ({ arquivados } = {}) => protegido(async () => visiveis(await itens.toArray(), arquivados)),
    obter: (id) => protegido(() => itens.get(id)),
    salvar: (registros) =>
      protegido(async () => {
        const lista = [registros].flat() as M.NovoRegistro<T>[]
        // A transação explícita impede que parte da lista fique gravada quando um registro falha.
        await db.transaction('rw', itens, () => itens.bulkPut(lista.map((r) => completo<T>(r))))
      }),
    remover: (ids) => protegido(() => itens.bulkDelete([ids].flat())),
  }
}

// A base de busca tem uns 22 mil jogadores: vai compactada, num registro só.
type BaseGuardada = Omit<M.Base, 'jogadores'> & { jogadores: Uint8Array<ArrayBuffer> }

async function transformar(
  bytes: Uint8Array<ArrayBuffer>,
  fluxo: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const entrada = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controle) {
      controle.enqueue(bytes)
      controle.close()
    },
  })
  return new Uint8Array(await new Response(entrada.pipeThrough(fluxo)).arrayBuffer())
}

// Dexie.waitFor mantém a transação aberta enquanto o navegador compacta.
async function compactar({ jogadores, ...resto }: M.Base): Promise<BaseGuardada> {
  const texto = new TextEncoder().encode(JSON.stringify(jogadores))
  return { ...resto, jogadores: await Dexie.waitFor(transformar(texto, new CompressionStream('gzip'))) }
}

async function descompactar({ jogadores, ...resto }: BaseGuardada): Promise<M.Base> {
  const texto = await Dexie.waitFor(transformar(jogadores, new DecompressionStream('gzip')))
  return { ...resto, jogadores: JSON.parse(new TextDecoder().decode(texto)) as M.Base['jogadores'] }
}

function repositorioDaBase(): Repositorio<M.Base> {
  const guardada = tabela<BaseGuardada>('base')
  const comum = repositorio<M.Base>('base')
  const obter = (id: string) =>
    protegido(async () => {
      const registro = await guardada.get(id)
      return registro && descompactar(registro)
    })
  return {
    obter,
    listar: ({ arquivados } = {}) =>
      protegido(async () => Promise.all(visiveis(await guardada.toArray(), arquivados).map(descompactar))),
    /** Substitui a base anterior. */
    salvar: (registros) =>
      protegido(async () => {
        const nova = [registros].flat().at(-1)
        if (!nova) return
        await db.transaction('rw', guardada, async () => {
          const compactada = await compactar(completo<M.Base>(nova))
          await guardada.clear()
          await guardada.put(compactada)
        })
      }),
    remover: comum.remover,
  }
}

export const repos = {
  jogadores: repositorio<M.Jogador>('jogadores'),
  fotos: repositorio<M.Foto>('fotos'),
  classificacoes: repositorio<M.Classificacao>('classificacoes'),
  base: repositorioDaBase(),
  importacoes: repositorio<M.Importacao>('importacoes'),
  temporadas: repositorio<M.Temporada>('temporadas'),
  partidas: repositorio<M.Partida>('partidas'),
  taticas: repositorio<M.Tatica>('taticas'),
  observados: repositorio<M.Observado>('observados'),
  transferencias: repositorio<M.Transferencia>('transferencias'),
  lancamentos: repositorio<M.Lancamento>('lancamentos'),
  alertas: repositorio<M.Alerta>('alertas'),
  metas: repositorio<M.Meta>('metas'),
  sliders: repositorio<M.VersaoSliders>('sliders'),
  acontecimentos: repositorio<M.Acontecimento>('acontecimentos'),
  textos: repositorio<M.Texto>('textos'),
  preferencias: repositorio<M.Preferencia>('preferencias'),
}

/**
 * Executa `f` numa transação que cobre todos os repositórios: se algo falhar, nada fica gravado.
 * Pode ser chamada dentro de outra. Dentro de `f`, espere (`await`) só chamadas a `repos` e a `emTransacao`:
 * esperar outra coisa (arquivo, rede, temporizador) encerra a transação antes da hora. Prepare esses dados antes.
 */
export function emTransacao<T>(f: () => Promise<T>): Promise<T> {
  // O Dexie só acompanha os `await` de uma função `async`: `emTransacao(() => ler())` fecharia a transação cedo.
  return protegido(() => db.transaction('rw', db.tables, async () => f()))
}
