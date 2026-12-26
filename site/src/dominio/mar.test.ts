import { expect, test } from 'vitest'
import { partida } from '../dados/backup.test-util'
import type { Partida } from '../dados/modelos'
import { diaEMes, diaPorExtenso } from './datas'
import { desenharMar, jogosEncerrados, LINHA_DAGUA, resultadoDe, type Jogado } from './mar'

const jogo = (id: string, mudancas: Partial<Partida> = {}) =>
  ({ ...partida(id, `2026-08-01T00:00:0${id}.000Z`), chaveSave: null, ...mudancas }) as Jogado

test('ordena por data, deixa os sem data no fim e tira repetidos, rascunhos e jogos sem placar', () => {
  const partidas = [
    jogo('1', { data: '2026-09-10' }),
    jogo('2', { data: null }),
    jogo('3', { data: '2026-08-20', chaveSave: 'a' }),
    jogo('4', { data: '2026-08-20', chaveSave: 'a' }),
    jogo('5', { rascunho: true }),
    jogo('6', { golsPro: null }),
    jogo('7', { temporadaId: 'outra' }),
  ]
  expect(jogosEncerrados(partidas, 't1').map((p) => p.id)).toEqual(['3', '1', '2'])
})

test('casa sobe com o saldo, fora desce com a derrota, e o saldo conta até três', () => {
  const y = (mando: 'casa' | 'fora', golsPro: number, golsContra: number) =>
    desenharMar([jogo('1', { mando, golsPro, golsContra })], 1280).pontos[0]!.y
  expect(y('casa', 0, 1)).toBeLessThan(LINHA_DAGUA)
  expect(y('casa', 2, 0)).toBeLessThan(y('casa', 1, 0))
  expect(y('casa', 9, 0)).toBe(y('casa', 3, 0))
  expect(y('fora', 1, 0)).toBeGreaterThan(LINHA_DAGUA)
  expect(y('fora', 0, 2)).toBeGreaterThan(y('fora', 0, 1))
})

test.each([0, 1, 15, 42, 44])('com %i jogos, o resto da temporada vira traço e nada sai do desenho', (quantos) => {
  const jogos = Array.from({ length: quantos }, (_, i) => jogo(String(i % 9), { mando: i % 2 ? 'fora' : 'casa' }))
  for (const janela of [375, 700, 1280]) {
    const mar = desenharMar(jogos, janela)
    expect(mar.faltam).toHaveLength(Math.max(0, 42 - quantos))
    if (quantos > 0) expect(mar.passo).toBeGreaterThanOrEqual(24)
    else expect(mar.largura).toBe(janela)
    expect(mar.largura).toBeGreaterThanOrEqual(janela)
    const xs = [...mar.pontos, ...mar.faltam].map((p) => p.x)
    expect(Math.max(...xs)).toBeLessThan(mar.largura)
    expect(mar.azul).not.toMatch(/NaN|undefined/)
  }
})

test('resultado e datas por extenso', () => {
  expect(resultadoDe(jogo('1', { golsPro: 2, golsContra: 2 }))).toBe('E')
  expect(diaPorExtenso('2026-12-20')).toBe('domingo, 20 de dezembro')
  expect(diaEMes('2026-07-01')).toBe('1º de julho')
})
