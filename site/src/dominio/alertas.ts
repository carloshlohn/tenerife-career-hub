// Alertas da filosofia do clube: avisam e explicam, nunca bloqueiam. Sem banco nem tela.
import { novoRegistro, type Alerta, type LimitesFilosofia, type Moeda, type RegraAlerta, type Transferencia } from '../dados/modelos'
import { formatarDinheiro } from '../ui/dinheiro'

export type Regras = LimitesFilosofia

/** Como o clube estava sem este negócio. */
export interface Contexto {
  /** Vendas menos compras já registradas na temporada. */
  saldo: number
  /** Emprestados recebidos que o clube já tem. */
  emprestados: number
  /** Reforços com 30 anos ou mais já registrados na temporada. */
  reforcos30: number
  /** Do jogador do negócio, na data dele. */
  idade: number | null
  maiorSalario: number | null
  /** Do jogador do negócio, na posição principal dele. */
  encaixe: number | null
  titular: { nome: string; encaixe: number | null } | null
  primeiraTemporada: boolean
  moeda: Moeda
}

const VETERANO = 30
const IDADE_SEM_MARGEM = 24
/** A nota como aparece na tela, em décimos. */
const decimos = (nota: number) => Math.round(Number(nota.toFixed(1)) * 10)
const umaCasa = (nota: number) => nota.toFixed(1).replace('.', ',')

export function avaliar(t: Transferencia, c: Contexto, regras: Regras): Alerta[] {
  const alertas: Alerta[] = []
  const avisar = (regra: RegraAlerta, mensagem: string, dados: Record<string, unknown>) =>
    alertas.push({
      ...novoRegistro('jogo', t.entrada),
      id: `${t.id}:${regra}`,
      regra, mensagem, dados,
      transferenciaId: t.id, temporadaId: t.temporadaId, data: t.data, justificativa: t.justificativa,
    })
  const dinheiro = (valor: number) => formatarDinheiro(valor, c.moeda)

  if (t.sentido === 'saida') {
    if (t.tipo === 'venda' && c.primeiraTemporada && regras.protegidos.includes(t.jogadorId)) {
      avisar('vendaProtegida', `${t.nome ?? 'O jogador'} está entre os que o clube quer segurar na primeira temporada.`, {
        jogadorId: t.jogadorId,
      })
    }
    return alertas
  }

  if (t.tipo === 'compra' && t.valor !== null && regras.exigirSaldoNaoNegativo && c.saldo - t.valor < 0) {
    const saldo = c.saldo - t.valor
    avisar('saldo', `A compra deixa o saldo de compras e vendas da temporada em ${dinheiro(saldo)}.`, { saldo })
  }
  const emprestados = c.emprestados + 1
  if (t.tipo === 'emprestimo' && emprestados > regras.maximoEmprestados) {
    avisar('emprestados', `Seriam ${emprestados} emprestados recebidos; o limite é ${regras.maximoEmprestados}.`, {
      emprestados, limite: regras.maximoEmprestados,
    })
  }
  const reforcos = c.reforcos30 + 1
  if (c.idade !== null && c.idade >= VETERANO && reforcos > regras.maximoReforcos30) {
    avisar(
      'veteranos',
      `Seriam ${reforcos} reforços com 30 anos ou mais na temporada; o limite é ${regras.maximoReforcos30}.`,
      { reforcos, limite: regras.maximoReforcos30, idade: c.idade },
    )
  }
  if (t.salario !== null && c.maiorSalario !== null && t.salario > c.maiorSalario) {
    avisar(
      'salario',
      `O salário de ${dinheiro(t.salario)} por semana passa o maior do elenco, de ${dinheiro(c.maiorSalario)}.`,
      { salario: t.salario, maiorSalario: c.maiorSalario },
    )
  }
  const doTitular = c.titular?.encaixe ?? null
  if (
    c.idade !== null && c.idade > IDADE_SEM_MARGEM && c.encaixe !== null && doTitular !== null &&
    decimos(c.encaixe) < decimos(doTitular)
  ) {
    avisar(
      'encaixe',
      `Aos ${c.idade} anos, o encaixe de ${umaCasa(c.encaixe)} é menor que o de ${c.titular!.nome}, ${umaCasa(doTitular)}.`,
      { encaixe: c.encaixe, encaixeTitular: doTitular, titular: c.titular!.nome, idade: c.idade },
    )
  }
  return alertas
}
