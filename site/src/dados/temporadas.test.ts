import { beforeEach, expect, test } from 'vitest'
import { registrosComProblema } from './backup'
import { db } from './banco'
import { exemplos } from './backup.test-util'
import { novoRegistro, type Partida } from './modelos'
import { repos } from './repositorios'
import { temporadaNova } from '../dominio/temporada'
import {
  apagarJogo, atualizarSequencias, desfazerRegistro, encerrarTemporada, ErroJogoRepetido, reabrirTemporada, registrarJogo,
  salvarMeta, type PartidaDigitada,
} from './temporadas'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

let n = 0
const digitada = (dados: Partial<Partida> = {}): PartidaDigitada => ({
  ...novoRegistro('jogo', 'manual'), chaveSave: null, atuacoes: [], atuacoesCompletas: false, adversario: `Rival ${++n}`,
  mando: 'casa', competicao: 'Liga', tipo: 'liga', data: null, rodada: null, golsPro: 1, golsContra: 0, escalacao: null,
  gols: [], lesoes: [], cartoes: [], observacao: null, ...dados,
})
const dia = (d: number) => `2026-09-${String(d).padStart(2, '0')}`
const doTipo = async (tipo: string) => (await repos.acontecimentos.listar()).filter((a) => a.tipo === tipo)
const texto = (acontecimentoId: string) => ({ ...exemplos().textos, id: `texto:${acontecimentoId}`, acontecimentoId, desatualizado: false })

test('num jogo já criado, só o placar basta; ele entra na crônica mesmo sem data', async () => {
  const jogo = digitada({ golsPro: null, golsContra: null })
  await registrarJogo(jogo)
  expect(await repos.partidas.listar()).toMatchObject([{ rascunho: true, golsPro: null }])
  expect(await repos.acontecimentos.listar()).toEqual([])

  await registrarJogo({ ...jogo, golsPro: 2, golsContra: 2 })
  expect(await repos.partidas.listar()).toMatchObject([{ id: jogo.id, rascunho: false, golsPro: 2 }])
  expect(await doTipo('resultado')).toMatchObject([{ refId: jogo.id, dados: { golsPro: 2, golsContra: 2 } }])
  expect(await repos.temporadas.listar()).toMatchObject([{ inicio: '2026-07-01' }])
  expect(await registrosComProblema()).toEqual([])
})

test('desfazer um jogo novo o remove, com os acontecimentos e textos ligados', async () => {
  await registrarJogo(digitada())
  await registrarJogo(digitada())
  const antes = await repos.acontecimentos.listar()
  const desfazer = await registrarJogo(digitada(), 4)
  expect(await doTipo('sequencia')).toMatchObject([{ dados: { resultado: 'V', jogos: 3 } }])
  for (const a of await repos.acontecimentos.listar()) await repos.textos.salvar(texto(a.id))

  await desfazerRegistro(desfazer)
  expect(await repos.partidas.listar({ arquivados: true })).toHaveLength(2)
  expect(await repos.acontecimentos.listar({ arquivados: true })).toEqual(antes)
  expect((await repos.textos.listar({ arquivados: true })).map((t) => t.acontecimentoId).sort()).toEqual(antes.map((a) => a.id).sort())
  expect((await repos.temporadas.listar())[0]!.posicaoDigitada).toBeNull()
})

test('desfazer uma correção devolve o jogo e o texto de antes', async () => {
  const jogo = digitada({ data: dia(1) })
  await registrarJogo(jogo)
  const [resultado] = await doTipo('resultado')
  await repos.textos.salvar(texto(resultado!.id))
  const antes = await repos.partidas.listar()
  const desfazer = await registrarJogo({ ...jogo, golsPro: 3 })
  expect(await repos.textos.listar()).toMatchObject([{ desatualizado: true }])
  await desfazerRegistro(desfazer)
  expect(await repos.partidas.listar()).toEqual(antes)
  expect(await doTipo('resultado')).toEqual([resultado])
  expect(await repos.textos.listar()).toMatchObject([{ desatualizado: false }])
})

test('não desfaz por cima de uma mudança mais nova', async () => {
  const jogo = digitada({ data: dia(1) })
  const desfazer = await registrarJogo(jogo)
  await registrarJogo({ ...jogo, golsPro: 5 })
  await expect(desfazerRegistro(desfazer)).rejects.toThrow(/mudou depois/)
  expect(await repos.partidas.listar()).toMatchObject([{ golsPro: 5 }])
})

test('mudar a tática não muda a escalação passada', async () => {
  const tatica = { ...exemplos().taticas, titulares: { gol: 7 } }
  await repos.taticas.salvar(tatica)
  await registrarJogo(digitada({ escalacao: { formacao: '4-4-2', titulares: tatica.titulares } }))
  await repos.taticas.salvar({ ...tatica, formacao: '4-3-3', titulares: { gol: 8 } })
  expect((await repos.partidas.listar())[0]!.escalacao).toEqual({ formacao: '4-4-2', titulares: { gol: 7 } })
})

test('jogo do save: o placar e as atuações não mudam, o resto completa', async () => {
  const [doSave] = [{ ...digitada({ data: dia(5), chaveSave: 'c', entrada: 'importada' }), temporadaId: 't', sliderVersaoId: 'v', rascunho: false }]
  await repos.temporadas.salvar({ ...temporadaNova('2026-07-01'), id: 't' })
  await repos.partidas.salvar({ ...doSave, atuacoes: exemplos().partidas.atuacoes })
  await registrarJogo({
    ...doSave, atuacoes: [], golsPro: 9, observacao: 'chuva', cartoes: [{ jogadorId: 7, cor: 'amarelo', minuto: null }],
  })
  expect(await repos.partidas.obter(doSave.id)).toMatchObject({
    golsPro: 1, observacao: 'chuva', cartoes: [{ cor: 'amarelo' }], atuacoes: exemplos().partidas.atuacoes, sliderVersaoId: 'v',
  })
})

test('não cria um segundo jogo do que já veio do save', async () => {
  await repos.temporadas.salvar({ ...temporadaNova('2026-07-01'), id: 't' })
  await repos.partidas.salvar({
    ...digitada({ data: dia(5), chaveSave: 'c', adversario: 'CD Marejada' }), temporadaId: 't', sliderVersaoId: null, rascunho: false,
  })
  await expect(registrarJogo(digitada({ adversario: 'marejada' }))).rejects.toBeInstanceOf(ErroJogoRepetido)
  await expect(registrarJogo(digitada({ data: dia(5) }))).rejects.toBeInstanceOf(ErroJogoRepetido)
  expect(await repos.partidas.listar()).toHaveLength(1)
})

test('grava a versão de sliders em uso no dia do placar e não a troca depois', async () => {
  const { sliders } = exemplos()
  await repos.sliders.salvar([{ ...sliders, id: 'a', ativa: true }])
  const jogo = digitada({ data: dia(1) })
  await registrarJogo(jogo)
  await repos.sliders.salvar([{ ...sliders, id: 'a', ativa: false }, { ...sliders, id: 'b', ativa: true }])
  await registrarJogo({ ...jogo, golsPro: 4 })
  expect((await repos.partidas.listar())[0]!.sliderVersaoId).toBe('a')
})

test('a sequência acompanha os jogos: some se deixa de valer, volta com o texto, e repetir não muda nada', async () => {
  const jogos = [1, 2, 3].map((d) => digitada({ data: dia(d) }))
  for (const j of jogos) await registrarJogo(j)
  const [sequencia] = await doTipo('sequencia')
  expect(sequencia).toMatchObject({ refId: jogos[2]!.id, data: dia(3) })
  await repos.textos.salvar(texto(sequencia!.id))
  const estado = await repos.acontecimentos.listar({ arquivados: true })
  await atualizarSequencias()
  expect(await repos.acontecimentos.listar({ arquivados: true })).toEqual(estado)

  await registrarJogo({ ...jogos[1]!, golsPro: 0 })
  expect(await doTipo('sequencia')).toEqual([])
  expect(await repos.textos.listar()).toEqual([])
  await registrarJogo(jogos[1]!)
  expect(await doTipo('sequencia')).toEqual([sequencia])
  expect(await repos.textos.listar()).toMatchObject([{ acontecimentoId: sequencia!.id, desatualizado: false }])
})

test('apagar o jogo leva junto o que ele contou', async () => {
  const jogo = digitada()
  await registrarJogo(jogo)
  await apagarJogo(jogo.id)
  expect(await repos.partidas.listar({ arquivados: true })).toEqual([])
  expect((await repos.acontecimentos.listar())).toEqual([])
})

test('encerrar grava o resumo dos oficiais e decide as metas; reabrir é explícito e libera os jogos', async () => {
  await registrarJogo(digitada({ data: dia(1), golsPro: 3 }))
  await registrarJogo(digitada({ data: dia(2), golsPro: 0, golsContra: 0, tipo: 'amistoso' }), 6)
  const { id } = (await repos.temporadas.listar())[0]!
  await encerrarTemporada(id, { [`meta-inicial:${id}`]: 'cumprida' })
  expect((await repos.temporadas.listar())[0]).toMatchObject({
    encerrada: true, fim: dia(2), resumo: { jogos: 1, vitorias: 1, golsPro: 3, golsContra: 0, posicao: 6 },
  })
  expect(await doTipo('meta')).toMatchObject([{ dados: { situacao: 'cumprida' } }])
  expect(await doTipo('fimDeTemporada')).toMatchObject([{ refId: id, dados: { temporada: '2026/27', jogos: 1, posicao: 6 } }])
  await expect(registrarJogo(digitada({ data: dia(3) }))).rejects.toThrow(/Reabra a temporada/)
  // Sem data, o jogo já é da temporada seguinte.
  await registrarJogo(digitada())
  expect((await repos.temporadas.listar()).map((t) => t.inicio).sort()).toEqual(['2026-07-01', '2027-07-01'])
  expect(await registrosComProblema()).toEqual([])

  await reabrirTemporada(id)
  expect(await repos.temporadas.obter(id)).toMatchObject({ encerrada: false, fim: null, resumo: null })
  expect(await doTipo('fimDeTemporada')).toEqual([])
  await registrarJogo(digitada({ data: dia(3) }))
})

test('meta reaberta sai da crônica', async () => {
  const temporada = temporadaNova('2026-07-01')
  const meta = { ...novoRegistro('jogo', 'manual'), temporadaId: temporada.id, descricao: 'Subir', situacao: 'cumprida' as const }
  await salvarMeta(temporada, meta)
  expect(await doTipo('meta')).toMatchObject([{ dados: { descricao: 'Subir', situacao: 'cumprida' } }])
  await salvarMeta(temporada, { ...meta, situacao: 'aberta' })
  expect(await doTipo('meta')).toEqual([])
})
