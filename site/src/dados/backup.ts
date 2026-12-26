// Cópia de segurança de tudo, menos a base de busca, que volta ao importar o save.
// O arquivo restaurado é entrada não confiável: tamanho limitado e cada registro validado antes de gravar.
import { z } from 'zod'
import {
  ATRIBUTOS, esquemaAtuacao, esquemaContas, esquemaJogador, esquemaLesao, esquemaLinhaTabela, esquemaMovimento, esquemaNegocio,
  esquemaProposta, esquemaProximoJogo, esquemaTotalDaConta,
} from '../contrato/arquivoSave'
import { SLIDERS_LIGADOS } from '../estrutura/recursos'
import { FORMACOES, MOEDAS, novoRegistro, type Preferencia } from './modelos'
import { emTransacao, repos, type Repositorio } from './repositorios'

/**
 * A 2 acrescentou `apelidos` aos jogadores; a 3, o que o save traz a mais às importações. Tudo opcional: os arquivos
 * da 1 e da 2 são lidos como estão.
 */
export const VERSAO_ESQUEMA = 3
const VERSOES_LIDAS: unknown[] = [1, 2, VERSAO_ESQUEMA]
export const LIMITE_BACKUP = 50 * 1024 * 1024
/** Teto de cada lista, com muita folga sobre uma carreira longa. */
const LIMITE_REGISTROS = 50_000
export const COPIAS_NA_PASTA = 5
export const COPIAS_DE_SEGURANCA = 3
export const JOGOS_ENTRE_BACKUPS = 10

const MENSAGENS = {
  grande: 'O arquivo é grande demais para ser um backup. Nada mudou. Escolha o arquivo baixado pelo site.',
  formato: 'Este não é um backup deste site. Nada mudou. Escolha o arquivo que começa com "tenerife-".',
  versao: 'Este backup foi feito por uma versão mais nova do site. Nada mudou. Recarregue a página e tente de novo.',
  invalido: 'O backup está danificado ou foi alterado. Nada mudou. Escolha outra cópia.',
  semPasta: 'Este navegador não grava cópias numa pasta. Baixe a cópia.',
  permissao: 'O navegador não liberou a pasta. Tente de novo e permita a gravação, ou baixe a cópia.',
  pasta: 'Não foi possível gravar na pasta. Confira se ela existe e tem espaço, ou escolha outra.',
}

export class ErroBackup extends Error {
  override readonly name = 'ErroBackup'
  readonly codigo: keyof typeof MENSAGENS

  constructor(codigo: keyof typeof MENSAGENS, causa?: unknown) {
    super(MENSAGENS[codigo], { cause: causa })
    this.codigo = codigo
  }
}

// Esquemas. Campo desconhecido é recusado; a conferência de tipos mais abaixo impede que um campo novo dos
// modelos fique de fora. Mudar o formato pede VERSAO_ESQUEMA nova (há um teste que cobra).
const texto = z.string().max(20_000)
const chave = z.string().min(1).max(500)
const numero = z.number()
const opcional = texto.optional()

const registro = {
  id: chave,
  natureza: z.enum(['real', 'jogo', 'ficcao']),
  entrada: z.enum(['manual', 'importada', 'gerada']),
  fonte: texto.nullable(),
  criadoEm: z.iso.datetime({ offset: true }),
  arquivado: z.boolean(),
}
const de = <F extends z.ZodRawShape>(campos: F) => z.strictObject({ ...registro, ...campos })

const ref = { jogadorId: numero, jogadorChave: chave }
/** Referência em registros que podem não ter a chave. */
const refSolta = { jogadorId: numero, jogadorChave: opcional }
const titulares = z.record(z.string(), numero.nullable())
const formacao = z.enum(FORMACOES)
const tipoDePartida = z.enum(['liga', 'copa', 'amistoso'])
const mando = z.enum(['casa', 'fora'])
const detalhes = z.record(z.string(), z.unknown())

// Os do contrato do save descartam campos a mais; aqui eles também são recusados.
const atributos = z.strictObject(esquemaJogador.shape.atributos.shape)
const jogadorDoSave = z.strictObject({ ...esquemaJogador.shape, atributos })

const jogadorGuardado = jogadorDoSave.extend({
  nascimento: esquemaJogador.shape.nascimento.nullable(),
  potencial: esquemaJogador.shape.potencial.nullable(),
  idadeInformada: numero.nullable().optional(),
})

const esquemas = {
  jogadores: de({
    jogadorId: numero,
    jogador: jogadorGuardado,
    noElenco: z.boolean(),
    numero: z.int().min(1).max(99).nullable(),
    nomeCorrigido: texto.nullable(),
    apelidos: z.array(texto).optional(),
  }),
  fotos: de({ ...ref, data: texto, temporadaId: chave, jogador: jogadorDoSave }),
  classificacoes: de({ data: texto, temporadaId: chave, linhas: z.array(z.strictObject(esquemaLinhaTabela.shape)) }),
  importacoes: de({
    dataCarreira: texto,
    geradoEm: texto,
    sha256: texto,
    temporadaId: chave,
    descartados: numero,
    incompletos: z.array(numero),
    estatisticasLidas: z.boolean(),
    cedidos: z.array(chave),
    jogosNaoLidos: z.array(z.strictObject({ data: texto, tipo: tipoDePartida.nullable() })),
    avisos: z.array(texto),
    verba: numero.nullable().optional(),
    verbaInicial: numero.nullable().optional(),
    verbaSalarial: numero.nullable().optional(),
    proximosJogos: z.array(z.strictObject(esquemaProximoJogo.shape)).nullable().optional(),
    lesoes: z.array(z.strictObject(esquemaLesao.shape)).nullable().optional(),
    propostas: z.array(z.strictObject(esquemaProposta.shape)).nullable().optional(),
    negocios: z.array(z.strictObject(esquemaNegocio.shape)).nullable().optional(),
    contas: z
      .strictObject({
        ...esquemaContas.shape,
        totais: z.array(z.strictObject(esquemaTotalDaConta.shape)).nullable(),
        movimentos: z.array(z.strictObject(esquemaMovimento.shape)),
      })
      .nullable()
      .optional(),
  }),
  temporadas: de({
    inicio: texto,
    fim: texto.nullable(),
    encerrada: z.boolean(),
    resumo: z
      .strictObject({
        jogos: numero,
        vitorias: numero,
        empates: numero,
        derrotas: numero,
        golsPro: numero,
        golsContra: numero,
        posicao: numero.nullable(),
        parcial: z.boolean().optional(),
      })
      .nullable(),
    posicaoDigitada: numero.nullable(),
    verbaTransferencias: numero.nullable(),
    fimNaoImportado: z.boolean().optional(),
  }),
  partidas: de({
    chaveSave: texto.nullable(),
    atuacoes: z.array(z.strictObject(esquemaAtuacao.shape).omit({ id: true }).extend(ref)),
    atuacoesCompletas: z.boolean(),
    temporadaId: chave,
    adversario: texto,
    mando,
    competicao: texto,
    tipo: tipoDePartida,
    data: texto.nullable(),
    rodada: numero.nullable(),
    golsPro: numero.nullable(),
    golsContra: numero.nullable(),
    escalacao: z
      .strictObject({ formacao, titulares, jogadorChaves: z.record(z.string(), texto.nullable()).optional() })
      .nullable(),
    gols: z.array(
      z.strictObject({
        ...refSolta,
        assistenciaId: numero.nullable(),
        assistenciaChave: opcional,
        minuto: numero.nullable(),
      }),
    ),
    lesoes: z.array(z.strictObject({ ...refSolta, descricao: texto.nullable() })),
    cartoes: z.array(z.strictObject({ ...refSolta, cor: z.enum(['amarelo', 'vermelho']), minuto: numero.nullable() })),
    sliderVersaoId: texto.nullable(),
    observacao: texto.nullable().optional(),
    rascunho: z.boolean(),
  }),
  taticas: de({ nome: texto, formacao, titulares, ativa: z.boolean() }),
  observados: de({
    ...ref,
    prioridade: z.enum(['alta', 'media', 'baixa']),
    preco: numero.nullable(),
    precoMaximo: numero.nullable(),
    anotacao: texto.nullable(),
  }),
  transferencias: de({
    ...refSolta,
    nome: texto.nullable(),
    sentido: z.enum(['entrada', 'saida']),
    tipo: z.enum(['compra', 'venda', 'emprestimo', 'livre']),
    valor: numero.nullable(),
    salario: numero.nullable(),
    clube: texto.nullable(),
    data: texto,
    temporadaId: chave,
    janela: z.enum(['verao', 'inverno']),
    justificativa: texto.nullable(),
    naVerbaDoSave: z.boolean().optional(),
  }),
  lancamentos: de({
    temporadaId: chave,
    tipo: z.enum(['compra', 'venda', 'outro']),
    valor: numero,
    descricao: texto.nullable(),
    data: texto,
    transferenciaId: texto.nullable(),
  }),
  alertas: de({
    regra: z.enum(['saldo', 'emprestados', 'veteranos', 'salario', 'encaixe', 'vendaProtegida']),
    mensagem: texto,
    dados: detalhes,
    transferenciaId: texto.nullable(),
    temporadaId: chave,
    data: texto,
    justificativa: texto.nullable(),
  }),
  metas: de({ temporadaId: chave, descricao: texto, situacao: z.enum(['aberta', 'cumprida', 'naoCumprida']) }),
  sliders: de({
    nome: texto,
    conjuntoId: texto,
    dificuldade: texto,
    minutosPorTempo: numero.nullable(),
    valores: z.record(z.string(), z.strictObject({ usuario: numero.nullable(), cpu: numero.nullable() })),
    ativa: z.boolean(),
  }),
  acontecimentos: de({
    tipo: z.enum(['resultado', 'sequencia', 'transferencia', 'alerta', 'meta', 'marco', 'fimDeTemporada']),
    data: texto,
    temporadaId: chave,
    refId: chave,
    dados: detalhes,
  }),
  textos: de({ acontecimentoId: chave, modeloId: chave, texto, desatualizado: z.boolean() }),
  preferencias: de({ valor: z.unknown() }),
}

type Nome = Exclude<keyof typeof repos, 'base'>
const NOMES = Object.keys(esquemas) as Nome[]

/** Preferências com formato próprio: um valor torto quebraria as telas. */
const pesosDaFuncao = z.partialRecord(z.enum(ATRIBUTOS), numero)
const VALORES_DE_PREFERENCIA: Record<string, z.ZodType> = {
  pesos: z.strictObject(
    Object.fromEntries(
      ['goleiro', 'zagueiro', 'lateral', 'volante', 'meiaCentral', 'meiaAberto', 'meiaOfensivo', 'atacante'].map(
        (funcao) => [funcao, pesosDaFuncao],
      ),
    ),
  ),
  moeda: z.enum(MOEDAS),
  /** As marcações da lista de sliders (Sliders.tsx): por conjunto ou versão. */
  'sliders-conferidos': z.record(z.string(), z.array(texto)),
  filosofia: z.strictObject({
    maximoEmprestados: numero,
    maximoReforcos30: numero,
    exigirSaldoNaoNegativo: z.boolean(),
    protegidos: z.array(numero),
  }),
}

const ROTULOS: Record<Nome, string> = {
  jogadores: 'Jogadores',
  fotos: 'Fotos de jogadores',
  classificacoes: 'Classificações',
  importacoes: 'Importações',
  temporadas: 'Temporadas',
  partidas: 'Jogos',
  taticas: 'Táticas',
  observados: 'Observados',
  transferencias: 'Transferências',
  lancamentos: 'Lançamentos',
  alertas: 'Alertas',
  metas: 'Metas',
  sliders: SLIDERS_LIGADOS ? 'Sliders' : 'Ajustes do jogo',
  acontecimentos: 'Acontecimentos',
  textos: 'Textos',
  preferencias: 'Preferências',
}

type Conferido = { registro: { id: string; valor?: unknown } } | { campo: string }

const caminho = ({ issues }: z.ZodError) => {
  const [problema] = issues
  const extra = problema?.code === 'unrecognized_keys' ? problema.keys[0] : undefined
  return [...(problema?.path ?? []), ...(extra ? [extra] : [])].join('.')
}

/** A regra única de um registro do backup, usada ao exportar e ao restaurar. */
function conferir(nome: Nome, item: unknown): Conferido {
  const resultado = esquemas[nome].safeParse(item)
  if (!resultado.success) return { campo: caminho(resultado.error) }
  const registro: { id: string; valor?: unknown } = resultado.data
  if (nome === 'preferencias' && !local(registro) && Object.hasOwn(VALORES_DE_PREFERENCIA, registro.id)) {
    const valor = VALORES_DE_PREFERENCIA[registro.id]!.safeParse(registro.valor)
    if (!valor.success) return { campo: `valor.${caminho(valor.error)}` }
  }
  return { registro }
}

/** Um resumo das regras, para o teste que cobra VERSAO_ESQUEMA nova quando elas mudam. */
export function formatoDoBackup(): string {
  return JSON.stringify([NOMES.map((n) => [n, esquemas[n]]), Object.entries(VALORES_DE_PREFERENCIA)], (_, v) =>
    v instanceof z.ZodType ? z.toJSONSchema(v, { unrepresentable: 'any' }) : v,
  ).replace(/"(pattern|\$schema)":"(\\.|[^"\\])*",?/g, '')
}

// Conferência em tempo de compilação: os esquemas e os modelos têm exatamente os mesmos campos.
type Completo<T> = T extends (infer U)[]
  ? Completo<U>[]
  : T extends object
    ? { [K in keyof T]-?: Completo<T[K]> }
    : T
type Igual<A, B> = [Completo<A>] extends [Completo<B>] ? ([Completo<B>] extends [Completo<A>] ? true : false) : false
type Modelo<N extends Nome> = (typeof repos)[N] extends Repositorio<infer T> ? T : never
type Divergentes = { [N in Nome]: Igual<z.infer<(typeof esquemas)[N]>, Modelo<N>> extends true ? never : N }[Nome]
/** Se o `tsc` acusar esta linha, o repositório citado mudou em modelos.ts: atualize o esquema acima. */
const SEM_DIVERGENCIA: [Divergentes] extends [never] ? true : Divergentes = true
void SEM_DIVERGENCIA

// O que é só deste navegador (a pasta escolhida, a cópia de antes da restauração) não entra no backup.
const PREFIXO_LOCAL = 'backup:'
const ESTADO = `${PREFIXO_LOCAL}estado`
const SEGURANCA = `${PREFIXO_LOCAL}seguranca`
const local = (r: { id: string }) => r.id.startsWith(PREFIXO_LOCAL)

interface Estado {
  ultimoEm: string | null
  pasta?: Pasta
}

async function lerEstado(): Promise<Estado> {
  return ((await repos.preferencias.obter(ESTADO))?.valor as Estado | undefined) ?? { ultimoEm: null }
}

const preferenciaLocal = (id: string, valor: unknown): Preferencia => ({
  ...novoRegistro('jogo', 'gerada'),
  id,
  valor,
})

function anotar(mudanca: Partial<Estado>): Promise<void> {
  return emTransacao(async () => {
    await repos.preferencias.salvar(preferenciaLocal(ESTADO, { ...(await lerEstado()), ...mudanca }))
  })
}

/** Chame depois de entregar uma cópia ao usuário. */
export const registrarBackup = (em = new Date().toISOString()) => anotar({ ultimoEm: em })

type Dados = Record<Nome, { id: string }[]>

/** Tudo o que entra no backup. Só lê: serve também dentro de `useRepo`, que não admite transação de escrita. */
async function reunir(): Promise<Dados> {
  const dados = {} as Dados
  for (const nome of NOMES) {
    const lista: { id: string }[] = await repos[nome].listar({ arquivados: true })
    dados[nome] = lista.filter((r) => !local(r))
  }
  return dados
}

/** O mesmo, numa transação, para o arquivo sair de um instante só. */
const lerDados = () => emTransacao(reunir)

const montar = (dados: Dados, agora: Date) =>
  JSON.stringify({ formato: 'tenerife-backup', versao: VERSAO_ESQUEMA, geradoEm: agora.toISOString(), dados })

const gerar = async (agora = new Date()) => montar(await lerDados(), agora)

const comoArquivo = (conteudo: string) => new Blob([conteudo], { type: 'application/json' })

export async function exportar(): Promise<Blob> {
  return comoArquivo(await gerar())
}

const NOMEIAM = ['nome', 'descricao', 'mensagem', 'adversario'] as const

/**
 * O que faria uma cópia de agora ser recusada na restauração, uma frase por registro. A cópia é entregue
 * assim mesmo: melhor um arquivo com um registro a consertar do que nenhum.
 */
export async function registrosComProblema(): Promise<string[]> {
  const dados = await reunir()
  const problemas: string[] = []
  for (const nome of NOMES) {
    if (dados[nome].length > LIMITE_REGISTROS) problemas.push(`${ROTULOS[nome]}: registros demais.`)
    for (const original of dados[nome]) {
      // Como o arquivo vai ser lido: NaN e infinito viram "null", e isso também é um problema.
      let perdido = ''
      const gravado: unknown = JSON.parse(
        JSON.stringify(original, (chave, v) => {
          if (typeof v === 'number' && !Number.isFinite(v)) perdido = chave
          return v as unknown
        }),
      )
      const resultado = conferir(nome, gravado)
      const campo = perdido || ('campo' in resultado ? resultado.campo : null)
      if (campo === null) continue
      const qual = NOMEIAM.map((c) => (original as Record<string, unknown>)[c]).find((v) => typeof v === 'string' && v)
      problemas.push(`${ROTULOS[nome]}: “${String(qual ?? original.id).slice(0, 40)}”, campo ${campo}.`)
    }
  }
  if (new Blob([montar(dados, new Date())]).size > LIMITE_BACKUP) problemas.push('A cópia passou do tamanho máximo.')
  return problemas
}

export function baixavel(dia = new Date(), nome = 'backup'): string {
  const dois = (n: number) => String(n).padStart(2, '0')
  return `tenerife-${nome}-${dia.getFullYear()}-${dois(dia.getMonth() + 1)}-${dois(dia.getDate())}.json`
}

type Listas = { [N in Nome]: Modelo<N>[] }

const campo = (valor: unknown, nome: string): unknown =>
  typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>)[nome] : undefined

async function ler(arquivo: Blob): Promise<{ geradoEm: string; dados: Listas }> {
  if (arquivo.size > LIMITE_BACKUP) throw new ErroBackup('grande')
  let conteudo: unknown
  try {
    conteudo = JSON.parse(await arquivo.text())
  } catch (erro) {
    throw new ErroBackup('formato', erro)
  }
  if (campo(conteudo, 'formato') !== 'tenerife-backup') throw new ErroBackup('formato')
  // Antes do resto: uma versão futura pode ter outra forma.
  const versao = campo(conteudo, 'versao')
  if (typeof versao === 'number' && versao > VERSAO_ESQUEMA) throw new ErroBackup('versao')

  const geradoEm = z.iso.datetime().safeParse(campo(conteudo, 'geradoEm'))
  const listas = campo(conteudo, 'dados')
  if (!VERSOES_LIDAS.includes(versao) || !geradoEm.success || typeof listas !== 'object' || listas === null) {
    throw new ErroBackup('invalido')
  }
  const estranho = (objeto: object, conhecidos: readonly string[]) =>
    Object.keys(objeto).some((chave) => !conhecidos.includes(chave))
  if (estranho(conteudo as object, ['formato', 'versao', 'geradoEm', 'dados']) || estranho(listas, NOMES)) {
    throw new ErroBackup('invalido')
  }

  const dados: Record<string, { id: string; valor?: unknown }[]> = {}
  for (const nome of NOMES) {
    const lista = campo(listas, nome)
    if (!Array.isArray(lista) || lista.length > LIMITE_REGISTROS) throw new ErroBackup('invalido', nome)
    const ids = new Set<string>()
    dados[nome] = lista.map((item) => {
      const resultado = conferir(nome, item)
      if ('campo' in resultado) throw new ErroBackup('invalido', `${nome}.${resultado.campo}`)
      if (ids.has(resultado.registro.id)) throw new ErroBackup('invalido', `${nome}: id repetido`)
      ids.add(resultado.registro.id)
      return resultado.registro
    })
  }
  dados.preferencias = dados.preferencias!.filter((r) => !local(r))
  return { geradoEm: geradoEm.data, dados: dados as unknown as Listas }
}

/** Valida o arquivo sem gravar nada e diz o que há nele, para o usuário confirmar. */
export async function conferirBackup(arquivo: Blob): Promise<{ geradoEm: string; jogos: number; jogadores: number }> {
  const { geradoEm, dados } = await ler(arquivo)
  return { geradoEm, jogos: dados.partidas.filter((p) => !p.rascunho).length, jogadores: dados.jogadores.length }
}

// As cópias de antes das restaurações, da mais nova para a mais antiga. `restaurado` é o que a última
// restauração deixou: se nada mudou desde então, restaurar de novo não gasta uma das três vagas.
interface Seguranca {
  restaurado: string
  copias: { em: string; texto: string }[]
}

async function lerSeguranca(): Promise<Seguranca> {
  const guardada = (await repos.preferencias.obter(SEGURANCA))?.valor as Seguranca | undefined
  return guardada ?? { restaurado: '', copias: [] }
}

/**
 * Troca tudo pelo conteúdo do arquivo, numa transação só; a base de busca fica.
 * Antes, guarda os dados atuais: veja `copiasDeSeguranca`.
 */
export async function restaurar(arquivo: Blob): Promise<void> {
  const { geradoEm, dados } = await ler(arquivo)
  await emTransacao(async () => {
    const antes = await lerDados()
    const seguranca = await lerSeguranca()
    const vale = JSON.stringify(antes) !== seguranca.restaurado && NOMES.some((nome) => antes[nome].length > 0)
    for (const nome of NOMES) {
      const repo = repos[nome] as unknown as Repositorio<Modelo<'preferencias'>>
      const atuais = await repo.listar({ arquivados: true })
      await repo.remover(atuais.filter((r) => !local(r)).map((r) => r.id))
      await repo.salvar(dados[nome] as unknown as Preferencia[])
    }
    const agora = new Date()
    const nova = vale ? [{ em: agora.toISOString(), texto: montar(antes, agora) }] : []
    await repos.preferencias.salvar(
      preferenciaLocal(SEGURANCA, {
        restaurado: JSON.stringify(await lerDados()),
        copias: [...nova, ...seguranca.copias].slice(0, COPIAS_DE_SEGURANCA),
      }),
    )
    // Os dados de agora são os do arquivo, que já é um backup.
    await anotar({ ultimoEm: geradoEm })
  })
}

/** Os dados que havia antes das últimas restaurações, da mais nova para a mais antiga. */
export async function copiasDeSeguranca(): Promise<{ em: string; arquivo: Blob }[]> {
  return (await lerSeguranca()).copias.map(({ em, texto }) => ({ em, arquivo: comoArquivo(texto) }))
}

export async function situacaoBackup() {
  const { ultimoEm, pasta } = await lerEstado()
  const partidas = await repos.partidas.listar()
  return {
    ultimoEm,
    pasta: pasta?.name ?? null,
    jogosDesde: partidas.filter((p) => !p.rascunho && (ultimoEm === null || p.criadoEm > ultimoEm)).length,
    /** Quando cada cópia de antes de uma restauração foi guardada; identifica qual baixar. */
    copiasDeSeguranca: (await lerSeguranca()).copias.map((c) => c.em),
  }
}

// Cópias numa pasta (File System Access, no Chrome e no Edge). Estes tipos não vêm no TypeScript.
type Permissao = 'granted' | 'denied' | 'prompt'

export interface Pasta {
  name: string
  queryPermission(opcoes: { mode: 'readwrite' }): Promise<Permissao>
  requestPermission(opcoes: { mode: 'readwrite' }): Promise<Permissao>
  getFileHandle(
    nome: string,
    opcoes?: { create: boolean },
  ): Promise<{
    getFile(): Promise<{ size: number }>
    createWritable(): Promise<{ write(dados: Blob): Promise<void>; close(): Promise<void>; abort(): Promise<void> }>
  }>
  removeEntry(nome: string): Promise<void>
  keys(): AsyncIterable<string>
}

type EscolherPasta = (opcoes: { id: string; mode: 'readwrite' }) => Promise<Pasta>

const escolhedor = () => (globalThis as { showDirectoryPicker?: EscolherPasta }).showDirectoryPicker

export const gravaEmPasta = () => escolhedor() !== undefined

// Só arquivos com este nome são apagados na rotação; os baixados à mão têm outro.
const COPIA = /^tenerife-copia-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/

/** Grava uma cópia nova e, só depois, apaga as que passam das cinco mais novas. */
export async function gravarNaPasta(pasta: Pasta, agora = new Date()): Promise<void> {
  const modo = { mode: 'readwrite' } as const
  if ((await pasta.queryPermission(modo)) !== 'granted' && (await pasta.requestPermission(modo)) !== 'granted') {
    throw new ErroBackup('permissao')
  }
  const conteudo = comoArquivo(await gerar(agora))
  const nome = `tenerife-copia-${agora.toISOString().replace(/[:.]/g, '-')}.json`
  let criado = false
  try {
    const arquivo = await pasta.getFileHandle(nome, { create: true })
    criado = true
    const escrita = await arquivo.createWritable()
    try {
      await escrita.write(conteudo)
      await escrita.close()
    } catch (erro) {
      await escrita.abort().catch(() => {})
      throw erro
    }
  } catch (erro) {
    // O arquivo já existe, vazio, antes da primeira escrita.
    if (criado) await pasta.removeEntry(nome).catch(() => {})
    throw new ErroBackup('pasta', erro)
  }
  // A cópia está gravada: daqui em diante, nada vira "falhou ao gravar".
  await apagarAntigas(pasta, nome).catch(() => {})
}

/** Mantém a recém-gravada, mesmo com o relógio atrasado, e as quatro outras de nome mais novo. */
async function apagarAntigas(pasta: Pasta, gravada: string): Promise<void> {
  const outras: string[] = []
  for await (const nome of pasta.keys()) {
    if (nome === gravada || !COPIA.test(nome)) continue
    // Arquivo vazio é resto de gravação interrompida: não ocupa vaga de cópia boa.
    const tamanho = await pasta.getFileHandle(nome).then((a) => a.getFile()).then((a) => a.size).catch(() => 0)
    if (tamanho > 0) outras.push(nome)
  }
  for (const velha of outras.sort().slice(0, -(COPIAS_NA_PASTA - 1))) {
    await pasta.removeEntry(velha).catch(() => {})
  }
}

/** Pede a pasta das cópias, grava a primeira e lembra a escolha. Precisa vir de um clique. */
export async function vincularArquivo(): Promise<void> {
  const escolher = escolhedor()
  if (!escolher) throw new ErroBackup('semPasta')
  const pasta = await escolher({ id: 'tenerife-backup', mode: 'readwrite' })
  const agora = new Date()
  await gravarNaPasta(pasta, agora)
  await anotar({ pasta, ultimoEm: agora.toISOString() })
}

/** Mais uma cópia na pasta já escolhida. Precisa vir de um clique: o navegador pode pedir permissão de novo. */
export async function salvarNaPasta(): Promise<void> {
  const { pasta } = await lerEstado()
  if (!pasta) throw new ErroBackup('pasta')
  const agora = new Date()
  await gravarNaPasta(pasta, agora)
  await registrarBackup(agora.toISOString())
}
