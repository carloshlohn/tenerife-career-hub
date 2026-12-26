import { expect, test } from 'vitest'
import type { DadosJogador } from '../dados/modelos'
import {
  alcanceDo, buscar, estaLivre, FILTRO_VAZIO, motivo, necessidades, referenciaDe, sugerir, type Contexto, type Filtro,
} from './busca'
import { atributos, jogador } from './fabrica.test-util'
import { FORMACOES } from './formacoes'
import { PERFIS } from './perfis'

const HOJE = '2026-07-01'
const ctx: Contexto = { hoje: HOJE, elencoIds: new Set([1]), pesos: PERFIS }
const fora = (id: number, dados: Partial<DadosJogador> = {}) =>
  jogador(id, { clubeId: 9, clube: 'Clube Inventado', liga: 'Liga Inventada', salario: 1000, contratoAte: 2029, ...dados })
const ids = (base: DadosJogador[], filtro: Partial<Filtro> = {}) =>
  buscar(base, { ...FILTRO_VAZIO, ...filtro }, null, ctx).resultados.map((r) => r.jogador.id)

test('ficam fora o elenco, os cedidos por ele, a base, o futebol feminino e os aposentados', () => {
  const base = [
    fora(1), fora(2), fora(3, { genero: 'F' }), fora(4, { aposentado: true }),
    fora(5, { clube: 'Academia', clubeId: null }), fora(6, { donoId: 260 }),
  ]
  expect(ids(base)).toEqual([2])
})

test('posição secundária conta, e o lado do lateral também', () => {
  const base = [fora(2, { posicoes: ['CB', 'RB'] }), fora(3, { posicoes: ['LB'] }), fora(4, { posicoes: ['RWB'] })]
  expect(ids(base, { posicao: 'RB' })).toEqual([2, 4])
})

test('salário acima do limite digitado permanece, com aviso', () => {
  const { resultados } = buscar([fora(2, { salario: 5000 }), fora(3)], { ...FILTRO_VAZIO, salarioMax: 2000 }, null, ctx)
  expect(resultados.map((r) => r.salarioAcima)).toEqual([true, false])
})

test('sem nome, sem clube, sem posição e sem atributos não quebram', () => {
  const base = [
    fora(2, { nome: null }), fora(3, { clube: null, clubeId: null, liga: null, contratoAte: null }),
    fora(4, { posicoes: [] }), fora(5, { atributos: atributos(null) }),
  ]
  const { resultados } = buscar(base, FILTRO_VAZIO, jogador(1), ctx)
  expect(resultados).toHaveLength(4)
  expect(resultados[2]).toMatchObject({ nota: null, diferenca: null })
  expect(resultados[3]).toMatchObject({ nota: null, diferenca: null })
  expect(ids(base, { nome: 'jogador 2' })).toEqual([2])
  expect(ids(base, { contratoAteMax: 2027 })).toEqual([3])
  expect(ids(base, { soLivres: true })).toEqual([3])
})

test('livre é só quem está sem clube de verdade', () => {
  const semClube = { clube: null, clubeId: null, liga: null }
  const casos = [fora(2, semClube), fora(3, { ...semClube, donoId: 12 }), fora(4, { clube: 'Academia', clubeId: null }), fora(5, { clube: null }), fora(6)]
  expect(casos.map(estaLivre)).toEqual([true, false, false, false, false])
  expect(ids(casos, { soLivres: true })).toEqual([2])
})

test('cada filtro corta, e valor desconhecido não passa por conhecido', () => {
  const base = [
    fora(2, {
      nome: 'Édson Prado', nascimento: '2004-01-01', overall: 70, potencial: 80, clausula: 500, contratoAte: 2027,
      nacionalidadeId: 54, liga: 'Liga A', playstyles: ['Intercept'], playstylesPlus: ['Block'],
    }),
    fora(3, { nome: 'Outro', nascimento: '1994-01-01', overall: 60, potencial: 85 }),
  ]
  const casos: Partial<Filtro>[] = [
    { nome: 'edson' }, { idadeMax: 25 }, { overallMin: 65 }, { potencialMin: 78 }, { clausulaMax: 600 },
    { contratoAteMax: 2027 }, { nacionalidadeId: 54 }, { liga: 'Liga A' }, { playstyles: ['Intercept', 'Block'] },
  ]
  for (const filtro of casos) expect([filtro, ids(base, filtro)]).toEqual([filtro, [2]])
  expect(ids(base, { idadeMin: 26 })).toEqual([3])
})

test('o alcance esconde e conta por motivo só quem passaria nos outros filtros', () => {
  const base = [
    fora(2), fora(3, { salario: 9000 }), fora(4, { overall: 80 }), fora(5, { potencial: 90, nascimento: '2006-01-01' }),
    fora(6, { potencial: 90, nascimento: '1994-01-01' }), fora(7, { donoId: 12 }), fora(8, { salario: 9000, posicoes: ['GK'] }),
  ]
  const alcance = { salario: 5000, overall: 72, potencial: 80 }
  const { resultados, escondidos } = buscar(base, { ...FILTRO_VAZIO, posicao: 'CDM', alcance }, null, ctx)
  expect(resultados.map((r) => r.jogador.id)).toEqual([2, 6])
  expect(escondidos).toEqual({ emprestado: 1, salario: 1, nivel: 2 })
})

test('o alcance sai do elenco e da verba, com o salário de quem sairia', () => {
  const elenco = [
    jogador(1, { salario: 7000, overall: 72, potencial: 88, nascimento: '1993-01-01' }),
    jogador(2, { salario: 1000, overall: 64, potencial: 79, nascimento: '2006-01-01' }),
  ]
  expect(alcanceDo(elenco, HOJE, 9000, null)).toEqual({ salario: 7000, overall: 72, potencial: 79 })
  // Sem a verba no save, não há limite de salário.
  expect(alcanceDo(elenco, HOJE, null, null).salario).toBeNull()
  expect(alcanceDo(elenco, HOJE, 2000, null).salario).toBe(2000)
  expect(alcanceDo(elenco, HOJE, 2000, 1000).salario).toBe(3000)
  expect(alcanceDo([], HOJE, null, null)).toEqual({ salario: null, overall: null, potencial: null })
})

test('a referência é o titular de menor encaixe; sem vaga na formação, o melhor do elenco', () => {
  const elenco = [
    jogador(1, { posicoes: ['CM'], atributos: atributos(70) }), jogador(2, { posicoes: ['CM'], atributos: atributos(60) }),
    jogador(3, { atributos: atributos(50) }), jogador(4, { atributos: atributos(66) }),
  ]
  const titulares = { 'mc-e': 1, 'mc-d': 2 }
  expect(referenciaDe('CM', elenco, titulares, FORMACOES['4-4-2'], PERFIS)).toMatchObject({ titular: true, jogador: { id: 2 } })
  expect(referenciaDe('CDM', elenco, titulares, FORMACOES['4-4-2'], PERFIS)).toMatchObject({ titular: false, jogador: { id: 4 } })
  expect(referenciaDe('GK', elenco, titulares, FORMACOES['4-4-2'], PERFIS)).toBeNull()
})

const vagas = [{ chave: 'mc-e', posicao: 'CM' as const }, { chave: 'ata-e', posicao: 'ST' as const }]
const time = [
  jogador(1, { nome: 'Velho', posicoes: ['CM'], nascimento: '1993-01-01', atributos: atributos(72) }),
  jogador(2, { nome: 'Reserva', posicoes: ['CM'], atributos: atributos(60) }),
  jogador(3, { nome: 'Nove', posicoes: ['ST'], atributos: atributos(66) }),
  jogador(4, { posicoes: ['ST'], atributos: atributos(65) }),
]
const doTime = { ...ctx, elencoIds: new Set([1, 2, 3, 4]) }

test('necessidades vêm do diretor: sucessor jovem e titular melhor que o mais fraco', () => {
  const lista = necessidades(time, { 'mc-e': 1, 'ata-e': 3 }, vagas, doTime)
  expect(lista.map((n) => [n.tipo, n.posicao, n.referencia?.id, n.minimo, n.idadeMax])).toEqual([
    ['sucessao', 'CM', 1, 67, 28],
    ['encaixe', 'ST', 3, 66, 29],
  ])
  expect(lista[0]!.motivo).toContain('Velho')
})

test('com reserva veterano melhor que ele, o sucessor ainda só precisa chegar perto do titular', () => {
  const titular = jogador(1, { posicoes: ['CM'], nascimento: '1990-01-01', atributos: atributos(70) })
  const reserva = jogador(2, { posicoes: ['CM'], nascimento: '1993-01-01', atributos: atributos(74) })
  const [n] = necessidades([titular, reserva], { 'mc-e': 1 }, vagas.slice(0, 1), doTime)
  expect(n).toMatchObject({ tipo: 'sucessao', minimo: 65, idadeMax: 28 })
})

test('ninguém na posição: necessidade sem referência nem mínimo', () => {
  const [falta] = necessidades(time.slice(2), { 'ata-e': 3 }, vagas, doTime)
  expect(falta).toMatchObject({ tipo: 'profundidade', posicao: 'CM', referencia: null, minimo: null })
})

test('três sugestões por necessidade, por caminhos diferentes, todas acima do mínimo', () => {
  const [sucessao] = necessidades(time, { 'mc-e': 1, 'ata-e': 3 }, vagas, doTime)
  const mc = (id: number, nota: number, dados: Partial<DadosJogador> = {}) =>
    fora(id, { posicoes: ['CM'], atributos: atributos(nota), nascimento: '2000-01-01', potencial: 74, ...dados })
  const base = [
    mc(10, 80), mc(11, 78), mc(12, 70, { contratoAte: 2027 }), mc(13, 69, { nascimento: '2005-01-01', potencial: 82 }),
    mc(14, 90, { nascimento: '1992-01-01' }), mc(15, 60, { nascimento: '2006-01-01', potencial: 90 }),
  ]
  const { sugestoes, total } = sugerir(base, sucessao!, null, doTime)
  expect(sugestoes.map((s) => [s.caminho, s.jogador.id])).toEqual([['encaixe', 10], ['contrato', 12], ['futuro', 13]])
  expect(total).toBe(4)
  // Quem já foi sugerido não se repete, e a vaga sem candidato vai para o próximo encaixe.
  const outra = sugerir(base, sucessao!, null, doTime, new Set([12, 13]))
  expect(outra.sugestoes.map((s) => [s.caminho, s.jogador.id])).toEqual([['encaixe', 10], ['alternativa', 11]])
})

test('a busca com o encaixe mínimo acha os mesmos da necessidade, e os escondidos são só os que serviriam', () => {
  const [sucessao] = necessidades(time, { 'mc-e': 1, 'ata-e': 3 }, vagas, doTime)
  const mc = (id: number, nota: number, dados: Partial<DadosJogador> = {}) => fora(id, { posicoes: ['CM'], atributos: atributos(nota), ...dados })
  const base = [mc(10, 80), mc(11, 67), mc(12, 80, { salario: 9000 }), mc(13, 60, { salario: 9000 }), mc(14, 80, { donoId: 9 })]
  const alcance = { salario: 5000, overall: null, potencial: null }
  const { total, escondidos } = sugerir(base, sucessao!, alcance, doTime)
  expect([total, escondidos]).toEqual([1, { emprestado: 1, salario: 1, nivel: 0 }])
  const filtro = { ...FILTRO_VAZIO, posicao: 'CM' as const, idadeMax: sucessao!.idadeMax, encaixeMin: sucessao!.minimo, alcance }
  expect(buscar(base, filtro, null, doTime).resultados.map((r) => r.jogador.id)).toEqual([10])
})

test('o motivo cabe em uma frase, com os números', () => {
  const alvo = fora(9, { atributos: atributos(70, { interceptions: 80, stamina: 60 }) })
  const [r] = buscar([alvo], { ...FILTRO_VAZIO, posicao: 'CDM' }, jogador(1), ctx).resultados
  expect(motivo(r!, jogador(1), PERFIS)).toBe('Ganha em interceptação (+10); perde em fôlego (−10).')
})

test('22 mil jogadores em até 200 ms', () => {
  const base = Array.from({ length: 22_000 }, (_, i) =>
    fora(i + 10, { posicoes: i % 2 ? ['CM', 'CDM'] : ['ST'], atributos: atributos(40 + (i % 50)) }))
  buscar(base, FILTRO_VAZIO, jogador(1), ctx)
  const inicio = performance.now()
  expect(buscar(base, { ...FILTRO_VAZIO, nome: 'inventado' }, jogador(1), ctx).resultados).toHaveLength(22_000)
  expect(performance.now() - inicio).toBeLessThan(200)
})
