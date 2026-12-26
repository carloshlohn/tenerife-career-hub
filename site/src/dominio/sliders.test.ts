import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test } from 'vitest'
import { novoRegistro, type Partida, type VersaoSliders } from '../dados/modelos'
import { CONJUNTOS, SLIDERS } from './conjuntosSliders'
import { sugerir } from './sliders'

const conjunto = (id: string) => CONJUNTOS.find((c) => c.id === id)!
const v5 = conjunto('v5-classe-mundial')

const versao = (mudancas: VersaoSliders['valores'] = {}): VersaoSliders => ({
  ...novoRegistro('jogo', 'manual'),
  id: 'v1',
  nome: 'Minha',
  conjuntoId: v5.id,
  dificuldade: v5.dificuldade,
  minutosPorTempo: 6,
  valores: { ...v5.valores, ...mudancas },
  ativa: true,
})

let n = 0
function jogo(golsPro: number, golsContra: number, resto: Partial<Partida> = {}): Partida {
  n += 1
  return {
    ...novoRegistro('jogo', 'manual'),
    id: `p${n}`,
    chaveSave: null,
    atuacoes: [],
    atuacoesCompletas: false,
    temporadaId: 't1',
    adversario: 'Rival Inventado',
    mando: 'casa',
    competicao: 'Liga',
    tipo: 'liga',
    data: `2026-08-${String((n % 28) + 1).padStart(2, '0')}`,
    rodada: null,
    golsPro,
    golsContra,
    escalacao: null,
    gols: [],
    lesoes: [],
    cartoes: [],
    sliderVersaoId: 'v1',
    rascunho: false,
    ...resto,
  }
}
const jogos = (placares: [number, number][], resto: Partial<Partida> = {}) =>
  placares.map(([pro, contra], i) => jogo(pro, contra, { data: `2026-09-${10 + i}`, ...resto }))

// 13 pontos (4 vitórias e 1 empate) e saldo +8.
const BOA: [number, number][] = [[2, 0], [2, 0], [2, 0], [2, 0], [1, 1]]

test('V5 Classe Mundial tem 45 sliders e pique 36/36', () => {
  expect(SLIDERS).toHaveLength(45)
  expect(Object.keys(v5.valores)).toHaveLength(45)
  expect(v5.valores.sprintSpeed).toEqual({ usuario: 36, cpu: 36 })
  expect(v5.valores.powerBar).toEqual({ usuario: 50, cpu: null })
})

test('os outros conjuntos guardam o que a fonte diz e deixam vazio o que ela não diz', () => {
  expect(conjunto('v5-lendario').valores.finesseShotError).toEqual({ usuario: 62, cpu: 65 })
  const os = conjunto('os-v2-profissional')
  expect(os.dificuldade).toBe('Profissional')
  expect(os.valores.sprintSpeed).toEqual({ usuario: 34, cpu: 45 })
  expect(os.valores.crossError).toEqual({ usuario: 55, cpu: 30 })
  expect(os.valores.runFrequency).toEqual({ usuario: null, cpu: null })
  expect(os.valores.powerBar).toEqual({ usuario: null, cpu: null })
  expect(os.minutosPorTempo).toBeNull()
})

test('13 pontos e saldo +8 sobem o erro de passe rasteiro do usuário em 3', () => {
  expect(sugerir(jogos(BOA), versao())).toMatchObject({
    slider: 'normalGroundPassError',
    lado: 'usuario',
    de: 55,
    para: 58,
  })
})

test.each([
  ['média de 3 gols marcados', [[3, 2], [3, 2], [3, 3], [3, 3], [3, 3]], 'regularShotError', 'usuario', 63],
  ['média de 3 gols sofridos', [[2, 3], [2, 3], [3, 3], [1, 3], [2, 3]], 'regularShotError', 'cpu', 63],
  ['3 pontos e saldo -8', [[0, 2], [0, 2], [0, 2], [0, 2], [1, 0]], null, null, null],
  ['3 pontos e saldo -9', [[0, 2], [0, 2], [0, 2], [0, 2], [1, 1]], 'normalGroundPassError', 'usuario', 52],
] as const)('%s', (_, placares, slider, lado, para) => {
  const sugestao = sugerir(jogos(placares as unknown as [number, number][]), versao())
  if (slider === null) expect(sugestao).toBeNull()
  else expect(sugestao).toMatchObject({ slider, lado, para })
})

test('3 pontos e saldo exatamente -8 também baixam o passe', () => {
  const placares: [number, number][] = [[1, 1], [1, 1], [1, 1], [0, 4], [0, 4]]
  expect(sugerir(jogos(placares), versao())).toMatchObject({ slider: 'normalGroundPassError', para: 52 })
})

test('quatro jogos não geram sugestão', () => {
  expect(sugerir(jogos(BOA.slice(0, 4)), versao())).toBeNull()
})

test.each([
  ['amistoso', { tipo: 'amistoso' }],
  ['rascunho', { rascunho: true }],
  ['arquivado', { arquivado: true }],
  ['de outra versão', { sliderVersaoId: 'outra' }],
  ['sem placar', { golsContra: null }],
] as const)('jogo %s não conta', (_, resto) => {
  const lista = [...jogos(BOA.slice(0, 4)), ...jogos([BOA[4]!], resto as Partial<Partida>)]
  expect(sugerir(lista, versao())).toBeNull()
})

test('valem os cinco jogos de datas mais recentes, em qualquer ordem da lista', () => {
  const antigos = [1, 2, 3].map((i) => jogo(0, 5, { data: `2026-08-0${i}` }))
  expect(sugerir([...jogos(BOA), ...antigos], versao())).toMatchObject({ para: 58 })
  expect(sugerir([...antigos, ...jogos(BOA)], versao())).toMatchObject({ para: 58 })
})

test('várias condições devolvem só a primeira da tabela', () => {
  const goleadas: [number, number][] = [[4, 0], [4, 0], [4, 0], [4, 0], [4, 0]]
  expect(sugerir(jogos(goleadas), versao())).toMatchObject({ slider: 'normalGroundPassError' })
})

test('o valor fica entre 0 e 100, e sem margem ou sem valor não há sugestão', () => {
  const com = (usuario: number | null) => versao({ normalGroundPassError: { usuario, cpu: 60 } })
  expect(sugerir(jogos(BOA), com(99))).toMatchObject({ de: 99, para: 100 })
  expect(sugerir(jogos(BOA), com(100))).toBeNull()
  expect(sugerir(jogos(BOA), com(null))).toBeNull()
  const ruins: [number, number][] = [[0, 3], [0, 3], [0, 3], [0, 0], [0, 0]]
  expect(sugerir(jogos(ruins.map(([a]) => [a, 2])), com(1))).toMatchObject({ para: 0 })
})

test.each([
  ['12 pontos, mesmo com saldo +11', [[3, 0], [3, 0], [3, 0], [3, 0], [0, 1]]],
  ['13 pontos e saldo +7', [[2, 0], [2, 0], [2, 0], [1, 0], [1, 1]]],
  ['14 gols marcados', [[3, 2], [3, 2], [3, 3], [3, 3], [2, 2]]],
  ['14 gols sofridos', [[2, 3], [2, 3], [3, 3], [3, 3], [2, 2]]],
])('na fronteira, %s não sugere nada', (_, placares) => {
  expect(sugerir(jogos(placares as [number, number][]), versao())).toBeNull()
})

test('com 15 gols marcados e 15 sofridos, vale a regra dos marcados', () => {
  const placares: [number, number][] = [[3, 3], [3, 3], [3, 3], [3, 3], [3, 3]]
  expect(sugerir(jogos(placares), versao())).toMatchObject({ slider: 'regularShotError', lado: 'usuario' })
})

test('os dois V5 batem, valor a valor, com o anexo da especificação', () => {
  const texto = readFileSync(resolve('src/dominio/anexo-v5.md'), 'utf8')
  const anexo = texto
  const linhas = [...anexo.matchAll(/^\| ([^|]+?) \| ([\d—]+\/[\d—]+) \| ([\d—]+\/[\d—]+) \|$/gm)]
  expect(linhas.map((l) => l[1])).toEqual(SLIDERS.map((s) => s.ingles))
  for (const [coluna, id] of [[2, 'v5-classe-mundial'], [3, 'v5-lendario']] as const) {
    const doAnexo = linhas.map((l) => l[coluna]!)
    const doSite = SLIDERS.map((s) => {
      const { usuario, cpu } = conjunto(id).valores[s.chave]!
      return `${usuario ?? '—'}/${cpu ?? '—'}`
    })
    expect(doSite).toEqual(doAnexo)
  }
})
