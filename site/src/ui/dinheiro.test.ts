import { expect, test } from 'vitest'
import { formatarDinheiro, formatarDinheiroCurto, formatarFaixa } from './dinheiro'

test('escreve o símbolo escolhido e o número no formato brasileiro', () => {
  expect(formatarDinheiro(2_350_000, '$')).toBe('$ 2.350.000')
  expect(formatarDinheiro(2500, '€')).toBe('€ 2.500')
  expect(formatarDinheiro(999.6, '£')).toBe('£ 1.000')
})

test('zero é um valor; sem valor é "não informado"', () => {
  expect(formatarDinheiro(0, '$')).toBe('$ 0')
  expect(formatarDinheiro(null, '$')).toBe('não informado')
})

test('o sinal vem antes do símbolo', () => {
  expect(formatarDinheiro(-1500, '$')).toBe('-$ 1.500')
})

test('a forma curta usa mil e mi, com uma casa no máximo', () => {
  const curtos = [0, 850, 27_500, 999_960, 1_400_000, 12_000_000, -2_350_000].map((v) => formatarDinheiroCurto(v, '$'))
  expect(curtos).toEqual(['$ 0', '$ 850', '$ 27,5 mil', '$ 1 mi', '$ 1,4 mi', '$ 12 mi', '-$ 2,4 mi'])
})

test('a faixa usa a mesma unidade dos dois lados', () => {
  const faixas = [[891_000, 2_146_500], [470_000, 1_132_000], [262_820, 633_157]].map(([a, b]) => formatarFaixa(a!, b!, '$'))
  expect(faixas).toEqual(['$ 0,9 a 2,1 mi', '$ 0,5 a 1,1 mi', '$ 263 a 633 mil'])
})
