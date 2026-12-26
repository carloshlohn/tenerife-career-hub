import { expect, test } from 'vitest'
import { LIMITES_PADRAO, novoRegistro, type Transferencia } from '../dados/modelos'
import { avaliar, type Contexto } from './alertas'
import { resumoFinanceiro } from './financas'

const negocio = (dados: Partial<Transferencia> = {}): Transferencia => ({
  ...novoRegistro('jogo', 'manual'), id: 't', jogadorId: 1, nome: 'Inventado Um', sentido: 'entrada', tipo: 'compra',
  valor: null, salario: null, clube: null, data: '2026-07-10', temporadaId: 'temporada:2026-07-01', janela: 'verao',
  justificativa: null, ...dados,
})

const contexto = (dados: Partial<Contexto> = {}): Contexto => ({
  saldo: 0, emprestados: 0, reforcos30: 0, idade: null, maiorSalario: null, encaixe: null, titular: null,
  primeiraTemporada: true, moeda: '$', ...dados,
})

const regras = (t: Partial<Transferencia>, c: Partial<Contexto> = {}) =>
  avaliar(negocio(t), contexto(c), LIMITES_PADRAO).map((a) => a.regra)

test('saldo: avisa só quando a compra deixa o saldo abaixo de zero', () => {
  expect(regras({ valor: 101 }, { saldo: 100 })).toEqual(['saldo'])
  expect(regras({ valor: 100 }, { saldo: 100 })).toEqual([])
  expect(regras({ valor: null }, { saldo: -5 })).toEqual([])
  expect(regras({ sentido: 'saida', tipo: 'venda', valor: 10 }, { saldo: -100 })).toEqual([])
  expect(avaliar(negocio({ valor: 101 }), contexto({ saldo: 100 }), { ...LIMITES_PADRAO, exigirSaldoNaoNegativo: false })).toEqual([])
})

test('emprestados: o quarto avisa, o terceiro não', () => {
  expect(regras({ tipo: 'emprestimo' }, { emprestados: 3 })).toEqual(['emprestados'])
  expect(regras({ tipo: 'emprestimo' }, { emprestados: 2 })).toEqual([])
  expect(regras({ tipo: 'compra' }, { emprestados: 3 })).toEqual([])
  expect(regras({ sentido: 'saida', tipo: 'emprestimo' }, { emprestados: 3 })).toEqual([])
})

test('veteranos: o terceiro reforço com 30 anos ou mais avisa', () => {
  expect(regras({}, { idade: 30, reforcos30: 2 })).toEqual(['veteranos'])
  expect(regras({}, { idade: 30, reforcos30: 1 })).toEqual([])
  expect(regras({}, { idade: 29, reforcos30: 2 })).toEqual([])
  expect(regras({}, { idade: null, reforcos30: 2 })).toEqual([])
})

test('salário: avisa acima do maior do elenco, não no mesmo valor', () => {
  expect(regras({ salario: 5001 }, { maiorSalario: 5000 })).toEqual(['salario'])
  expect(regras({ salario: 5000 }, { maiorSalario: 5000 })).toEqual([])
  expect(regras({ salario: 5000 }, { maiorSalario: null })).toEqual([])
  expect(regras({ salario: null }, { maiorSalario: 5000 })).toEqual([])
})

test('encaixe: pior que o titular só avisa acima de 24 anos e com as duas notas', () => {
  const titular = { nome: 'Titular', encaixe: 66.9 }
  expect(regras({}, { idade: 25, encaixe: 66.8, titular })).toEqual(['encaixe'])
  expect(regras({}, { idade: 25, encaixe: 66.9, titular })).toEqual([])
  // A conta é a da tela, em décimos.
  expect(regras({}, { idade: 25, encaixe: 66.86, titular })).toEqual([])
  expect(regras({}, { idade: 24, encaixe: 50, titular })).toEqual([])
  expect(regras({}, { idade: 25, encaixe: null, titular })).toEqual([])
  expect(regras({}, { idade: 25, encaixe: 50, titular: { nome: 'Titular', encaixe: null } })).toEqual([])
  expect(regras({}, { idade: 25, encaixe: 50, titular: null })).toEqual([])
})

test('venda protegida: só a venda, só na primeira temporada', () => {
  for (const jogadorId of [277683, 72427]) {
    expect(regras({ jogadorId, sentido: 'saida', tipo: 'venda' })).toEqual(['vendaProtegida'])
  }
  expect(regras({ jogadorId: 277683, sentido: 'saida', tipo: 'venda' }, { primeiraTemporada: false })).toEqual([])
  expect(regras({ jogadorId: 277683, sentido: 'saida', tipo: 'emprestimo' })).toEqual([])
  expect(regras({ jogadorId: 2, sentido: 'saida', tipo: 'venda' })).toEqual([])
})

test('o alerta leva o negócio, a justificativa e os números', () => {
  const [alerta] = avaliar(negocio({ valor: 150, justificativa: 'Era agora' }), contexto({ saldo: 100 }), LIMITES_PADRAO)
  expect(alerta).toMatchObject({
    id: 't:saldo', regra: 'saldo', transferenciaId: 't', temporadaId: 'temporada:2026-07-01', data: '2026-07-10',
    justificativa: 'Era agora', dados: { saldo: -50 },
    mensagem: 'A compra deixa o saldo de compras e vendas da temporada em -$ 50.',
  })
})

test('resumo financeiro: vendas menos compras, sem os outros, e a folha', () => {
  const lancamento = (tipo: 'compra' | 'venda' | 'outro', valor: number) => ({
    ...novoRegistro('jogo', 'manual'), temporadaId: 't', tipo, valor, descricao: null, data: '2026-07-01', transferenciaId: null,
  })
  expect(resumoFinanceiro(
    [lancamento('venda', 900), lancamento('compra', 400), lancamento('outro', -10_000)],
    [{ salario: 100 }, { salario: null }, { salario: 50 }],
  )).toEqual({ saldoMercado: 500, folha: 150 })
})
