// Evolução e números de cada jogador, calculados das fotos e das atuações guardadas.
// O que vem do save e o que foi digitado ficam em campos separados e nunca se somam.
import type { Atributo } from '../contrato/arquivoSave'
import type { Foto, Importacao, Partida, RefJogador } from '../dados/modelos'

export type CampoEvolucao = Atributo | 'overall'

export interface Ponto {
  data: string
  /** `null` interrompe a linha: não se sabe o valor naquela data. */
  valor: number | null
}

const valorNaFoto = (foto: Foto, campo: CampoEvolucao): number | null =>
  campo === 'overall' ? foto.jogador.overall : (foto.jogador.atributos[campo] ?? null)

/** Uma foto por data, da mais antiga à mais nova. Na mesma data, vale a gravada por último. */
export function fotosEmOrdem(fotos: Foto[]): Foto[] {
  const porData = new Map<string, Foto>()
  for (const foto of [...fotos].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))) porData.set(foto.data, foto)
  return [...porData.values()].sort((a, b) => a.data.localeCompare(b.data))
}

/** `fotos` são as de um jogador só. */
export function serieEvolucao(fotos: Foto[], campo: CampoEvolucao): Ponto[] {
  return fotosEmOrdem(fotos).map((foto) => ({ data: foto.data, valor: valorNaFoto(foto, campo) }))
}

export interface Mudanca extends RefJogador {
  antes: number
  depois: number
  /** `depois - antes`, no overall. */
  diferenca: number
}

/** Mudança de overall entre a primeira e a última foto da temporada, da maior alta à maior queda. */
export function maioresMudancas(fotos: Foto[], temporadaId: string): Mudanca[] {
  const porJogador = new Map<string, Foto[]>()
  for (const foto of fotos) {
    if (foto.temporadaId !== temporadaId) continue
    porJogador.set(foto.jogadorChave, [...(porJogador.get(foto.jogadorChave) ?? []), foto])
  }
  return [...porJogador.values()]
    .flatMap((doJogador) => {
      const emOrdem = fotosEmOrdem(doJogador)
      if (emOrdem.length < 2) return []
      const { jogadorId, jogadorChave } = emOrdem[0]!
      const antes = emOrdem[0]!.jogador.overall
      const depois = emOrdem.at(-1)!.jogador.overall
      return [{ jogadorId, jogadorChave, antes, depois, diferenca: depois - antes }]
    })
    .sort((a, b) => b.diferenca - a.diferenca || b.depois - a.depois || a.jogadorId - b.jogadorId)
}

export interface Numeros {
  jogos: number
  /** Soma dos conhecidos; `null` se nenhum jogo tem os minutos. */
  minutos: number | null
  gols: number
  assistencias: number
  /** Só faz sentido mostrar para goleiros. */
  semSofrerGol: number
  /** Média das notas conhecidas; `null` se não há nenhuma. */
  nota: number | null
  /** Alguma nota da média só existe arredondada no save. */
  notaArredondada: boolean
  /** Algum jogo sem os minutos: a soma é menor que a real. */
  faltamMinutos: boolean
}

export interface Digitados {
  gols: number
  assistencias: number
  amarelos: number
  vermelhos: number
  lesoes: number
}

export interface ResumoJogador {
  /** Do save, só jogos oficiais, uma linha por competição. */
  competicoes: { competicao: string; numeros: Numeros }[]
  /** Do save, soma dos jogos oficiais. */
  total: Numeros
  /** Do save; `null` se não jogou nenhum. */
  amistosos: Numeros | null
  /**
   * Gols e assistências digitados em jogos sem atuações do save; cartões e lesões, em qualquer jogo.
   * Separados como os do save, só com o que tem algum número.
   */
  digitados: { competicoes: { competicao: string; numeros: Digitados }[]; total: Digitados; amistosos: Digitados | null }
}

type Atuacao = Partida['atuacoes'][number]

export function somar(atuacoes: Atuacao[]): Numeros {
  const minutos = atuacoes.flatMap((a) => (a.minutos === null ? [] : [a.minutos]))
  const comNota = atuacoes.filter((a) => a.nota !== null)
  const soma = (valores: number[]) => valores.reduce((total, valor) => total + valor, 0)
  return {
    jogos: atuacoes.length,
    minutos: minutos.length > 0 || atuacoes.length === 0 ? soma(minutos) : null,
    gols: soma(atuacoes.map((a) => a.gols)),
    assistencias: soma(atuacoes.map((a) => a.assistencias)),
    semSofrerGol: atuacoes.filter((a) => a.semSofrerGol).length,
    nota: comNota.length > 0 ? soma(comNota.map((a) => a.nota!)) / comNota.length : null,
    notaArredondada: comNota.some((a) => !a.notaExata),
    faltamMinutos: minutos.length < atuacoes.length,
  }
}

/** Jogos da temporada que contam: sem rascunhos e sem repetir a mesma partida do save. */
function partidasDaTemporada(partidas: Partida[], temporadaId: string): Partida[] {
  const vistas = new Set<string>()
  return partidas.filter((p) => {
    if (p.temporadaId !== temporadaId || p.rascunho) return false
    if (p.chaveSave === null) return true
    if (vistas.has(p.chaveSave)) return false
    vistas.add(p.chaveSave)
    return true
  })
}

const nenhumDigitado = (): Digitados => ({ gols: 0, assistencias: 0, amarelos: 0, vermelhos: 0, lesoes: 0 })
const temNumero = (d: Digitados) => Object.values(d).some((n) => n > 0)

function acrescentar(soma: Digitados, outro: Digitados): Digitados {
  for (const campo of Object.keys(soma) as (keyof Digitados)[]) soma[campo] += outro[campo]
  return soma
}

function digitadosNa(partida: Partida, ehEle: (id: number | null, chave: string | undefined) => boolean): Digitados {
  const semSave = partida.atuacoes.length === 0
  const cartoes = (cor: 'amarelo' | 'vermelho') =>
    partida.cartoes.filter((c) => c.cor === cor && ehEle(c.jogadorId, c.jogadorChave)).length
  return {
    gols: semSave ? partida.gols.filter((g) => ehEle(g.jogadorId, g.jogadorChave)).length : 0,
    assistencias: semSave ? partida.gols.filter((g) => g.assistenciaId !== null && ehEle(g.assistenciaId, g.assistenciaChave)).length : 0,
    amarelos: cartoes('amarelo'),
    vermelhos: cartoes('vermelho'),
    lesoes: partida.lesoes.filter((l) => ehEle(l.jogadorId, l.jogadorChave)).length,
  }
}

/** Os números de um jogador na temporada. Sem a chave no registro digitado, vale o ID. */
export function resumoTemporada(jogador: RefJogador, partidas: Partida[], temporadaId: string): ResumoJogador {
  const ehEle = (id: number | null, chave: string | undefined) =>
    chave === undefined ? id === jogador.jogadorId : chave === jogador.jogadorChave

  const porCompeticao = new Map<string, Atuacao[]>()
  const oficiais: Atuacao[] = []
  const amistosos: Atuacao[] = []
  const digitados = new Map<string, Digitados>()
  const digitadosAmistosos = nenhumDigitado()
  const digitadosOficiais = nenhumDigitado()

  for (const partida of partidasDaTemporada(partidas, temporadaId)) {
    const atuacao = partida.atuacoes.find((a) => a.jogadorChave === jogador.jogadorChave)
    if (atuacao && partida.tipo === 'amistoso') amistosos.push(atuacao)
    else if (atuacao) {
      oficiais.push(atuacao)
      porCompeticao.set(partida.competicao, [...(porCompeticao.get(partida.competicao) ?? []), atuacao])
    }
    const nela = digitadosNa(partida, ehEle)
    if (partida.tipo === 'amistoso') acrescentar(digitadosAmistosos, nela)
    else if (temNumero(nela)) {
      acrescentar(digitadosOficiais, nela)
      const daCompeticao = digitados.get(partida.competicao) ?? nenhumDigitado()
      digitados.set(partida.competicao, acrescentar(daCompeticao, nela))
    }
  }

  return {
    competicoes: [...porCompeticao].map(([competicao, atuacoes]) => ({ competicao, numeros: somar(atuacoes) })),
    total: somar(oficiais),
    amistosos: amistosos.length > 0 ? somar(amistosos) : null,
    digitados: {
      competicoes: [...digitados].map(([competicao, numeros]) => ({ competicao, numeros })),
      total: digitadosOficiais,
      amistosos: temNumero(digitadosAmistosos) ? digitadosAmistosos : null,
    },
  }
}

/** Jogo do clube que o leitor não conseguiu exportar. Importação antiga não tem o campo. */
type ComNaoLidos = Omit<Importacao, 'jogosNaoLidos'> & { jogosNaoLidos?: { data: string; tipo: Partida['tipo'] | null }[] }

interface Fontes {
  partidas: Partida[]
  importacoes: ComNaoLidos[]
  temporadaId: string
  /** Jogos do Tenerife na última classificação, ou `null` sem ela. */
  jogosNaTabela: number | null
  /** O da temporada: a carreira passou dela sem um save do fim. */
  fimNaoImportado?: boolean
}

/**
 * Se os totais do jogador podem estar incompletos: a temporada acabou sem save do fim; há jogo que o leitor não
 * exportou; a tabela da liga tem mais jogos que os guardados; ou a última importação marcou o jogador e ele ainda
 * pode faltar em algum jogo guardado.
 */
export function totaisParciais(jogador: RefJogador, fontes: Fontes): { oficiais: boolean; amistosos: boolean } {
  const { temporadaId, jogosNaTabela } = fontes
  if (fontes.fimNaoImportado) return { oficiais: true, amistosos: true }
  const doSave = partidasDaTemporada(fontes.partidas, temporadaId).filter((p) => p.chaveSave !== null)
  const importacoes = fontes.importacoes
    .filter((i) => i.temporadaId === temporadaId)
    .sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
  // Um save posterior pode ter trazido o jogo que faltava.
  const faltando = importacoes
    .flatMap((i) => i.jogosNaoLidos ?? [])
    .filter((jogo) => !doSave.some((p) => p.data === jogo.data))
  const ultima = importacoes.at(-1)
  // O save veio sem estatísticas: nada garante que o guardado está em dia.
  if (ultima?.estatisticasLidas === false) return { oficiais: true, amistosos: true }
  const marcado = ultima?.incompletos.includes(jogador.jogadorId) ?? false
  // Sem a lista de não lidos ou sem jogo guardado, não há como dizer que o que faltava já chegou.
  const semProva = ultima?.jogosNaoLidos === undefined || doSave.length === 0
  const podeFaltar = (jogos: Partida[]) =>
    marcado &&
    (semProva || jogos.some((p) => !p.atuacoesCompletas && !p.atuacoes.some((a) => a.jogadorChave === jogador.jogadorChave)))

  const oficiais = doSave.filter((p) => p.tipo !== 'amistoso')
  return {
    oficiais:
      faltando.some((j) => j.tipo !== 'amistoso') ||
      (jogosNaTabela !== null && doSave.filter((p) => p.tipo === 'liga').length < jogosNaTabela) ||
      podeFaltar(oficiais),
    amistosos:
      faltando.some((j) => j.tipo === 'amistoso' || j.tipo === null) ||
      podeFaltar(doSave.filter((p) => p.tipo === 'amistoso')),
  }
}
