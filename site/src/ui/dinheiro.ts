import type { Moeda } from '../dados/modelos'

const numero = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

/** O valor do jogo com o símbolo escolhido, sem conversão: "$ 2.350.000". */
export function formatarDinheiro(valor: number | null, moeda: Moeda): string {
  if (valor === null) return 'não informado'
  return `${valor < 0 ? '-' : ''}${moeda} ${numero.format(Math.abs(valor))}`
}

const umaCasa = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

/** Para número de placar: "$ 1,4 mi", "$ 820 mil". Mostre o valor inteiro no `title`. */
export function formatarDinheiroCurto(valor: number, moeda: Moeda): string {
  const absoluto = Math.abs(valor)
  // 999.950 já arredondaria para "1.000 mil".
  const [divisor, sufixo] = absoluto >= 999_950 ? [1_000_000, ' mi'] : absoluto >= 1_000 ? [1_000, ' mil'] : [1, '']
  return `${valor < 0 ? '-' : ''}${moeda} ${umaCasa.format(absoluto / divisor)}${sufixo}`
}
