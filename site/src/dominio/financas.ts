// Contas de dinheiro da temporada. Sem banco nem tela.
import type { Lancamento } from '../dados/modelos'

export interface Resumo {
  /** Vendas menos compras; "outros" não entram. */
  saldoMercado: number
  /** Soma por semana dos salários conhecidos. */
  folha: number
}

export function resumoFinanceiro(lancamentos: Lancamento[], elenco: { salario: number | null }[]): Resumo {
  let saldoMercado = 0
  for (const l of lancamentos) {
    if (l.tipo === 'venda') saldoMercado += l.valor
    else if (l.tipo === 'compra') saldoMercado -= l.valor
  }
  return { saldoMercado, folha: elenco.reduce((soma, j) => soma + (j.salario ?? 0), 0) }
}
