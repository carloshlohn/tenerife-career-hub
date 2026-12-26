// Lê o arquivo do leitor. É entrada não confiável: tamanho limitado, hash conferido e formato validado.
import {
  esquemaCabecalho,
  esquemaDados,
  esquemaJogador,
  esquemaLinha,
  type Cabecalho,
  type DadosSave,
  type JogadorSave,
} from '../contrato/arquivoSave'

export const LIMITE_DESCOMPACTADO = 60 * 1024 * 1024

/** Tamanho máximo de cada lista, com folga sobre o que um save real tem. */
export const LIMITES = {
  linhas: 40_000,
  colunas: 100,
  elencoIds: 200,
  partidas: 100,
  inicioTemporada: 200,
  classificacao: 100,
  incompletos: 200,
  avisos: 50,
  numeros: 60,
  jogosNaoLidos: 100,
  proximosJogos: 200,
  lesoes: 200,
  propostas: 2_000,
  negocios: 2_000,
}
/** Dentro de `contas`. */
const LIMITE_DAS_CONTAS = 200
export const MAXIMO_ATUACOES = 40

const MENSAGENS = {
  corrompido: 'O arquivo está danificado. Gere o arquivo de novo com o leitor e escolha o novo.',
  versao: 'Este arquivo é de outra versão. Atualize o leitor e o site, gere o arquivo de novo e escolha o novo.',
  clube: 'Este arquivo não é de uma carreira com o CD Tenerife. Escolha o arquivo da carreira do Tenerife.',
  grande: 'O arquivo é grande demais para ser um save. Escolha o arquivo gerado pelo leitor.',
  navegador:
    'Este navegador não conseguiu ler o arquivo. Atualize o navegador, confira se o arquivo continua na mesma pasta e escolha-o de novo.',
  mudou:
    'Outra importação foi feita depois desta prévia, talvez em outra aba. Nada foi gravado. Escolha o arquivo de novo para ver a prévia atual.',
  formato: 'Este não é um arquivo do leitor. Escolha o arquivo que começa com "tenerife-" e termina em ".json.gz".',
}

export class ErroImportacao extends Error {
  override readonly name = 'ErroImportacao'
  readonly codigo: keyof typeof MENSAGENS

  constructor(codigo: keyof typeof MENSAGENS, causa?: unknown) {
    super(MENSAGENS[codigo], { cause: causa })
    this.codigo = codigo
  }
}

// Nomes que o navegador usa quando não consegue abrir o arquivo (movido, sem permissão).
const FALHAS_DE_LEITURA = new Set(['NotReadableError', 'NotFoundError', 'NotAllowedError', 'SecurityError'])

/** Descompacta em pedaços e para assim que passa do limite. */
async function descompactar(arquivo: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const pedacos: Uint8Array[] = []
  let total = 0
  try {
    const inicio = new Uint8Array(await arquivo.slice(0, 2).arrayBuffer())
    if (inicio[0] !== 0x1f || inicio[1] !== 0x8b) throw new ErroImportacao('formato')

    const leitor = arquivo.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
    for (;;) {
      const { done, value } = await leitor.read()
      if (done) break
      total += value.length
      if (total > LIMITE_DESCOMPACTADO) {
        await leitor.cancel()
        throw new ErroImportacao('grande')
      }
      pedacos.push(value)
    }
  } catch (erro) {
    if (erro instanceof ErroImportacao) throw erro
    const semAcesso = erro instanceof Error && FALHAS_DE_LEITURA.has(erro.name)
    throw new ErroImportacao(semAcesso ? 'navegador' : 'corrompido', erro)
  }

  const texto = new Uint8Array(total)
  let posicao = 0
  for (const pedaco of pedacos) {
    texto.set(pedaco, posicao)
    posicao += pedaco.length
  }
  return texto
}

function lerJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch (erro) {
    throw new ErroImportacao('formato', erro)
  }
}

interface Esquema<T> {
  safeParse(valor: unknown): { success: true; data: T } | { success: false; error: Error }
}

function validar<T>(esquema: Esquema<T>, valor: unknown): T {
  const resultado = esquema.safeParse(valor)
  if (!resultado.success) throw new ErroImportacao('formato', resultado.error)
  return resultado.data
}

const campo = (valor: unknown, nome: string): unknown =>
  typeof valor === 'object' && valor !== null ? (valor as Record<string, unknown>)[nome] : undefined

function lerCabecalho(bytes: Uint8Array): Cabecalho {
  const cabecalho = lerJson(bytes)
  if (campo(cabecalho, 'formato') !== 'tenerife-save') throw new ErroImportacao('formato')
  // Antes do resto: uma versão futura pode ter outro cabeçalho.
  if (campo(cabecalho, 'versao') !== 2 || campo(cabecalho, 'edicao') !== 'FC27') throw new ErroImportacao('versao')
  return validar(esquemaCabecalho, cabecalho)
}

/** Só a primeira linha, sem descompactar o resto: diz de quando é um arquivo sem abri-lo inteiro. */
export async function lerCabecalhoDe(arquivo: Blob): Promise<Cabecalho> {
  const leitor = arquivo.stream().pipeThrough(new DecompressionStream('gzip')).getReader()
  let lido = new Uint8Array(0)
  for (;;) {
    const { done, value } = await leitor.read()
    if (done) throw new ErroImportacao('formato')
    const quebra = value.indexOf(0x0a)
    const novo = new Uint8Array(lido.length + (quebra < 0 ? value.length : quebra))
    novo.set(lido)
    novo.set(quebra < 0 ? value : value.subarray(0, quebra), lido.length)
    lido = novo
    if (quebra >= 0 || lido.length > 10_000) break
  }
  // O resto não interessa: cancelar pode falhar num fluxo pela metade, e não importa.
  void leitor.cancel().catch(() => {})
  return lerCabecalho(lido)
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const resumo = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return Array.from(resumo, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function conferirLimite(lista: string, itens: unknown, limite: number): void {
  if (Array.isArray(itens) && itens.length > limite) {
    throw new ErroImportacao('formato', `lista ${lista} acima do limite`)
  }
}

function conferirTamanhos(conteudo: unknown): void {
  for (const [lista, limite] of Object.entries(LIMITES)) conferirLimite(lista, campo(conteudo, lista), limite)
  const contas = campo(conteudo, 'contas')
  for (const lista of ['totais', 'movimentos']) conferirLimite(lista, campo(contas, lista), LIMITE_DAS_CONTAS)
  const partidas = campo(conteudo, 'partidas')
  if (!Array.isArray(partidas)) return
  for (const partida of partidas) conferirLimite('atuacoes', campo(partida, 'atuacoes'), MAXIMO_ATUACOES)
}

/** Uma partida ou um jogador contado duas vezes estragaria os totais da temporada. */
function conferirRepetidos({ partidas }: DadosSave): void {
  const repete = (valores: unknown[]) => new Set(valores).size < valores.length
  if (repete(partidas.map((p) => p.chave))) throw new ErroImportacao('formato', 'partida repetida')
  if (partidas.some((p) => repete(p.atuacoes.map((a) => a.id)))) {
    throw new ErroImportacao('formato', 'jogador repetido numa partida')
  }
}

/** Monta os jogadores e conta os que não têm o mínimo para o site usar. */
function lerJogadores({ colunas, linhas }: DadosSave): { jogadores: JogadorSave[]; descartados: number } {
  const indices = Object.keys(esquemaJogador.shape).map((nome) => [nome, colunas.indexOf(nome)] as const)
  if (indices.some(([, indice]) => indice < 0)) throw new ErroImportacao('formato')

  const jogadores: JogadorSave[] = []
  for (const linha of linhas) {
    if (linha.length !== colunas.length) throw new ErroImportacao('formato')
    const jogador = validar(esquemaLinha, Object.fromEntries(indices.map(([nome, indice]) => [nome, linha[indice]])))
    const { id, nascimento, overall, potencial } = jogador
    if (id === null || nascimento === null || overall === null || potencial === null) continue
    jogadores.push({ ...jogador, id, nascimento, overall, potencial })
  }

  const descartados = linhas.length - jogadores.length
  // Acima de 1%, o problema é do arquivo, não de um jogador.
  if (descartados * 100 > linhas.length) throw new ErroImportacao('formato', `${descartados} linhas sem dados`)
  return { jogadores, descartados }
}

export async function lerArquivo(
  arquivo: Blob,
): Promise<{ cabecalho: Cabecalho; dados: DadosSave; jogadores: JogadorSave[]; descartados: number }> {
  // Fora de https (ou em navegador antigo) estas APIs não existem; o arquivo não tem culpa.
  if (!globalThis.DecompressionStream || !globalThis.crypto?.subtle) throw new ErroImportacao('navegador')

  const texto = await descompactar(arquivo)
  const quebra = texto.indexOf(0x0a)
  if (quebra < 0) throw new ErroImportacao('formato')

  const cabecalho = lerCabecalho(texto.subarray(0, quebra))
  const corpo = texto.subarray(quebra + 1)
  if ((await sha256(corpo)) !== cabecalho.sha256) throw new ErroImportacao('corrompido')

  const conteudo = lerJson(corpo)
  const clube = campo(conteudo, 'clubeId')
  if (typeof clube === 'number' && clube !== 260) throw new ErroImportacao('clube')
  conferirTamanhos(conteudo)
  const dados = validar(esquemaDados, conteudo)
  conferirRepetidos(dados)

  return { cabecalho, dados, ...lerJogadores(dados) }
}
