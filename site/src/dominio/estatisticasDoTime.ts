// Números do elenco e do time nos jogos de uma temporada. Só o que o save traz; ausente é null, nunca zero.
import { POSICOES, type LinhaTabela, type Posicao } from '../contrato/arquivoSave'
import type { Partida } from '../dados/modelos'
import { somar, type Numeros } from './estatisticas'
import { jogosEncerrados, resultadoDe, type Jogado, type Resultado } from './mar'
import { pontosDe, resumir, TENERIFE } from './temporada'

export const FILTROS = ['oficiais', 'amistosos', 'todos'] as const
export type FiltroDeJogos = (typeof FILTROS)[number]

/** Os jogos encerrados da temporada, em ordem. */
export const jogosDoFiltro = (partidas: Partida[], temporadaId: string, filtro: FiltroDeJogos): Jogado[] =>
  jogosEncerrados(partidas, temporadaId).filter((j) => filtro === 'todos' || (j.tipo === 'amistoso') === (filtro === 'amistosos'))

/** Oficiais, a não ser que só haja amistosos. */
export const filtroPadrao = (partidas: Partida[], temporadaId: string): FiltroDeJogos =>
  jogosDoFiltro(partidas, temporadaId, 'oficiais').length === 0 && jogosDoFiltro(partidas, temporadaId, 'amistosos').length > 0
    ? 'amistosos' : 'oficiais'

type Atuacao = Partida['atuacoes'][number]
const soma = (valores: number[]) => valores.reduce((total, valor) => total + valor, 0)
function agrupar<T, C>(itens: T[], por: (item: T) => C): Map<C, T[]> {
  const grupos = new Map<C, T[]>()
  for (const item of itens) grupos.set(por(item), [...(grupos.get(por(item)) ?? []), item])
  return grupos
}
const media = (valores: number[]) => (valores.length > 0 ? soma(valores) / valores.length : null)

/** Se em algum jogo pode faltar o que alguém fez: tudo o que sai das atuações fica parcial. */
export const faltaAtuacao = (jogos: Partida[]) => jogos.some((j) => !j.atuacoesCompletas || j.atuacoes.length === 0)

export interface NumerosDoJogador extends Numeros {
  jogadorId: number
  participacoes: number
  /** Gols e assistências a cada 90 minutos, só nos jogos com os minutos; `null` sem nenhum. */
  porNoventa: number | null
  melhorNota: number | null
  melhorNotaExata: boolean
}

/** Por `jogadorChave`, só quem entrou em campo. */
export function numerosPorJogador(jogos: Jogado[]): Map<string, NumerosDoJogador> {
  const atuacoes = agrupar(jogos.flatMap((j) => j.atuacoes), (a) => a.jogadorChave)
  return new Map([...atuacoes].map(([chave, dele]) => {
    const numeros = somar(dele)
    const comMinutos = dele.filter((a) => a.minutos !== null)
    const minutos = soma(comMinutos.map((a) => a.minutos!))
    const melhor = dele.filter((a) => a.nota !== null).sort((a, b) => b.nota! - a.nota! || Number(b.notaExata) - Number(a.notaExata))[0]
    return [chave, {
      ...numeros,
      jogadorId: dele[0]!.jogadorId,
      participacoes: numeros.gols + numeros.assistencias,
      porNoventa: minutos > 0 ? (soma(comMinutos.map((a) => a.gols + a.assistencias)) * 90) / minutos : null,
      melhorNota: melhor?.nota ?? null,
      melhorNotaExata: melhor?.notaExata ?? true,
    }]
  }))
}

export interface Destaque {
  valor: number
  /** Mais de um quando há empate. */
  chaves: string[]
}

export interface Destaques {
  artilheiros: Destaque | null
  garcons: Destaque | null
  melhorNota: Destaque | null
  /** Alguém tem nota, mesmo sem chegar ao mínimo de jogos. */
  temNotas: boolean
  /** Quantos jogos a maior nota média exige. */
  minimoDeJogos: number
  maisMinutos: Destaque | null
}

export function destaques(jogos: Jogado[]): Destaques {
  const numeros = [...numerosPorJogador(jogos)]
  const comAtuacoes = jogos.filter((j) => j.atuacoes.length > 0).length
  // Um terço dos jogos, e pelo menos dois: uma tarde inspirada não vira a melhor média.
  const minimoDeJogos = Math.min(comAtuacoes, Math.max(2, Math.ceil(comAtuacoes / 3)))
  const maior = (valorDe: (n: NumerosDoJogador) => number | null): Destaque | null => {
    const valor = Math.max(0, ...numeros.map(([, n]) => valorDe(n) ?? 0))
    return valor > 0 ? { valor, chaves: numeros.filter(([, n]) => valorDe(n) === valor).map(([chave]) => chave) } : null
  }
  return {
    artilheiros: maior((n) => n.gols),
    garcons: maior((n) => n.assistencias),
    melhorNota: maior((n) => (n.jogos >= minimoDeJogos ? n.nota : null)),
    temNotas: numeros.some(([, n]) => n.nota !== null),
    minimoDeJogos,
    maisMinutos: maior((n) => n.minutos),
  }
}

export interface Desempenho {
  jogos: number
  vitorias: number
  empates: number
  derrotas: number
  golsPro: number
  golsContra: number
  /** Pontos ganhos sobre os possíveis, de 0 a 1. As médias e ele são `null` sem jogos. */
  aproveitamento: number | null
  golsProPorJogo: number | null
  golsContraPorJogo: number | null
  semSofrer: number
  semMarcar: number
}

export function desempenho(jogos: Jogado[]): Desempenho {
  const { posicao: _, ...resumo } = resumir(jogos)
  const porJogo = (total: number) => (jogos.length > 0 ? total / jogos.length : null)
  return {
    ...resumo,
    aproveitamento: porJogo(pontosDe({ ...resumo, posicao: null }) / 3),
    golsProPorJogo: porJogo(resumo.golsPro),
    golsContraPorJogo: porJogo(resumo.golsContra),
    semSofrer: jogos.filter((j) => j.golsContra === 0).length,
    semMarcar: jogos.filter((j) => j.golsPro === 0).length,
  }
}

/** A média das notas de quem jogou; `null` sem nenhuma. */
export const notaDoJogo = (jogo: Partida) => media(jogo.atuacoes.flatMap((a) => (a.nota === null ? [] : [a.nota])))
/** A média das notas dos jogos: cada jogo pesa o mesmo. */
export const mediaDoTime = (jogos: Jogado[]) => media(jogos.map(notaDoJogo).filter((n) => n !== null))

/** Pelo saldo; depois, por quem fez mais gols; depois, o mais recente. `jogos` em ordem. */
export function melhorEPior(jogos: Jogado[]): { vitoria: Jogado | null; derrota: Jogado | null } {
  const maior = (resultado: Resultado) =>
    jogos.filter((j) => resultadoDe(j) === resultado).reverse().sort((a, b) =>
      Math.abs(b.golsPro - b.golsContra) - Math.abs(a.golsPro - a.golsContra) || b.golsPro + b.golsContra - (a.golsPro + a.golsContra),
    )[0] ?? null
  return { vitoria: maior('V'), derrota: maior('D') }
}

export interface Sequencia {
  resultado: Resultado
  /** Quantas vezes seguidas o último resultado se repetiu. */
  jogos: number
  semPerder: number
  semVencer: number
}

export function sequenciaAtual(jogos: Jogado[]): Sequencia | null {
  const resultados = jogos.map(resultadoDe).reverse()
  const ultimo = resultados[0]
  if (!ultimo) return null
  const ate = (parou: (r: Resultado) => boolean) => {
    const onde = resultados.findIndex(parou)
    return onde < 0 ? resultados.length : onde
  }
  return { resultado: ultimo, jogos: ate((r) => r !== ultimo), semPerder: ate((r) => r === 'D'), semVencer: ate((r) => r === 'V') }
}

export const porCompeticao = (jogos: Jogado[]): { nome: string; numeros: Desempenho }[] =>
  [...agrupar(jogos, (j) => j.competicao)].map(([nome, dela]) => ({ nome, numeros: desempenho(dela) }))

export interface ContraALiga {
  /** Gols por jogo do Tenerife. */
  media: number
  daLiga: number
  posicao: number
}

/** Ataque e defesa por jogo contra os da liga; `null` enquanto o Tenerife não estreia nela. */
export function comparadoALiga(tabela: LinhaTabela[]): { ataque: ContraALiga; defesa: ContraALiga; clubes: number } | null {
  const linhas = tabela.filter((l) => l.jogos > 0)
  const nossa = linhas.find((l) => l.clubeId === TENERIFE)
  if (!nossa) return null
  const comparar = (campo: 'golsPro' | 'golsContra', melhor: (a: number, b: number) => boolean): ContraALiga => {
    const minha = nossa[campo] / nossa.jogos
    return {
      media: minha,
      daLiga: soma(linhas.map((l) => l[campo])) / soma(linhas.map((l) => l.jogos)),
      posicao: 1 + linhas.filter((l) => melhor(l[campo] / l.jogos, minha)).length,
    }
  }
  return { ataque: comparar('golsPro', (a, b) => a > b), defesa: comparar('golsContra', (a, b) => a < b), clubes: linhas.length }
}

/** O que a divisão dos números precisa saber de cada jogador. */
export interface Atleta {
  /** A principal da ficha. */
  posicao: Posicao | null
  idadeEm: (data: string) => number | null
}

export interface Parte {
  jogadores: number
  /** `null` se ninguém da parte tem os minutos. */
  minutos: number | null
  faltamMinutos: boolean
  gols: number
  assistencias: number
  nota: number | null
}

function parte(atuacoes: Atuacao[]): Parte {
  const { minutos, faltamMinutos, gols, assistencias, nota } = somar(atuacoes)
  return { jogadores: new Set(atuacoes.map((a) => a.jogadorChave)).size, minutos, faltamMinutos, gols, assistencias, nota }
}

/** As siglas da ficha, do gol ao ataque. */
const ORDEM: readonly (Posicao | null)[] = [
  'GK', 'SW', 'RB', 'RWB', 'CB', 'RCB', 'LCB', 'LB', 'LWB', ...POSICOES.filter((p) => /M$/.test(p)), 'RW', 'LW', 'RF', 'CF', 'LF', 'RS', 'ST', 'LS', null,
]

/** Pela posição principal da ficha: a do jogo não vem para quem entrou no decorrer dele. */
export function divisaoPorPosicao(jogos: Jogado[], atletas: Map<string, Atleta>): (Parte & { posicao: Posicao | null })[] {
  return [...agrupar(jogos.flatMap((j) => j.atuacoes), (a) => atletas.get(a.jogadorChave)?.posicao ?? null)]
    .map(([posicao, dela]) => ({ posicao, ...parte(dela) }))
    .sort((a, b) => ORDEM.indexOf(a.posicao) - ORDEM.indexOf(b.posicao))
}

export const FAIXAS = ['ate21', 'de22a28', 'de29', 'semIdade'] as const
export type Faixa = (typeof FAIXAS)[number]

/** Pela idade no dia de cada jogo. A faixa sem idade só aparece quando há alguém nela. */
export function divisaoPorIdade(jogos: Jogado[], atletas: Map<string, Atleta>): (Parte & { faixa: Faixa })[] {
  const faixaDe = (chave: string, data: string | null): Faixa => {
    const anos = data === null ? null : (atletas.get(chave)?.idadeEm(data) ?? null)
    return anos === null ? 'semIdade' : anos <= 21 ? 'ate21' : anos <= 28 ? 'de22a28' : 'de29'
  }
  const grupos = agrupar(
    jogos.flatMap((j) => j.atuacoes.map((atuacao) => ({ atuacao, faixa: faixaDe(atuacao.jogadorChave, j.data) }))), (a) => a.faixa,
  )
  return FAIXAS.filter((f) => f !== 'semIdade' || grupos.has(f)).map((faixa) => ({
    faixa, ...parte((grupos.get(faixa) ?? []).map((a) => a.atuacao)),
  }))
}
