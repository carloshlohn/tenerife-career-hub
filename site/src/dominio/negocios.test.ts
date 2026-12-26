import { expect, test } from 'vitest'
import { novoRegistro, type Transferencia } from '../dados/modelos'
import { nomesParecidos, registrosParecidos } from './negocios'

test('só o sobrenome não vale como nome que bate', () => {
  expect(nomesParecidos('Reforço', 'Pedro Reforço')).toBe('sobrenome')
  expect(nomesParecidos('Pedro Reforço', 'Carlos Reforço')).toBe('sobrenome')
  expect(nomesParecidos('Dino', 'Dino Reforço')).toBe('parte')
  expect(nomesParecidos('dino reforco', 'Dino Reforço')).toBe('igual')
})

test('a inicial do nome curto do jogo deixa a dúvida, e não o silêncio', () => {
  expect(nomesParecidos('Dino R.', 'Dino Reforço')).toBe('sobrenome')
  expect(nomesParecidos('D. Reforço', 'Dino Reforço')).toBe('sobrenome')
  expect(nomesParecidos('Dino R.', 'Dino Prado')).toBeNull()
  expect(nomesParecidos('Dino R.', 'Reforço')).toBeNull()
})

test('o registro de um jogador escolhido parece com o nome antigo dele digitado à mão, e o contrário', () => {
  const t = (dados: Partial<Transferencia>): Transferencia => ({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: null, sentido: 'entrada', tipo: 'compra', valor: null, salario: null,
    clube: null, data: '2026-08-01', temporadaId: 't', janela: 'verao', justificativa: null, ...dados,
  })
  const escolhido = t({ id: 'e', jogadorId: 5, jogadorChave: '5:x', nome: 'Dino' })
  const digitado = t({ id: 'd', nome: 'Reforço' })
  const apelidos = (chave: string | undefined) => (chave === '5:x' ? ['Dino Reforço'] : [])
  expect(registrosParecidos(digitado, [escolhido])).toEqual([])
  expect(registrosParecidos(digitado, [escolhido], apelidos)).toEqual([{ t: escolhido, certo: false }])
  expect(registrosParecidos(escolhido, [digitado], apelidos)).toEqual([{ t: digitado, certo: false }])
})
