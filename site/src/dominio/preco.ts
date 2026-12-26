// Quanto um jogador deve custar. O save não traz o preço: a conta foi ajustada aos negócios entre clubes que ele
// registra. É sempre uma estimativa, e para o usuário o clube pode pedir mais.
import type { Posicao } from '../contrato/arquivoSave'
import type { DadosJogador } from '../dados/modelos'

/** Na mesma unidade da verba. Os três iguais quando o valor é exato: cláusula ou jogador sem clube. */
export interface Preco {
  valor: number
  minimo: number
  maximo: number
}

/** De cada dez negócios do jogo, oito ficaram entre estas partes do valor estimado. */
const PARTE_MINIMA = 0.66
const PARTE_MAXIMA = 1.59
const DEFENSIVAS: Posicao[] = ['CB', 'LB', 'RB', 'CDM']

/** Sem clube e sem dono. A base do Tenerife tem o clube "Academia". */
export const estaLivre = (j: DadosJogador) => j.clube === null && j.clubeId === null && j.donoId === null

const exato = (valor: number): Preco => ({ valor, minimo: valor, maximo: valor })
export const ehExato = (p: Preco) => p.minimo === p.maximo

/** Null quando não há o que estimar: emprestado de outro clube, fora do mercado ou com dado que falta. */
export function precoEstimado(j: DadosJogador, dataCarreira: string): Preco | null {
  if (j.donoId !== null || j.aposentado || j.genero === 'F') return null
  if (estaLivre(j)) return exato(0)
  const [posicao] = j.posicoes
  if (j.nascimento === null || j.potencial === null || j.contratoAte === null || !posicao) return null
  const ano = Number(dataCarreira.slice(0, 4))
  const anos = ano - Number(j.nascimento.slice(0, 4))
  const nivel = j.overall - 68
  const margem = Math.max(0, j.potencial - j.overall)
  const valor = Math.exp(
    13.276 + 0.2327 * nivel - (0.0115 * nivel ** 2) / 10
    + 0.0557 * margem - (0.0828 * margem * Math.max(0, 24 - anos)) / 10
    - 0.2204 * Math.max(0, anos - 27) + 0.0464 * Math.max(0, anos - 31) + 0.2445 * Math.max(0, 23 - anos)
    - (posicao === 'GK' ? 0.3123 : 0) - (DEFENSIVAS.includes(posicao) ? 0.0017 : 0)
    + 0.0474 * Math.min(4, Math.max(0, j.contratoAte - ano)) - (j.contratoAte <= ano + 1 ? 0.1237 : 0),
  )
  const maximo = valor * PARTE_MAXIMA
  // Paga a cláusula, o clube não recusa.
  return j.clausula !== null && j.clausula < maximo ? exato(j.clausula) : { valor, minimo: valor * PARTE_MINIMA, maximo }
}

/** A verba de salários é a de transferências dividida por estas semanas: taxa e salário saem do mesmo dinheiro. */
export const SEMANAS_DO_ANO = 52

/** Do livre e do emprestado só se paga o salário. */
export const SEM_TAXA = exato(0)

/** O preço mais um ano de salário. Null se um dos dois não é conhecido. */
export function custoNoPrimeiroAno(preco: Preco | null, salario: number | null): Preco | null {
  if (!preco || salario === null) return null
  const ano = salario * SEMANAS_DO_ANO
  return { valor: preco.valor + ano, minimo: preco.minimo + ano, maximo: preco.maximo + ano }
}

/** Se a verba cobre o primeiro ano pelo preço máximo ou só pelo central. Salário desconhecido não elimina. */
export function cabeNaVerba(preco: Preco | null, salario: number | null, verba: number): 'maximo' | 'central' | null {
  const custo = custoNoPrimeiroAno(preco, salario ?? 0)
  if (!custo) return null
  if (custo.maximo <= verba) return 'maximo'
  return custo.valor <= verba ? 'central' : null
}
