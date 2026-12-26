// Campos que a importação guarda (camisas, jogos não lidos, estatísticas não lidas) e a volta de empréstimo.
import { beforeEach, expect, test } from 'vitest'
import { db } from '../dados/banco'
import { repos } from '../dados/repositorios'
import { aplicar, prepararPrevia } from './aplicar'
import { doElenco, salvarNaData, tirar, type Ajuste } from './carreira.test-util'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

async function importar(data: string, ajustar?: Ajuste) {
  const previa = await prepararPrevia(await salvarNaData(data, ajustar))
  await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })
  return previa.arquivo.dados
}

const guardado = async (id: number) => (await repos.jogadores.listar()).find((j) => j.jogadorId === id)

test('grava o número da camisa do elenco, o atualiza e deixa null quem não tem', async () => {
  const primeiro = await importar('2026-10-15', (r) => {
    r.numeros = r.numeros.filter((n) => n.id !== doElenco(r, 1).id)
  })
  const [dono, sem] = primeiro.elencoIds as [number, number]
  expect((await guardado(dono))!.numero).toBe(primeiro.numeros.find((n) => n.id === dono)!.numero)
  expect((await guardado(sem))!.numero).toBeNull()

  await importar('2026-11-15', (r) => {
    r.numeros = [{ id: dono, numero: 99 }]
  })
  expect((await guardado(dono))!.numero).toBe(99)
})

test('os números de camisa entram mesmo quando o save veio sem estatísticas', async () => {
  const dados = await importar('2026-10-15', (r) => {
    Object.assign(r, { estatisticasLidas: false, partidas: [], classificacao: [] })
  })
  const [primeiro] = dados.elencoIds as [number]
  expect((await guardado(primeiro))!.numero).toBe(dados.numeros.find((n) => n.id === primeiro)!.numero)
})

test('a importação guarda os jogos não lidos e se as estatísticas foram lidas', async () => {
  const jogosNaoLidos = [{ data: '2026-09-01', tipo: 'liga' as const }]
  await importar('2026-10-15', (r) => {
    r.jogosNaoLidos = jogosNaoLidos
  })
  expect((await repos.importacoes.listar())[0]).toMatchObject({ jogosNaoLidos, estatisticasLidas: true })
})

test('save sem estatísticas não apaga o que estava guardado', async () => {
  const primeiro = await importar('2026-10-15')
  const antes = {
    partidas: await repos.partidas.listar(),
    classificacoes: await repos.classificacoes.listar(),
    numero: (await guardado(primeiro.elencoIds[0]!))!.numero,
  }
  await importar('2026-11-15', (r) => {
    Object.assign(r, { estatisticasLidas: false, partidas: [], classificacao: [], numeros: [], verba: null })
  })
  expect(await repos.partidas.listar()).toEqual(antes.partidas)
  expect(await repos.classificacoes.listar()).toEqual(antes.classificacoes)
  expect((await guardado(primeiro.elencoIds[0]!))!.numero).toBe(antes.numero)
  expect((await repos.importacoes.listar()).map((i) => i.estatisticasLidas).sort()).toEqual([false, true])
})

test('ao voltar o save, quem estava emprestado e já voltou não é proposto como compra', async () => {
  let id = 0
  // Já estava cedido na primeira importação: nenhuma transferência registrada conta isso.
  await importar('2026-08-01', (r) => {
    const j = doElenco(r, 3)
    id = j.id
    tirar(r, j, { donoId: 260 })
  })
  await importar('2027-02-01')

  const previa = await prepararPrevia(await salvarNaData('2026-09-01'))
  expect(previa.saveAntigo).toBe(true)
  expect(previa.propostasDaVolta.filter((p) => p.jogadorId === id)).toEqual([])
})

test('sem estatísticas, a camisa que o save deu a outro não fica repetida', async () => {
  const primeiro = await importar('2026-10-15')
  const [antigo, novo] = primeiro.elencoIds as [number, number]
  const numero = (await guardado(antigo))!.numero!
  await importar('2026-11-15', (r) => {
    Object.assign(r, { estatisticasLidas: false, partidas: [], classificacao: [], numeros: [{ id: novo, numero }] })
  })
  expect((await guardado(novo))!.numero).toBe(numero)
  expect((await guardado(antigo))!.numero).toBeNull()
  const usados = (await repos.jogadores.listar()).filter((j) => j.noElenco).flatMap((j) => j.numero ?? [])
  expect(new Set(usados).size).toBe(usados.length)
})
