import { expect, test } from 'vitest'
import { partida } from '../dados/backup.test-util'
import type { Partida } from '../dados/modelos'
import { diaEMes, diaPorExtenso } from './datas'
import { desenharMar, jogosEncerrados, jogosSemPlacar, LINHA_DAGUA, resultadoDe, type Jogado } from './mar'

const jogo = (id: string, mudancas: Partial<Partida> = {}) =>
  ({ ...partida(id, `2026-08-01T00:00:0${id}.000Z`), chaveSave: null, ...mudancas }) as Jogado

test('ordena por data e tira repetidos, rascunhos e jogos sem placar', () => {
  const partidas = [
    jogo('1', { data: '2026-09-10' }),
    jogo('3', { data: '2026-08-20', chaveSave: 'a' }),
    jogo('4', { data: '2026-08-20', chaveSave: 'a' }),
    jogo('5', { rascunho: true }),
    jogo('6', { golsPro: null }),
    jogo('7', { temporadaId: 'outra' }),
  ]
  expect(jogosEncerrados(partidas, 't1').map((p) => p.id)).toEqual(['3', '1'])
})

const ordem = (...partidas: Partida[]) => jogosEncerrados(partidas, 't1').map((p) => p.id)

test('jogo sem data vem depois do que já estava registrado e antes do que foi registrado depois dele', () => {
  const antes = jogo('1', { data: '2026-09-10' })
  const semData = jogo('2', { data: null })
  const depois = jogo('3', { data: '2026-09-20' })
  expect(ordem(antes, semData)).toEqual(['1', '2'])
  expect(ordem(depois, semData, antes)).toEqual(['1', '2', '3'])
  // Dois sem data seguem a ordem em que foram registrados.
  expect(ordem(jogo('4', { data: null }), depois, semData, antes)).toEqual(['1', '2', '3', '4'])
  // Um jogo antigo registrado mais tarde continua no lugar da data dele.
  expect(ordem(antes, semData, jogo('5', { data: '2026-08-01' }))).toEqual(['5', '1', '2'])
})

test('com a rodada, o jogo sem data entra entre as rodadas vizinhas da mesma competição', () => {
  const r = (id: string, rodada: number, data: string | null, mais: Partial<Partida> = {}) => jogo(id, { rodada, data, ...mais })
  expect(ordem(r('1', 4, '2026-09-10'), r('2', 6, '2026-09-24'), r('3', 5, null))).toEqual(['1', '3', '2'])
  expect(ordem(r('1', 4, '2026-09-10'), r('3', 3, null))).toEqual(['3', '1'])
  // A rodada de uma copa não se compara com a da liga: vale a ordem de registro.
  expect(ordem(r('1', 4, '2026-09-10'), r('3', 1, null, { tipo: 'copa', competicao: 'Copa' }))).toEqual(['1', '3'])
})

const tabela = (jogos: number) => ({
  data: '2026-10-01', criadoEm: '2026-08-01T00:00:05.000Z', linhas: [{ clubeId: 260, jogos }],
})

test('conta os jogos da tabela que não têm placar, sem descontar os que vieram depois dela', () => {
  const lidos = [jogo('1', { data: '2026-08-20' }), jogo('2', { data: '2026-09-20' })]
  expect(jogosSemPlacar(lidos, tabela(20))).toBe(18)
  expect(jogosSemPlacar([...lidos, jogo('3', { data: '2026-10-08' })], tabela(20))).toBe(18)
  // Sem data: registrado antes da tabela, já está nela; depois, não.
  expect(jogosSemPlacar([...lidos, jogo('4', { data: null })], tabela(20))).toBe(17)
  expect(jogosSemPlacar([...lidos, jogo('6', { data: null })], tabela(20))).toBe(18)
  expect(jogosSemPlacar(lidos, tabela(1))).toBe(0)
  expect(jogosSemPlacar(lidos, null)).toBe(0)
})

test('jogos sem placar têm marca própria e não contam como rodadas que faltam', () => {
  const jogos = ['1', '2', '3', '4', '5'].map((id) => jogo(id))
  const mar = desenharMar(jogos, 1280, 15)
  expect([mar.pontos.length, mar.semPlacar.length, mar.faltam.length]).toEqual([5, 15, 22])
  expect(mar.semPlacar.at(-1)!).toBeLessThan(mar.pontos[0]!.x)
  expect(mar.faltam[0]!.x).toBeGreaterThan(mar.pontos.at(-1)!.x)
  expect(desenharMar([], 375, 20)).toMatchObject({ pontos: [], largura: 375 })
  expect(desenharMar([], 375, 20).faltam).toHaveLength(22)
  expect(desenharMar(jogos, 1280, 40).faltam).toHaveLength(0)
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
