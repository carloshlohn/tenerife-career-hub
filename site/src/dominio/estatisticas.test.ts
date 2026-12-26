import { expect, test } from 'vitest'
import { novoRegistro, type Foto, type Importacao, type Partida } from '../dados/modelos'
import { atributos, jogador } from './fabrica.test-util'
import { maioresMudancas, resumoTemporada, serieEvolucao, totaisParciais } from './estatisticas'

const ELE = { jogadorId: 7, jogadorChave: '7:2000-01-01' }
type Atuacao = Partida['atuacoes'][number]
const atuacao = (dados: Partial<Atuacao> = {}): Atuacao => ({
  ...ELE, minutos: 90, gols: 0, assistencias: 0, semSofrerGol: false, nota: 7, notaExata: true, posicao: null, ...dados,
})
const jogo = (dados: Partial<Partida> = {}): Partida => ({
  ...novoRegistro('jogo', 'importada'), chaveSave: crypto.randomUUID(), atuacoes: [], atuacoesCompletas: true, temporadaId: 't1',
  adversario: 'UD Ventisca', mando: 'casa', competicao: 'Liga', tipo: 'liga', data: '2026-09-01', rodada: null, golsPro: 1,
  golsContra: 0, escalacao: null, gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, rascunho: false, ...dados,
})
const foto = (data: string, overall: number, dados: Partial<Foto> = {}, finalizacao: number | null = 60): Foto => ({
  ...novoRegistro('jogo', 'importada'), ...ELE, data, temporadaId: 't1',
  jogador: jogador(7, { overall, atributos: atributos(50, { finishing: finalizacao }) }) as Foto['jogador'], ...dados,
})
const importacao = (dados: Partial<Importacao>): Importacao => ({
  ...novoRegistro('jogo', 'importada'), dataCarreira: '2026-10-01', geradoEm: '', sha256: '', temporadaId: 't1',
  descartados: 0, incompletos: [], jogosNaoLidos: [], estatisticasLidas: true, cedidos: [], avisos: [], ...dados,
})
const resumo = (...partidas: Partida[]) => resumoTemporada(ELE, partidas, 't1')

test('90 e 30 minutos com notas 8 e 6 dão 120 minutos e média 7', () => {
  const { total } = resumo(
    jogo({ atuacoes: [atuacao({ nota: 8 })] }), jogo({ atuacoes: [atuacao({ minutos: 30, nota: 6, notaExata: false })] }),
  )
  expect(total).toMatchObject({ jogos: 2, minutos: 120, nota: 7, notaArredondada: true })
})

test('nota ausente não entra na média, e minutos ausentes não viram zero', () => {
  expect(resumo(jogo({ atuacoes: [atuacao({ nota: 8 })] }), jogo({ atuacoes: [atuacao({ nota: null })] })).total.nota).toBe(8)
  const sem = resumo(jogo({ atuacoes: [atuacao({ minutos: null, nota: null })] })).total
  expect(sem).toMatchObject({ jogos: 1, minutos: null, nota: null, faltamMinutos: true })
})

test('separa competições e amistosos, e conta uma vez a partida repetida', () => {
  const liga = jogo({ chaveSave: 'a', atuacoes: [atuacao({ gols: 2 })] })
  const r = resumo(
    liga, { ...liga, id: 'outro' }, jogo({ competicao: 'Copa', tipo: 'copa', atuacoes: [atuacao({ gols: 1 })] }),
    jogo({ competicao: 'Torneio', tipo: 'amistoso', atuacoes: [atuacao({ gols: 5 })] }),
    jogo({ temporadaId: 't0', atuacoes: [atuacao({ gols: 9 })] }), jogo({ rascunho: true, atuacoes: [atuacao({ gols: 9 })] }),
  )
  expect(r.competicoes.map((c) => [c.competicao, c.numeros.gols])).toEqual([['Liga', 2], ['Copa', 1]])
  expect(r.total.gols).toBe(3)
  expect(r.amistosos?.gols).toBe(5)
})

test('gol digitado só vale em jogo sem atuações do save e nunca se soma; cartão e lesão valem sempre', () => {
  const gols = [{ jogadorId: 7, assistenciaId: null, minuto: null }, { jogadorId: 8, assistenciaId: 7, minuto: 3 }]
  const cartoes: Partida['cartoes'] = [{ jogadorId: 7, cor: 'amarelo', minuto: null }]
  const r = resumo(
    jogo({ gols, cartoes, atuacoes: [atuacao({ gols: 1 })] }),
    jogo({ chaveSave: null, gols, cartoes, lesoes: [{ jogadorId: 7, descricao: null }] }),
  )
  expect(r.total.gols).toBe(1)
  expect(r.digitados.total).toEqual({ gols: 1, assistencias: 1, amarelos: 2, vermelhos: 0, lesoes: 1 })
})

test('números digitados ficam separados por competição, e os amistosos fora do total', () => {
  const gols = [{ jogadorId: 7, assistenciaId: null, minuto: null }]
  const { digitados } = resumo(
    jogo({ chaveSave: null, gols }), jogo({ chaveSave: null, gols, competicao: 'Copa', tipo: 'copa' }),
    jogo({ chaveSave: null, competicao: 'Vazia', tipo: 'copa' }), jogo({ chaveSave: null, gols: [...gols, ...gols], tipo: 'amistoso' }),
  )
  expect(digitados.competicoes.map((c) => [c.competicao, c.numeros.gols])).toEqual([['Liga', 1], ['Copa', 1]])
  expect([digitados.total.gols, digitados.amistosos?.gols]).toEqual([2, 2])
  expect(resumo(jogo()).digitados).toMatchObject({ competicoes: [], amistosos: null })
})

test('o mesmo ID com outra chave é outro jogador', () => {
  const outra = '7:1990-05-05'
  const r = resumo(
    jogo({ atuacoes: [atuacao({ jogadorChave: outra, gols: 3 })] }),
    jogo({ chaveSave: null, gols: [{ jogadorId: 7, jogadorChave: outra, assistenciaId: null, minuto: null }] }),
  )
  expect([r.total.jogos, r.digitados.total.gols]).toEqual([0, 0])
})

test('série em ordem de data, uma por dia, com null onde falta', () => {
  const fotos = [
    foto('2026-09-01', 62, {}, null), foto('2026-07-01', 59, { criadoEm: '2026-01-01' }), foto('2026-07-01', 60, { criadoEm: '2026-01-02' }),
    foto('2026-10-01', 63),
  ]
  expect(serieEvolucao(fotos, 'overall').map((p) => p.valor)).toEqual([60, 62, 63])
  expect(serieEvolucao(fotos, 'finishing').map((p) => p.valor)).toEqual([60, null, 60])
})

test('mudanças vão da maior alta à maior queda, só na temporada e com duas fotos', () => {
  const de = (id: number) => ({ jogadorId: id, jogadorChave: `${id}:x` })
  const r = maioresMudancas([
    foto('2026-07-01', 70, de(1)), foto('2026-10-01', 68, de(1)), foto('2026-07-01', 60, de(2)), foto('2026-10-01', 64, de(2)),
    foto('2026-10-01', 80, de(3)), foto('2026-01-01', 10, { ...de(1), temporadaId: 't0' }),
  ], 't1')
  expect(r.map((m) => [m.jogadorId, m.diferenca])).toEqual([[2, 4], [1, -2]])
})

type NaoLido = { data: string; tipo: Partida['tipo'] | null }
const parciais = (partidas: Partida[], importacoes: (Omit<Importacao, 'jogosNaoLidos'> & { jogosNaoLidos?: NaoLido[] })[], jogosNaTabela: number | null = null) =>
  totaisParciais(ELE, { partidas, importacoes, temporadaId: 't1', jogosNaTabela })
const NENHUM = { oficiais: false, amistosos: false }
const completo = jogo({ atuacoes: [atuacao()] })

test('marcado pelo leitor: parcial enquanto puder faltar em algum jogo guardado', () => {
  const marcado = [{ ...importacao({ incompletos: [7] }), jogosNaoLidos: [] }]
  expect(parciais([completo, jogo({ atuacoesCompletas: false })], marcado)).toEqual({ oficiais: true, amistosos: false })
  expect(parciais([completo, jogo({ atuacoesCompletas: false, tipo: 'amistoso' })], marcado)).toEqual({ oficiais: false, amistosos: true })
  // As atuações que faltavam já estão guardadas.
  expect(parciais([completo], marcado)).toEqual(NENHUM)
  expect(parciais([], marcado).oficiais).toBe(true)
  expect(parciais([jogo({ atuacoesCompletas: false })], [{ ...importacao({}), jogosNaoLidos: [] }])).toEqual(NENHUM)
})

test('importação sem a lista de jogos não lidos: quem foi marcado continua parcial, seja qual for o aviso', () => {
  expect(parciais([completo], [{ ...importacao({ incompletos: [7], avisos: ['Sem data.'] }), jogosNaoLidos: undefined }]).oficiais).toBe(true)
})

test('jogo não lido deixa todos parciais, no grupo dele, até ser guardado', () => {
  const com = (tipo: NaoLido['tipo'], data = '2026-09-20') => [{ ...importacao({}), jogosNaoLidos: [{ data, tipo }] }]
  expect(parciais([completo], com('copa'))).toEqual({ oficiais: true, amistosos: false })
  expect(parciais([completo], com('amistoso'))).toEqual({ oficiais: false, amistosos: true })
  expect(parciais([completo], com(null))).toEqual({ oficiais: true, amistosos: true })
  expect(parciais([completo], com('liga', '2026-09-01'))).toEqual(NENHUM)
})

test('tabela com mais jogos que os guardados e temporada sem o save do fim', () => {
  expect(parciais([completo], [], 2)).toEqual({ oficiais: true, amistosos: false })
  expect(parciais([completo], [], 1)).toEqual(NENHUM)
  const fontes = { partidas: [completo], importacoes: [], temporadaId: 't1', jogosNaTabela: null, fimNaoImportado: true }
  expect(totaisParciais(ELE, fontes)).toEqual({ oficiais: true, amistosos: true })
})

test('save sem estatísticas deixa a temporada parcial até chegar um com elas', () => {
  const sem = importacao({ estatisticasLidas: false, criadoEm: '2026-10-01T00:00:00.000Z' })
  const com = importacao({ criadoEm: '2026-11-01T00:00:00.000Z' })
  expect(parciais([completo], [{ ...sem, jogosNaoLidos: [] }])).toEqual({ oficiais: true, amistosos: true })
  expect(parciais([completo], [{ ...sem, jogosNaoLidos: [] }, { ...com, jogosNaoLidos: [] }])).toEqual(NENHUM)
})
