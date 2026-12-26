import { expect, test } from 'vitest'
import type { LinhaTabela } from '../contrato/arquivoSave'
import { novoRegistro, type Partida } from '../dados/modelos'
import {
  comparadoALiga, destaques, desempenho, divisaoPorIdade, divisaoPorPosicao, filtroPadrao, jogosDoFiltro, mediaDoTime, melhorEPior,
  numerosPorJogador, porCompeticao, sequenciaAtual, type Atleta,
} from './estatisticasDoTime'
import type { Jogado } from './mar'

type Atuacao = Partida['atuacoes'][number]
const atuacao = (id: number, dados: Partial<Atuacao> = {}): Atuacao => ({
  jogadorId: id, jogadorChave: `c${id}`, minutos: 90, gols: 0, assistencias: 0, semSofrerGol: false, nota: 7, notaExata: true,
  posicao: null, ...dados,
})
let dia = 0
const jogo = (golsPro: number, golsContra: number, dados: Partial<Partida> = {}): Jogado => ({
  ...novoRegistro('jogo', 'importada'), chaveSave: crypto.randomUUID(), atuacoes: [], atuacoesCompletas: true, temporadaId: 't1',
  adversario: 'UD Ventisca', mando: 'casa', competicao: 'Liga', tipo: 'liga', data: `2026-09-${String((++dia % 28) + 1).padStart(2, '0')}`,
  rodada: null, escalacao: null, gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, rascunho: false, ...dados, golsPro, golsContra,
})

test('o filtro separa oficiais e amistosos, e sem oficiais o padrão são os amistosos', () => {
  const amistoso = jogo(1, 0, { tipo: 'amistoso' })
  const copa = jogo(2, 0, { tipo: 'copa' })
  const outra = jogo(2, 0, { temporadaId: 't0' })
  expect(filtroPadrao([amistoso, outra], 't1')).toBe('amistosos')
  expect(filtroPadrao([amistoso, copa], 't1')).toBe('oficiais')
  expect(filtroPadrao([], 't1')).toBe('oficiais')
  expect(jogosDoFiltro([amistoso, copa, outra], 't1', 'oficiais')).toEqual([copa])
  expect(jogosDoFiltro([amistoso, copa, outra], 't1', 'todos')).toHaveLength(2)
})

test('soma por jogador: participações por 90 só com minutos conhecidos, e a melhor nota', () => {
  const numeros = numerosPorJogador([
    jogo(3, 0, { atuacoes: [atuacao(1, { gols: 2, minutos: 45, nota: 9 }), atuacao(2, { assistencias: 1, nota: null })] }),
    jogo(1, 0, { atuacoes: [atuacao(1, { assistencias: 1, minutos: 45, nota: 6, notaExata: false })] }),
    jogo(1, 0, { atuacoes: [atuacao(1, { gols: 1, minutos: null, nota: 6 })] }),
  ])
  expect(numeros.get('c1')).toMatchObject({
    jogos: 3, minutos: 90, gols: 3, assistencias: 1, participacoes: 4, porNoventa: 3, nota: 7, melhorNota: 9, melhorNotaExata: true,
  })
  expect(numeros.get('c2')).toMatchObject({ participacoes: 1, porNoventa: 1, nota: null, melhorNota: null })
  expect(numerosPorJogador([jogo(1, 0, { atuacoes: [atuacao(1, { minutos: null })] })]).get('c1')!.porNoventa).toBeNull()
})

test('destaques: empate mostra todos, a nota pede um terço dos jogos, e zero gol não tem artilheiro', () => {
  const jogos = [
    jogo(2, 0, { atuacoes: [atuacao(1, { gols: 1 }), atuacao(2, { gols: 1 }), atuacao(3, { nota: 10, minutos: 5 })] }),
    ...Array.from({ length: 5 }, () => jogo(0, 0, { atuacoes: [atuacao(1, { nota: 7 }), atuacao(2, { nota: 8 })] })),
  ]
  const d = destaques(jogos)
  expect(d.artilheiros).toEqual({ valor: 1, chaves: ['c1', 'c2'] })
  expect(d.garcons).toBeNull()
  expect(d.minimoDeJogos).toBe(2)
  expect(d.melhorNota?.chaves).toEqual(['c2'])
  expect(d.maisMinutos).toEqual({ valor: 540, chaves: ['c1', 'c2'] })
})

test('desempenho: aproveitamento, médias, sem sofrer e sem marcar', () => {
  expect(desempenho([jogo(2, 0), jogo(1, 1), jogo(0, 3), jogo(0, 0)])).toEqual({
    jogos: 4, vitorias: 1, empates: 2, derrotas: 1, golsPro: 3, golsContra: 4, aproveitamento: 5 / 12, golsProPorJogo: 0.75,
    golsContraPorJogo: 1, semSofrer: 2, semMarcar: 2,
  })
  expect(desempenho([])).toMatchObject({ jogos: 0, aproveitamento: null, golsProPorJogo: null })
})

test('nota do time: a média de cada jogo, e depois dos jogos que têm nota', () => {
  const comNotas = jogo(1, 0, { atuacoes: [atuacao(1, { nota: 8 }), atuacao(2, { nota: 6 }), atuacao(3, { nota: null })] })
  expect(mediaDoTime([comNotas])).toBe(7)
  expect(mediaDoTime([comNotas, jogo(1, 0, { atuacoes: [atuacao(1, { nota: 9 })] }), jogo(1, 0)])).toBe(8)
  expect(mediaDoTime([jogo(1, 0)])).toBeNull()
})

test('maior vitória e pior derrota pelo saldo; no empate, mais gols e a mais recente', () => {
  const [a, b, c, d] = [jogo(3, 0), jogo(4, 1), jogo(0, 1), jogo(2, 2)]
  expect(melhorEPior([a, b, c, d])).toEqual({ vitoria: b, derrota: c })
  expect(melhorEPior([d])).toEqual({ vitoria: null, derrota: null })
})

test('sequência atual: o último resultado repetido e, se for maior, a série sem perder ou sem vencer', () => {
  expect(sequenciaAtual([jogo(0, 1), jogo(1, 0), jogo(2, 0)])).toEqual({ resultado: 'V', jogos: 2, semPerder: 2, semVencer: 0 })
  expect(sequenciaAtual([jogo(1, 0), jogo(1, 1)])).toEqual({ resultado: 'E', jogos: 1, semPerder: 2, semVencer: 1 })
  expect(sequenciaAtual([])).toBeNull()
})

test('por competição, na ordem em que apareceram', () => {
  const linhas = porCompeticao([jogo(1, 0), jogo(0, 1, { competicao: 'Copa', tipo: 'copa' }), jogo(2, 0)])
  expect(linhas.map((l) => [l.nome, l.numeros.jogos, l.numeros.vitorias])).toEqual([['Liga', 2, 2], ['Copa', 1, 0]])
})

const linha = (clubeId: number, golsPro: number, golsContra: number, jogos = 2): LinhaTabela => ({
  clubeId, clube: null, posicao: 1, jogos, vitorias: 0, empates: 0, derrotas: 0, golsPro, golsContra, pontos: 0,
})

test('contra a liga: gols por jogo, média de todos e colocação; empatados dividem o lugar', () => {
  const liga = comparadoALiga([linha(260, 4, 1), linha(1, 6, 4), linha(2, 4, 5), linha(3, 0, 4)])!
  expect(liga.ataque).toEqual({ media: 2, daLiga: 14 / 8, posicao: 2 })
  expect(liga.defesa).toEqual({ media: 0.5, daLiga: 14 / 8, posicao: 1 })
  expect(liga.clubes).toBe(4)
  expect(comparadoALiga([linha(260, 0, 0, 0), linha(1, 1, 0)])).toBeNull()
  expect(comparadoALiga([linha(1, 1, 0)])).toBeNull()
  // Quem ainda não jogou não entra na média nem na colocação.
  expect(comparadoALiga([linha(260, 1, 1, 1), linha(1, 0, 0, 0)])).toMatchObject({ clubes: 1, ataque: { posicao: 1 } })
})

const atletas = new Map<string, Atleta>([
  ['c1', { posicao: 'ST', idadeEm: () => 20 }], ['c2', { posicao: 'CB', idadeEm: () => 22 }], ['c3', { posicao: 'CB', idadeEm: () => 29 }],
])
const doisJogos = [
  jogo(3, 0, { atuacoes: [atuacao(1, { gols: 1, minutos: 60, nota: 8 }), atuacao(2, { gols: 1, nota: 6 }), atuacao(9, { minutos: 30 })] }),
  jogo(0, 0, { atuacoes: [atuacao(2, { nota: 7 }), atuacao(3, { nota: null, minutos: null })] }),
]

test('por posição, do gol ao ataque: gols, minutos e nota; sem ficha, "não informada"', () => {
  expect(divisaoPorPosicao(doisJogos, atletas)).toEqual([
    { posicao: 'CB', jogadores: 2, minutos: 180, faltamMinutos: true, gols: 1, assistencias: 0, nota: 6.5 },
    { posicao: 'ST', jogadores: 1, minutos: 60, faltamMinutos: false, gols: 1, assistencias: 0, nota: 8 },
    { posicao: null, jogadores: 1, minutos: 30, faltamMinutos: false, gols: 0, assistencias: 0, nota: 7 },
  ])
})

test('por idade no dia do jogo: até 21, 22 a 28, 29 ou mais, e quem não tem idade', () => {
  const faixas = divisaoPorIdade(doisJogos, atletas)
  expect(faixas.map((f) => [f.faixa, f.jogadores, f.minutos])).toEqual([
    ['ate21', 1, 60], ['de22a28', 1, 180], ['de29', 1, null], ['semIdade', 1, 30],
  ])
  const aniversario = new Map<string, Atleta>([['c1', { posicao: 'ST', idadeEm: (data) => (data < '2026-09-15' ? 21 : 22) }]])
  const virou = divisaoPorIdade(
    [jogo(0, 0, { data: '2026-09-10', atuacoes: [atuacao(1)] }), jogo(0, 0, { data: '2026-09-20', atuacoes: [atuacao(1)] })], aniversario,
  )
  expect(virou.map((f) => [f.faixa, f.minutos])).toEqual([['ate21', 90], ['de22a28', 90], ['de29', 0]])
})
