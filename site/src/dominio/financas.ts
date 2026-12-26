// Contas de dinheiro da temporada. Sem banco nem tela.
import type { Importacao, Lancamento, Temporada, Transferencia } from '../dados/modelos'
import { diaEMes } from './datas'
import { jaNaVerba, type BaseDaVerba } from './negocios'
import { SEMANAS_DO_ANO } from './preco'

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

/** Compra é sempre saída e venda, entrada; nos outros, o sinal diz. */
export const emDinheiro = (l: Pick<Lancamento, 'tipo' | 'valor'>) => (l.tipo === 'compra' ? -l.valor : l.valor)

export interface VerbaDaTemporada {
  /** O save mais novo da temporada. */
  save: Importacao | null
  /** A verba na data dele. */
  verba: number | null
  /** O que a verba do save ainda não conta, em valores positivos. */
  gastos: number[]
  recebidos: number[]
  /** Um ano de salário de quem chegou, também do livre e do emprestado, que a verba do save ainda não conta. */
  salarios: number
  /** Compras e vendas sem valor que a verba do save ainda não conta. */
  semValor: Transferencia[]
  /** A verba do save menos o gasto e os salários, mais o recebido. Null sem a verba do save. */
  restante: number | null
  /** Há movimento depois do save: o restante é uma conta do site, não o número do jogo. */
  estimada: boolean
}

export interface FontesDaVerba {
  importacoes: Importacao[]
  lancamentos: Lancamento[]
  transferencias: Transferencia[]
  base: BaseDaVerba
}

export function verbaDaTemporada(
  temporada: Temporada, { importacoes, lancamentos, transferencias, base }: FontesDaVerba,
): VerbaDaTemporada {
  const daqui = (r: { temporadaId: string }) => r.temporadaId === temporada.id
  const save = importacoes.filter(daqui)
    .sort((a, b) => a.dataCarreira.localeCompare(b.dataCarreira) || a.criadoEm.localeCompare(b.criadoEm))
    .at(-1) ?? null
  // A primeira versão do site só guardava a verba na temporada.
  const verba = save?.verba === undefined ? temporada.verbaTransferencias : save.verba
  const negocios = new Map(transferencias.map((t) => [t.id, t]))
  const movimentos = lancamentos
    .filter((l) => daqui(l) && !jaNaVerba(l, negocios.get(l.transferenciaId ?? '') ?? null, base))
    .map(emDinheiro)
  const semValor = transferencias.filter(
    (t) => daqui(t) && (t.tipo === 'compra' || t.tipo === 'venda') && t.valor === null && !jaNaVerba(t, t, base),
  )
  const salarios = transferencias
    .filter((t) => daqui(t) && t.sentido === 'entrada' && t.salario !== null && !jaNaVerba(t, t, base))
    .reduce((soma, t) => soma + t.salario! * SEMANAS_DO_ANO, 0)
  return {
    save, verba, semValor, salarios,
    gastos: movimentos.filter((v) => v < 0).map((v) => -v),
    recebidos: movimentos.filter((v) => v > 0),
    restante: verba === null ? null : movimentos.reduce((soma, v) => soma + v, verba - salarios),
    estimada: verba !== null && (salarios > 0 || movimentos.some((v) => v !== 0) || semValor.length > 0),
  }
}

/** Por que o número é uma estimativa; null quando ele é o do save. */
export function explicarVerba({ save, estimada, semValor, salarios }: VerbaDaTemporada): string | null {
  if (!estimada) return null
  const falta = semValor.length === 1 ? 'um negócio' : `${semValor.length} negócios`
  return `Verba do save${save ? ` de ${diaEMes(save.dataCarreira)}` : ''} com o que você registrou depois${salarios > 0 ? ', e o salário de um ano de quem chegou' : ''}.` +
    (semValor.length > 0 ? ` Falta o valor de ${falta}.` : '')
}
