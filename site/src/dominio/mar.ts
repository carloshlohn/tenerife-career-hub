// A linha do mar: os jogos da liga em ordem e a forma da borda que eles desenham.
import type { Classificacao, Partida } from '../dados/modelos'
import { mesCurto } from './datas'

/** ID do Tenerife no arquivo de importação. */
const TENERIFE = 260

/** Partida encerrada: com placar. */
export type Jogado = Partida & { golsPro: number; golsContra: number }

export const jaJogada = (p: Partida): p is Jogado => !p.rascunho && p.golsPro !== null && p.golsContra !== null

/** Por data; sem data, no fim. Serve para jogos por disputar; os disputados usam `emOrdemDeJogo`. */
export const porData = (a: Partida, b: Partida) =>
  (a.data ?? '9999').localeCompare(b.data ?? '9999') || a.criadoEm.localeCompare(b.criadoEm)

const mesmaDisputa = (a: Partida, b: Partida) =>
  a.temporadaId === b.temporadaId && a.tipo === b.tipo && a.competicao === b.competicao

/** Onde entra um jogo sem data: pela rodada, entre as vizinhas da mesma disputa; sem ela, depois do que já existia. */
function lugarDe(jogo: Partida, ordenados: Partida[]): number {
  if (jogo.rodada !== null) {
    const rodada = jogo.rodada
    const anterior = ordenados.findLastIndex((p) => mesmaDisputa(p, jogo) && p.rodada !== null && p.rodada < rodada)
    if (anterior >= 0) return anterior + 1
    const seguinte = ordenados.findIndex((p) => mesmaDisputa(p, jogo) && p.rodada !== null && p.rodada > rodada)
    if (seguinte >= 0) return seguinte
  }
  return ordenados.findLastIndex((p) => p.criadoEm <= jogo.criadoEm) + 1
}

/** A ordem em que foram disputados: por data. Um jogo sem data segue a rodada ou a ordem em que foi registrado. */
export function emOrdemDeJogo<T extends Partida>(partidas: T[]): T[] {
  const ordenados = partidas.filter((p) => p.data !== null).sort(porData)
  const semData = partidas.filter((p) => p.data === null).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
  for (const jogo of semData) ordenados.splice(lugarDe(jogo, ordenados), 0, jogo)
  return ordenados
}

/** Os jogos encerrados da temporada em ordem, sem repetir a mesma partida do save. */
export function jogosEncerrados(partidas: Partida[], temporadaId: string): Jogado[] {
  const vistas = new Set<string>()
  return emOrdemDeJogo(
    partidas.filter(jaJogada).filter((p) => {
      if (p.temporadaId !== temporadaId) return false
      if (p.chaveSave === null) return true
      if (vistas.has(p.chaveSave)) return false
      vistas.add(p.chaveSave)
      return true
    }),
  )
}

type Tabela = Pick<Classificacao, 'data' | 'criadoEm'> & { linhas: Pick<Classificacao['linhas'][number], 'clubeId' | 'jogos'>[] }

/** A tabela mais recente da temporada. */
export const ultimaTabela = (classificacoes: Classificacao[], temporadaId: string): Classificacao | null =>
  classificacoes
    .filter((c) => c.temporadaId === temporadaId)
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm))
    .at(-1) ?? null

/** Se o jogo foi disputado depois da tabela, que então não o conta. Sem data, decide o momento do registro. */
export const depoisDaTabela = (p: Partida, tabela: Pick<Tabela, 'data' | 'criadoEm'>) =>
  p.data === null ? p.criadoEm > tabela.criadoEm : p.data > tabela.data

/** Quantos jogos da liga a tabela conta e não têm placar aqui. `liga` são os encerrados, da mesma temporada. */
export function jogosSemPlacar(liga: Jogado[], tabela: Tabela | null): number {
  const naTabela = tabela?.linhas.find((l) => l.clubeId === TENERIFE)?.jogos ?? 0
  if (!tabela || naTabela === 0) return 0
  // Os disputados depois dela não estão na conta.
  const cobertos = liga.filter((p) => !depoisDaTabela(p, tabela))
  return Math.max(0, naTabela - cobertos.length)
}

export type Resultado = 'V' | 'E' | 'D'
export const NOME_DO_RESULTADO: Record<Resultado, string> = { V: 'vitória', E: 'empate', D: 'derrota' }

export const resultadoDe = ({ golsPro, golsContra }: Jogado): Resultado =>
  golsPro > golsContra ? 'V' : golsPro < golsContra ? 'D' : 'E'

/** Rodadas da segunda divisão espanhola. */
export const RODADAS = 42
/** Altura do desenho e da linha d'água, em px. */
export const ALTURA_DO_MAR = 140
export const LINHA_DAGUA = 76
const MARGEM = 24
/** Menos que isto e o dedo não acerta um jogo só: a faixa passa a rolar. */
const PASSO_MINIMO = 24

export interface Mar {
  largura: number
  passo: number
  /** Um ponto por jogo. */
  pontos: { x: number; y: number }[]
  /** `x` dos jogos disputados sem placar conhecido. Ficam no começo: não se sabe a ordem deles. */
  semPlacar: number[]
  /** `x` das rodadas que faltam. O índice conta desde a primeira rodada. */
  faltam: { x: number; indice: number }[]
  /** O contorno do azul, para o atributo `d`. */
  azul: string
}

/** Casa sobe com o saldo a favor; fora desce com o saldo contra. */
function alturaDe(jogo: Jogado): number {
  const saldo = jogo.golsPro - jogo.golsContra
  const ate3 = (n: number) => Math.min(3, Math.max(0, n)) * 6
  return jogo.mando === 'casa' ? LINHA_DAGUA - 34 - ate3(saldo) : LINHA_DAGUA + 30 + ate3(-saldo)
}

/** Rodadas por disputar. */
export const rodadasQueFaltam = (jogos: number, semPlacar: number) => Math.max(0, RODADAS - jogos - semPlacar)

/** Menos que isto e um nome de mês encosta no outro. */
const ENTRE_MESES = 34

/** O nome do mês sob o primeiro jogo marcado de cada um. `datas`: as dos próximos jogos da liga, em ordem. */
export function mesesQueFaltam({ faltam, largura }: Mar, datas: string[]): { x: number; mes: string }[] {
  const meses: { x: number; mes: string }[] = []
  let anterior = ''
  for (const [i, data] of datas.entries()) {
    const x = faltam[i]?.x
    if (x === undefined) break
    const mes = mesCurto(data)
    if (mes === anterior) continue
    anterior = mes
    if (x < largura - 12 && x - (meses.at(-1)?.x ?? -ENTRE_MESES) >= ENTRE_MESES) meses.push({ x: Math.max(14, x), mes })
  }
  return meses
}

export function desenharMar(jogos: Jogado[], larguraDaJanela: number, quantosSemPlacar = 0): Mar {
  const disputados = jogos.length + quantosSemPlacar
  const total = Math.max(RODADAS, disputados)
  // Sem jogos não há o que tocar: a temporada inteira cabe na janela.
  const largura = jogos.length === 0 ? larguraDaJanela : Math.max(larguraDaJanela, 2 * MARGEM + (total - 1) * PASSO_MINIMO)
  const passo = (largura - 2 * MARGEM) / (total - 1)
  const x = (i: number) => Math.round((MARGEM + i * passo) * 10) / 10
  const pontos = jogos.map((jogo, i) => ({ x: x(quantosSemPlacar + i), y: alturaDe(jogo) }))
  const semPlacar = Array.from({ length: quantosSemPlacar }, (_, i) => x(i))
  const faltam = Array.from({ length: total - disputados }, (_, k) => ({ x: x(disputados + k), indice: disputados + k }))

  let azul = `M0,0H${largura}V${LINHA_DAGUA}`
  if (pontos.length === 0) return { largura, passo, pontos, semPlacar, faltam, azul: `${azul}H0Z` }
  // Da direita para a esquerda, com a tangente deitada em cada jogo.
  let de = { x: Math.min(largura, x(disputados) + 10), y: LINHA_DAGUA }
  azul += `H${de.x}`
  const comeco = quantosSemPlacar > 0 ? x(quantosSemPlacar - 1) + 6 : 0
  for (const ate of [...[...pontos].reverse(), { x: comeco, y: LINHA_DAGUA }]) {
    const meio = (de.x + ate.x) / 2
    azul += `C${meio},${de.y} ${meio},${ate.y} ${ate.x},${ate.y}`
    de = ate
  }
  return { largura, passo, pontos, semPlacar, faltam, azul: `${azul}${comeco > 0 ? 'H0' : ''}Z` }
}
