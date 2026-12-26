import { expect, test } from 'vitest'
import { novoRegistro, type Classificacao, type Importacao, type Partida } from '../dados/modelos'
import type { Jogado } from './mar'
import {
  jogoRepetido, marcosDaCarreira, METAS_INICIAIS, metasDa, metasSeguintes, posicaoNaLiga, resumir, rodadas, sequencias,
  temporadaAtual, temporadaNova, temporadaParcial, ultimaEscalacao,
} from './temporada'

let n = 0
function jogo(placar: `${number}-${number}` | null, dados: Partial<Partida> = {}): Jogado {
  const [golsPro, golsContra] = placar?.split('-').map(Number) ?? [null, null]
  return {
    ...novoRegistro('jogo', 'manual'), id: `j${++n}`, chaveSave: null, atuacoes: [], atuacoesCompletas: false,
    temporadaId: 't', adversario: 'CD Marejada', mando: 'casa', competicao: 'Liga', tipo: 'liga', data: null, rodada: null,
    golsPro, golsContra, escalacao: null, gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, rascunho: false, ...dados,
  } as Jogado
}
const temporada = { ...temporadaNova('2026-07-01'), id: 't' }

test('as quatro metas iniciais existem, uma por temporada', () => {
  expect(METAS_INICIAIS).toHaveLength(4)
  const metas = ['2026', '2027', '2028', '2029'].flatMap((a) => metasDa(temporadaNova(`${a}-07-01`), []))
  expect(metas.map((m) => m.descricao)).toEqual([...METAS_INICIAIS])
  expect(metasDa(temporadaNova('2030-07-01'), [])).toEqual([])
  expect(metasSeguintes(temporada).map((m) => m.inicio)).toEqual(['2027-07-01', '2028-07-01', '2029-07-01'])
})

test('a meta inicial apagada não volta', () => {
  const [inicial] = metasDa(temporada, [])
  expect(metasDa(temporada, [{ ...inicial!, arquivado: true }])).toEqual([])
})

test('com todas encerradas, a atual é a seguinte', () => {
  expect(temporadaAtual([]).inicio).toBe('2026-07-01')
  expect(temporadaAtual([temporada]).id).toBe('t')
  expect(temporadaAtual([{ ...temporada, encerrada: true }]).inicio).toBe('2027-07-01')
})

test('a classificação do save vence a posição digitada', () => {
  const digitada = { ...temporada, posicaoDigitada: 3 }
  expect(posicaoNaLiga([], digitada)).toMatchObject({ valor: 3, origem: 'digitada' })
  const linha = {
    clubeId: 260, clube: 'CD Tenerife', posicao: 9, jogos: 1, vitorias: 0, empates: 1, derrotas: 0, golsPro: 0, golsContra: 0, pontos: 1,
  }
  const tabela = (data: string, posicao: number): Classificacao =>
    ({ ...novoRegistro('jogo', 'importada'), data, temporadaId: 't', linhas: [{ ...linha, posicao }] })
  expect(posicaoNaLiga([tabela('2026-10-01', 7), tabela('2026-09-01', 9)], digitada)).toMatchObject({ valor: 7, origem: 'save' })
})

test('antes do primeiro jogo, a tabela do save não diz a posição', () => {
  const linha = {
    clubeId: 260, clube: 'CD Tenerife', posicao: 11, jogos: 0, vitorias: 0, empates: 0, derrotas: 0, golsPro: 0, golsContra: 0, pontos: 0,
  }
  const tabela: Classificacao = { ...novoRegistro('jogo', 'importada'), data: '2026-07-01', temporadaId: 't', linhas: [linha] }
  expect(posicaoNaLiga([tabela], temporada)).toMatchObject({ valor: null, origem: 'digitada', linha: null, tabela })
  expect(posicaoNaLiga([tabela], { ...temporada, posicaoDigitada: 4 })).toMatchObject({ valor: 4, origem: 'digitada' })
})

test('resume os resultados', () => {
  expect(resumir([jogo('2-0'), jogo('1-1'), jogo('0-3')], 5)).toEqual({
    jogos: 3, vitorias: 1, empates: 1, derrotas: 1, golsPro: 3, golsContra: 4, posicao: 5,
  })
})

test('a rodada segue a ordem dos jogos e respeita a digitada', () => {
  const liga = [jogo('1-0'), jogo('1-0', { rodada: 5 }), jogo('1-0')]
  expect([...rodadas(liga).values()]).toEqual([1, 5, 6])
})

test('sequência só na terceira seguida; amistoso não conta nem interrompe', () => {
  const v = () => jogo('1-0')
  const terceira = v()
  expect(sequencias([v(), v(), jogo('0-1', { tipo: 'amistoso' }), terceira, v()])).toEqual([
    { resultado: 'V', jogos: 3, jogo: terceira },
  ])
  expect(sequencias([v(), v(), jogo('0-0'), v()])).toEqual([])
  expect(sequencias([jogo('0-1'), jogo('0-1'), jogo('0-2')])[0]).toMatchObject({ resultado: 'D' })
  expect(sequencias([jogo('0-0'), jogo('0-0'), jogo('0-0')])).toEqual([])
})

test('marcos: primeira vitória, clássico e 50 jogos, sem amistosos e só com a primeira temporada guardada', () => {
  const amistoso = jogo('4-0', { tipo: 'amistoso', adversario: 'UD Las Palmas' })
  const primeira = jogo('1-0')
  const classico = jogo('2-1', { adversario: 'UD Las Palmas' })
  const jogos = [amistoso, primeira, classico, ...Array.from({ length: 48 }, () => jogo('0-0'))]
  expect(marcosDaCarreira(jogos, true).map((m) => [m.chave, m.jogo.id])).toEqual([
    ['primeira-vitoria', primeira.id], ['classico', classico.id], ['jogos-50', jogos[50]!.id],
  ])
  expect(marcosDaCarreira(jogos, false)).toEqual([])
})

test('acha o jogo que seria repetido', () => {
  const doSave = jogo('2-1', { chaveSave: 'x', data: '2026-09-05', adversario: 'CD Marejada' })
  const digitado = jogo('2-1', { adversario: 'UD Serrania' })
  const marcado = jogo(null, { adversario: 'Portela' })
  const todas = [doSave, digitado, marcado]
  const novo = (dados: Partial<Partida>) => jogoRepetido(jogo('1-0', { adversario: 'marejada', ...dados }), todas)
  expect(novo({ data: '2026-09-05', adversario: 'Outro' })).toBe(doSave)
  expect(novo({})).toBe(doSave)
  expect(novo({ data: '2027-02-01' })).toBeNull()
  expect(novo({ mando: 'fora' })).toBeNull()
  expect(novo({ tipo: 'copa' })).toBeNull()
  expect(novo({ adversario: 'Serrania' })).toBeNull()
  expect(novo({ adversario: 'PORTELA', data: '2026-12-01' })).toBe(marcado)
  expect(novo({ adversario: '' })).toBeNull()
})

test('a última escalação vem do último jogo e só mantém quem está no elenco', () => {
  const escalacao = (gol: number) => ({ formacao: '4-3-3' as const, titulares: { gol, ata: 9 } })
  const partidas = [
    jogo('1-0', { data: '2026-09-01', escalacao: escalacao(1) }), jogo('1-0', { data: '2026-09-09', escalacao: escalacao(2) }),
    jogo(null, { data: '2026-09-20', escalacao: escalacao(3) }),
  ]
  expect(ultimaEscalacao(partidas, [], new Set([2]))).toEqual({ formacao: '4-3-3', titulares: { gol: 2, ata: null } })
  expect(ultimaEscalacao([], [], new Set([2]))).toBeNull()
})

test('o clássico é só contra a UD Las Palmas: o time B não conta', () => {
  const timeB = jogo('3-0', { adversario: 'Las Palmas Atlético' })
  const classico = jogo('2-1', { adversario: 'Las Palmas' })
  expect(marcosDaCarreira([timeB, classico], true).find((m) => m.chave === 'classico')?.jogo).toBe(classico)
  expect(marcosDaCarreira([timeB], true).map((m) => m.chave)).toEqual(['primeira-vitoria'])
})

test('os totais da temporada são parciais enquanto falta jogo ou estatística; jogo digitado cobre o que falta', () => {
  const importacao = (dados: Partial<Importacao> = {}): Importacao => ({
    ...novoRegistro('jogo', 'importada'), dataCarreira: '2026-10-01', geradoEm: '', sha256: '', temporadaId: 't', descartados: 0,
    incompletos: [1], jogosNaoLidos: [], estatisticasLidas: true, cedidos: [], avisos: [], ...dados,
  })
  const parcial = (importacoes: Importacao[], partidas: Partida[] = [], mudanca = {}) =>
    temporadaParcial({ ...temporada, ...mudanca }, { partidas, importacoes, classificacoes: [] })
  expect(parcial([])).toBe(false)
  expect(parcial([importacao()])).toBe(false)
  expect(parcial([], [], { fimNaoImportado: true })).toBe(true)
  expect(parcial([importacao({ estatisticasLidas: false })])).toBe(true)
  const falta = importacao({ jogosNaoLidos: [{ data: '2026-09-20', tipo: 'copa' }] })
  expect(parcial([falta])).toBe(true)
  expect(parcial([falta], [jogo('1-0', { data: '2026-09-20', tipo: 'copa' })])).toBe(false)
})

test('a última escalação é a do último jogo disputado, e um antigo sem data não passa na frente', () => {
  const escalado = (goleiro: number, dados: Partial<Partida>) =>
    jogo('1-0', { escalacao: { formacao: '4-4-2', titulares: { GK: goleiro } }, ...dados })
  const semData = escalado(1, { criadoEm: '2026-08-01T00:00:00.000Z' })
  const comData = escalado(2, { data: '2026-09-10', criadoEm: '2026-09-10T00:00:00.000Z' })
  expect(ultimaEscalacao([semData, comData], [], new Set([1, 2]))!.titulares).toEqual({ GK: 2 })
})

test('com jogos não lidos, só vale o número de rodada que foi gravado', () => {
  const liga = [jogo('1-0', { id: 'a' }), jogo('1-0', { id: 'b', rodada: 21 }), jogo('1-0', { id: 'c' })]
  expect([...rodadas(liga, true)]).toEqual([['b', 21]])
  expect([...rodadas(liga).values()]).toEqual([1, 21, 22])
})
