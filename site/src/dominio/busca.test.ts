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
  expect(escondidos).toEqual({ emprestado: 1, salario: 1, nivel: 2, verba: 0, semPreco: 0 })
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

const [sucessao] = necessidades(time, { 'mc-e': 1, 'ata-e': 3 }, vagas, doTime)
const mc = (id: number, nota: number, dados: Partial<DadosJogador> = {}) =>
  fora(id, { posicoes: ['CM'], atributos: atributos(nota), nascimento: '2000-01-01', potencial: 74, clausula: 100, salario: 0, ...dados })
const LIVRE = { clube: null, clubeId: null, liga: null, clausula: null }
/** O clube 50 tem gente de sobra: quem tem overall abaixo de 90 pode ser pedido emprestado. */
const clubeCheio = Array.from({ length: 18 }, (_, i) => fora(500 + i, { posicoes: ['GK'], overall: 90, clubeId: 50 }))
const jovem = (id: number, nota: number, dados: Partial<DadosJogador> = {}) =>
  mc(id, nota, { nascimento: '2005-01-01', clubeId: 50, clausula: 9000, ...dados })
const caminhos = (base: DadosJogador[], verba: number | null, ja = new Set<number>()) =>
  sugerir(base, sucessao!, null, { ...doTime, verba }, ja)

test('cada caminho traz o maior encaixe que dá para trazer agora', () => {
  const base = [
    ...clubeCheio, mc(10, 80, { clausula: 9000 }), mc(11, 78), mc(12, 77), mc(13, 70, LIVRE), mc(14, 69, LIVRE), jovem(15, 76),
    jovem(16, 75), mc(17, 60, LIVRE),
  ]
  const { sugestoes, faltas, total, escondidos } = caminhos(base, 1000)
  expect(sugestoes.map((s) => [s.caminho, s.jogador.id, s.apertado])).toEqual([['verba', 11, false], ['livre', 13, false], ['emprestimo', 15, false]])
  expect(faltas).toEqual([])
  // Dois com clube e dois livres cabem; três custam 9.000.
  expect([total, escondidos.verba]).toEqual([4, 3])
  // Quem já foi sugerido não se repete.
  expect(caminhos(base, 1000, new Set([11, 13, 15])).sugestoes.map((s) => s.jogador.id)).toEqual([12, 14, 16])
})

test('o salário de um ano sai da mesma verba, também do livre e do emprestado', () => {
  const base = [
    ...clubeCheio, mc(10, 80, { salario: 20 }), mc(11, 78, { salario: 10 }), mc(12, 77, { ...LIVRE, salario: 20 }),
    mc(13, 70, { ...LIVRE, salario: 10 }), jovem(14, 76, { salario: 20 }), jovem(15, 75, { salario: 10 }),
  ]
  expect(caminhos(base, 1000).sugestoes.map((s) => [s.caminho, s.jogador.id])).toEqual([['verba', 11], ['livre', 13], ['emprestimo', 15]])
  expect(caminhos(base, 500).faltas.map((f) => [f.caminho, f.foraDaVerba, f.menorCusto?.valor])).toEqual([
    ['verba', 4, 620], ['livre', 2, 520], ['emprestimo', 2, 520],
  ])
  const filtro = { ...FILTRO_VAZIO, posicao: 'CM' as const }
  const achar = (f: Partial<Filtro>) => buscar(base, { ...filtro, ...f }, null, { ...doTime, verba: 1000 }).resultados.map((r) => r.jogador.id)
  expect(achar({})).toEqual([11, 13])
  expect(achar({ soEmprestimo: true })).toEqual([15])
})

test('se todos os que têm clube passam do teto, o motivo é o teto, e não a falta de gente', () => {
  const alcance = { salario: 5, overall: null, potencial: null }
  const base = [mc(10, 80, { salario: 9 }), mc(11, 78, { salario: 9 }), mc(12, 78, { ...LIVRE, salario: 9 }), mc(13, 78, { salario: 9, donoId: 3 })]
  const { faltas } = sugerir(base, sucessao!, alcance, { ...doTime, verba: 1000 })
  expect(faltas[0]).toEqual({ caminho: 'verba', jaSugerido: false, foraDoAlcance: 2, foraDaVerba: 0, menorCusto: null })
})

test('quem não tem preço ou está emprestado não conta como barrado pela verba', () => {
  const base = [mc(10, 80, { clausula: 9000 }), mc(11, 80, { contratoAte: null }), mc(12, 80, { donoId: 3 }), mc(13, 80)]
  const esperado = { emprestado: 1, salario: 0, nivel: 0, verba: 1, semPreco: 1 }
  expect(caminhos(base, 1000).escondidos).toEqual(esperado)
  expect(buscar(base, { ...FILTRO_VAZIO, posicao: 'CM' }, null, { ...doTime, verba: 1000 }).escondidos).toEqual(esperado)
  // O emprestado não se compra: sobra só quem custa demais.
  expect(caminhos(base.slice(0, 3), 1000).faltas[0]).toMatchObject({ foraDaVerba: 2, menorCusto: { valor: 9000 } })
})

test('sem livre dentro do teto, vem o melhor que a verba paga, com o alerta do que passa', () => {
  const alcance = { salario: 5, overall: 70, potencial: null }
  const rodar = (base: DadosJogador[]) => sugerir(base, sucessao!, alcance, { ...doTime, verba: 1000 }).sugestoes.map((s) => [s.jogador.id, s.alertas])
  const caro = mc(20, 80, { ...LIVRE, salario: 10 })
  const bom = mc(21, 79, { ...LIVRE, salario: 5, overall: 74 })
  expect(rodar([mc(22, 90, { ...LIVRE, salario: 30 }), caro, bom])).toEqual([[20, ['salario']]])
  expect(rodar([bom])).toEqual([[21, ['nivel']]])
  expect(rodar([mc(23, 79, { ...LIVRE, salario: 10, overall: 74 })])).toEqual([[23, ['salario', 'nivel']]])
  // Havendo um dentro do teto, é ele, mesmo com encaixe menor.
  expect(rodar([caro, mc(24, 70, { ...LIVRE, salario: 5 })])).toEqual([[24, []]])
})

test('se ninguém cabe pelo máximo, vale o valor central, e isso é dito', () => {
  const base = [mc(10, 80, { clausula: null }), mc(11, 90, { clausula: null, overall: 80 })]
  const preco = buscar(base, FILTRO_VAZIO, null, doTime).resultados[0]!.preco!
  expect(caminhos(base, preco.valor).sugestoes.map((s) => [s.caminho, s.jogador.id, s.apertado])).toEqual([['verba', 10, true]])
  expect(caminhos(base, preco.maximo).sugestoes[0]).toMatchObject({ apertado: false })
})

test('o caminho que falta diz por quê: o menor custo, quem ficou fora do alcance ou já foi sugerido', () => {
  const base = [...clubeCheio, mc(10, 80, { clausula: 5000 }), mc(11, 78, LIVRE), jovem(12, 76, { salario: 9000 })]
  const alcance = { salario: 5000, overall: null, potencial: null }
  const { sugestoes, faltas } = sugerir(base, sucessao!, alcance, { ...doTime, verba: 100 }, new Set([11]))
  expect(sugestoes).toEqual([])
  expect(faltas).toEqual([
    { caminho: 'verba', jaSugerido: false, foraDoAlcance: 0, foraDaVerba: 1, menorCusto: { valor: 5000, minimo: 5000, maximo: 5000 } },
    { caminho: 'livre', jaSugerido: true, foraDoAlcance: 0, foraDaVerba: 0, menorCusto: null },
    { caminho: 'emprestimo', jaSugerido: false, foraDoAlcance: 1, foraDaVerba: 0, menorCusto: null },
  ])
})

test('sem saber a verba, o preço não elimina ninguém', () => {
  const { sugestoes, total } = caminhos([mc(10, 80, { clausula: 9e9 }), mc(11, 78, { clausula: null })], null)
  expect(sugestoes.map((s) => [s.caminho, s.jogador.id, s.apertado])).toEqual([['verba', 10, false]])
  expect(total).toBe(2)
})

test('a busca esconde quem não cabe na verba, e o de empréstimo só conta o salário', () => {
  const base = [...clubeCheio, mc(10, 80), mc(11, 78, { clausula: 9000 }), mc(12, 70, LIVRE), jovem(13, 76)]
  const achar = (filtro: Partial<Filtro>, verba: number | null = 1000) => {
    const { resultados, escondidos } = buscar(base, { ...FILTRO_VAZIO, posicao: 'CM', ...filtro }, null, { ...doTime, verba })
    return [resultados.map((r) => r.jogador.id), escondidos.verba]
  }
  expect(achar({})).toEqual([[10, 12], 2])
  expect(achar({ cabeNaVerba: false })).toEqual([[10, 11, 12, 13], 0])
  expect(achar({}, null)).toEqual([[10, 11, 12, 13], 0])
  expect(achar({ soLivres: true })).toEqual([[12], 0])
  expect(achar({ soEmprestimo: true })).toEqual([[13], 0])
})

test('a busca com o encaixe mínimo acha os mesmos da necessidade, e os escondidos são só os que serviriam', () => {
  const base = [mc(10, 80), mc(11, 67), mc(12, 80, { salario: 9000 }), mc(13, 60, { salario: 9000 }), mc(14, 80, { donoId: 9 })]
  const alcance = { salario: 5000, overall: null, potencial: null }
  const { total, escondidos } = sugerir(base, sucessao!, alcance, doTime)
  expect([total, escondidos]).toEqual([1, { emprestado: 1, salario: 1, nivel: 0, verba: 0, semPreco: 0 }])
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
