// O banco no navegador (IndexedDB). Só a pasta `dados` usa o Dexie.
import Dexie, { type Table } from 'dexie'

export const NOMES = [
  'jogadores', 'fotos', 'classificacoes', 'base', 'importacoes', 'temporadas', 'partidas', 'taticas',
  'observados', 'transferencias', 'lancamentos', 'alertas', 'metas', 'sliders', 'acontecimentos', 'textos',
  'preferencias',
] as const

export const db = new Dexie('tenerife-career-hub')

export const VERSAO_BANCO = 1

// Migrações numeradas: mudança de esquema entra como version(2), sem alterar a 1, e VERSAO_BANCO acompanha.
db.version(VERSAO_BANCO).stores(Object.fromEntries(NOMES.map((nome) => [nome, 'id'])))

// O Dexie abre um banco de versão maior sem reclamar. Um site antigo não pode mexer nele, nem na primeira
// abertura nem na reabertura depois que outra aba atualiza o banco. A versão nativa é a do Dexie vezes 10.
db.on(
  'ready',
  () => {
    const instalada = Math.floor(db.backendDB().version / 10)
    if (instalada > VERSAO_BANCO) throw new ErroArmazenamento('versao', `banco na versão ${instalada}`)
  },
  true,
)

export const tabela = <T>(nome: (typeof NOMES)[number]): Table<T, string> => db.table<T, string>(nome)

const MENSAGENS = {
  cheio: 'Não há espaço para salvar. Nada foi gravado. Libere espaço no computador ou no navegador e tente de novo.',
  bloqueado:
    'O navegador não deixou acessar os dados salvos. Saia da janela anônima, permita que este site guarde dados e recarregue a página.',
  versao: 'Os dados foram salvos por uma versão mais nova do site. Recarregue a página para atualizar.',
  falha:
    'O navegador falhou ao acessar os dados salvos. Recarregue a página e tente de novo. Se continuar, reinicie o navegador.',
}

export class ErroArmazenamento extends Error {
  override readonly name = 'ErroArmazenamento'
  readonly codigo: keyof typeof MENSAGENS

  constructor(codigo: keyof typeof MENSAGENS, causa: unknown) {
    super(MENSAGENS[codigo], { cause: causa })
    this.codigo = codigo
  }
}

const CODIGOS: Record<string, keyof typeof MENSAGENS> = {
  QuotaExceededError: 'cheio',
  SecurityError: 'bloqueado',
  InvalidStateError: 'falha',
  UnknownError: 'falha',
  OpenFailedError: 'bloqueado',
  MissingAPIError: 'bloqueado',
  DatabaseClosedError: 'bloqueado',
  VersionError: 'versao',
}

/**
 * O Dexie embrulha o erro do navegador em `inner` e, nas gravações em lista, em `failures`.
 * O mais interno diz a causa.
 */
function codigoDe(erro: unknown): keyof typeof MENSAGENS | undefined {
  if (!(erro instanceof Error || erro instanceof DOMException)) return undefined
  if (erro instanceof ErroArmazenamento) return erro.codigo
  const { inner, failures } = erro as { inner?: unknown; failures?: unknown[] }
  return [inner, ...(failures ?? [])].map(codigoDe).find(Boolean) ?? CODIGOS[erro.name]
}

/** Troca falhas do armazenamento por ErroArmazenamento; os demais erros passam como vieram. */
export async function protegido<T>(operacao: () => PromiseLike<T>): Promise<T> {
  try {
    return await operacao()
  } catch (erro) {
    if (erro instanceof ErroArmazenamento) throw erro
    const codigo = codigoDe(erro)
    throw codigo ? new ErroArmazenamento(codigo, erro) : erro
  }
}
