// Quem dá para pedir emprestado: o jovem que joga pouco no próprio clube. O save não diz se ele está disponível.
import type { DadosJogador } from '../dados/modelos'
import { idade } from './encaixe'

const TENERIFE = 260
export const IDADE_DO_EMPRESTIMO = 23
/** Quantos dos melhores de um clube ele não costuma emprestar. */
const USADOS_PELO_CLUBE = 18

// Percorrer 22 mil jogadores uma vez por base basta: ela só muda ao importar.
const cortes = new WeakMap<DadosJogador[], Map<number, number>>()

/** O overall do 18º melhor de cada clube. Clube com menos gente fica fora: não tem quem sobre. */
function cortesDe(base: DadosJogador[]): Map<number, number> {
  let corte = cortes.get(base)
  if (corte) return corte
  const porClube = new Map<number, number[]>()
  for (const { clubeId, aposentado, overall } of base) {
    if (clubeId === null || aposentado) continue
    const doClube = porClube.get(clubeId)
    if (doClube) doClube.push(overall)
    else porClube.set(clubeId, [overall])
  }
  corte = new Map()
  for (const [clube, overalls] of porClube) {
    if (overalls.length > USADOS_PELO_CLUBE) corte.set(clube, overalls.sort((a, b) => b - a)[USADOS_PELO_CLUBE - 1]!)
  }
  cortes.set(base, corte)
  return corte
}

export function podePedirEmprestado(j: DadosJogador, base: DadosJogador[], hoje: string): boolean {
  if (j.clubeId === null || j.clubeId === TENERIFE || j.donoId !== null || j.aposentado) return false
  const anos = idade(j, hoje)
  if (anos === null || anos > IDADE_DO_EMPRESTIMO) return false
  if (j.contratoAte === null || j.contratoAte <= Number(hoje.slice(0, 4)) + 1) return false
  return j.overall < (cortesDe(base).get(j.clubeId) ?? -1)
}
