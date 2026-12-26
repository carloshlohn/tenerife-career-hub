import { expect, test } from 'vitest'
import { POSICOES } from '../contrato/arquivoSave'
import { FORMACOES as NOMES } from '../dados/modelos'
import { FORMACOES, POSICAO } from './formacoes'

test.each(NOMES)('%s tem 11 posições distintas, um goleiro e as linhas que o nome diz', (nome) => {
  const posicoes = FORMACOES[nome]
  expect(posicoes).toHaveLength(11)
  expect(new Set(posicoes.map((p) => p.chave)).size).toBe(11)
  expect(posicoes.filter((p) => p.posicao === 'GK')).toHaveLength(1)
  const defesa = posicoes.filter((p) => ['LB', 'CB', 'RB'].includes(p.posicao))
  const ataque = posicoes.filter((p) => ['LW', 'ST', 'RW'].includes(p.posicao))
  expect(defesa).toHaveLength(Number(nome[0]))
  expect(ataque).toHaveLength(Number(nome.at(-1)))
  for (const { x, y } of posicoes) {
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(8)
    expect(Math.max(x, y)).toBeLessThanOrEqual(92)
  }
})

test('as placas não se sobrepõem no campo', () => {
  for (const posicoes of Object.values(FORMACOES)) {
    for (const [i, a] of posicoes.entries()) {
      for (const b of posicoes.slice(i + 1)) {
        expect(Math.abs(a.x - b.x) >= 19 || Math.abs(a.y - b.y) >= 14, `${a.chave} e ${b.chave}`).toBe(true)
      }
    }
  }
})

test('toda posição do contrato tem sigla e nome em português', () => {
  expect(Object.keys(POSICAO).sort()).toEqual([...POSICOES].sort())
})
