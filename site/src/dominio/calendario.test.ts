import { expect, test } from 'vitest'
import { inicioDaTemporada, janelaDe, janelasEntre, nomeDaTemporadaEm } from './calendario'

test('a temporada vira em 1º de julho', () => {
  expect(inicioDaTemporada('2027-06-30')).toBe('2026-07-01')
  expect(inicioDaTemporada('2027-07-01')).toBe('2027-07-01')
  expect(nomeDaTemporadaEm('2026-07-01')).toBe('2026/27')
  expect(nomeDaTemporadaEm('2099-08-01')).toBe('2099/00')
})

test('as janelas entre duas importações, inclusive na virada do ano e da temporada', () => {
  expect(janelaDe('2026-12-31')).toBe('verao')
  expect(janelasEntre('2026-08-01', '2026-10-01')).toEqual(['2026-07-01:verao'])
  expect(janelasEntre('2026-08-01', '2027-02-01')).toEqual(['2026-07-01:verao', '2026-07-01:inverno'])
  expect(janelasEntre('2027-02-01', '2027-08-01')).toEqual(['2026-07-01:inverno', '2027-07-01:verao'])
  expect(janelasEntre('2027-02-01', '2026-08-01')).toEqual([])
})
