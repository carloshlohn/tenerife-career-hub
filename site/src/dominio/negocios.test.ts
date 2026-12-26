import { expect, test } from 'vitest'
import { nomesParecidos } from './negocios'

test('só o sobrenome não vale como nome que bate', () => {
  expect(nomesParecidos('Reforço', 'Pedro Reforço')).toBe('sobrenome')
  expect(nomesParecidos('Pedro Reforço', 'Carlos Reforço')).toBe('sobrenome')
  expect(nomesParecidos('Dino', 'Dino Reforço')).toBe('parte')
  expect(nomesParecidos('dino reforco', 'Dino Reforço')).toBe('igual')
})
