// A linha do mar: os jogos da liga em ordem e a forma da borda que eles desenham.
import type { Partida } from '../dados/modelos'

/** Partida encerrada: com placar. */
export type Jogado = Partida & { golsPro: number; golsContra: number }

export const jaJogada = (p: Partida): p is Jogado => !p.rascunho && p.golsPro !== null && p.golsContra !== null

/** Por data; sem data, no fim, na ordem em que foram registradas. */
export const porData = (a: Partida, b: Partida) =>
  (a.data ?? '9999').localeCompare(b.data ?? '9999') || a.criadoEm.localeCompare(b.criadoEm)

/** Os jogos encerrados da temporada em ordem, sem repetir a mesma partida do save. */
export function jogosEncerrados(partidas: Partida[], temporadaId: string): Jogado[] {
  const vistas = new Set<string>()
  return partidas
    .filter(jaJogada)
    .filter((p) => {
      if (p.temporadaId !== temporadaId) return false
      if (p.chaveSave === null) return true
      if (vistas.has(p.chaveSave)) return false
      vistas.add(p.chaveSave)
      return true
    })
    .sort(porData)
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

export function desenharMar(jogos: Jogado[], larguraDaJanela: number): Mar {
  const total = Math.max(RODADAS, jogos.length)
  // Sem jogos não há o que tocar: a temporada inteira cabe na janela.
  const largura = jogos.length === 0 ? larguraDaJanela : Math.max(larguraDaJanela, 2 * MARGEM + (total - 1) * PASSO_MINIMO)
  const passo = (largura - 2 * MARGEM) / (total - 1)
  const x = (i: number) => Math.round((MARGEM + i * passo) * 10) / 10
  const pontos = jogos.map((jogo, i) => ({ x: x(i), y: alturaDe(jogo) }))
  const faltam = Array.from({ length: total - jogos.length }, (_, k) => ({ x: x(jogos.length + k), indice: jogos.length + k }))

  let azul = `M0,0H${largura}V${LINHA_DAGUA}`
  if (pontos.length === 0) return { largura, passo, pontos, faltam, azul: `${azul}H0Z` }
  // Da direita para a esquerda, com a tangente deitada em cada jogo.
  let de = { x: Math.min(largura, x(jogos.length) + 10), y: LINHA_DAGUA }
  azul += `H${de.x}`
  for (const ate of [...[...pontos].reverse(), { x: 0, y: LINHA_DAGUA }]) {
    const meio = (de.x + ate.x) / 2
    azul += `C${meio},${de.y} ${meio},${ate.y} ${ate.x},${ate.y}`
    de = ate
  }
  return { largura, passo, pontos, faltam, azul: `${azul}Z` }
}
