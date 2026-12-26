import { expect, test } from 'vitest'
import type { Tatica } from '../dados/modelos'
import { encaixeMedio, escalar, lugares, preencherVagas, titularesNa } from './escalacao'
import { atributos, jogador } from './fabrica.test-util'
import { FORMACOES } from './formacoes'

const POSICOES = ['GK', 'LB', 'CB', 'CB', 'RB', 'LM', 'CM', 'CM', 'RM', 'ST', 'ST'] as const
const onze = POSICOES.map((p, i) => jogador(i + 1, { posicoes: [p] }))
const tatica = (dados: Partial<Tatica>) => ({ formacao: '4-4-2', titulares: {}, ...dados }) as Tatica

test('escalar quem já está em campo troca os dois de lugar', () => {
  expect(escalar({ gol: 1, le: 2, ld: null }, 'le', 1)).toEqual({ gol: 2, le: 1, ld: null })
  expect(escalar({ gol: 1, ld: null }, 'ld', 1)).toEqual({ gol: null, ld: 1 })
  expect(escalar({ gol: 1 }, 'gol', 9)).toEqual({ gol: 9 })
})

test('preencher mantém quem está, usa quem atua na posição e não repete ninguém', () => {
  const reserva = jogador(20, { posicoes: ['GK'], atributos: atributos(40) })
  const t = preencherVagas(FORMACOES['4-4-2'], { gol: 20 }, [...onze, reserva])
  expect(t.gol).toBe(20)
  expect(new Set(Object.values(t)).size).toBe(11)
  expect(Object.values(t)).not.toContain(1)
})

test('a vaga com menos candidatos escolhe primeiro', () => {
  const soLateral = jogador(1, { posicoes: ['LB'], atributos: atributos(60) })
  const versatil = jogador(2, { posicoes: ['LB', 'LM'], atributos: atributos(80) })
  const t = preencherVagas(FORMACOES['4-4-2'], {}, [soLateral, versatil])
  expect([t.le, t.me]).toEqual([1, 2])
})

test('trocar de formação mantém o time; a guardada vence; ninguém de linha vai para o gol', () => {
  const atual = tatica({ titulares: preencherVagas(FORMACOES['4-4-2'], {}, onze) })
  const nova = titularesNa('4-3-3', atual, [], onze)
  expect(new Set(Object.values(nova))).toEqual(new Set(onze.map((j) => j.id)))
  expect(nova.gol).toBe(1)
  const guardada = tatica({ formacao: '4-3-3', titulares: { gol: 9 } })
  expect(titularesNa('4-3-3', atual, [guardada], onze)).toEqual({ gol: 9 })
  const semGoleiro = tatica({ titulares: { ...atual.titulares, gol: null } })
  expect(titularesNa('4-3-3', semGoleiro, [], onze).gol).toBeNull()
})

test('média só com encaixe conhecido; titular que saiu do elenco vira vaga', () => {
  const semDados = jogador(2, { posicoes: ['LB'], atributos: atributos(null) })
  const ocupados = lugares('4-4-2', { gol: 1, le: 2, ld: 99, md: 1 }, [onze[0]!, semDados])
  expect(encaixeMedio(ocupados)).toEqual({ media: 70, conhecidos: 2 })
  expect(ocupados.find((l) => l.vaga.chave === 'ld')?.titular).toBeNull()
  expect(ocupados.find((l) => l.vaga.chave === 'md')?.foraDePosicao).toBe(true)
})
