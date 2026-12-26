// As verbas do save ficam na importação: o Mercado usa a salarial como limite.
import { beforeEach, expect, test } from 'vitest'
import { registrosComProblema } from '../dados/backup'
import { db } from '../dados/banco'
import { repos } from '../dados/repositorios'
import { partida } from '../dados/backup.test-util'
import { aplicar, prepararPrevia } from './aplicar'
import { salvarNaData } from './carreira.test-util'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test.each([
  { verba: 1_000_000, verbaInicial: 2_000_000, verbaSalarial: 19_000 },
  { verba: null, verbaInicial: null, verbaSalarial: null },
])('a importação guarda as três verbas, e o backup as aceita: %o', async (verbas) => {
  const previa = await prepararPrevia(await salvarNaData('2026-10-15', (r) => void Object.assign(r, verbas)))
  await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })
  expect((await repos.importacoes.listar())[0]).toMatchObject(verbas)
  expect(await registrosComProblema()).toEqual([])
})

/** Todo o banco, com os arquivados. */
async function fotografia() {
  const tudo: Record<string, unknown[]> = {}
  for (const [nome, repo] of Object.entries(repos)) {
    const lista: { id: string }[] = await repo.listar({ arquivados: true })
    tudo[nome] = lista.sort((a, b) => a.id.localeCompare(b.id))
  }
  return tudo
}

test('reimportar o mesmo save completa o que a versão anterior não guardava, sem duplicar nem apagar o digitado', async () => {
  const verbas = { verba: 1_000_000, verbaInicial: 2_000_000, verbaSalarial: 19_000 }
  const importar = async () => {
    const previa = await prepararPrevia(await salvarNaData('2026-10-15', (r) => void Object.assign(r, verbas)))
    await aplicar(previa, { transferenciasAceitas: previa.propostas.map((p) => p.id), arquivarPosteriores: false })
    return previa
  }
  await importar()
  // Como a versão publicada gravava: sem nenhum dos três campos.
  const { verba: _, verbaInicial: __, verbaSalarial: ___, ...antiga } = (await repos.importacoes.listar())[0]!
  await repos.importacoes.salvar(antiga)
  const jogador = (await repos.jogadores.listar())[0]!
  await repos.jogadores.salvar({ ...jogador, nomeCorrigido: 'Nome Certo' })
  await repos.partidas.salvar({ ...partida('digitada', '2026-09-01T00:00:00.000Z'), chaveSave: null, atuacoes: [] })
  const antes = await fotografia()

  expect(await importar()).toMatchObject({ repetida: true, completaVerbas: true })

  const depois = await fotografia()
  expect(depois.importacoes).toEqual([{ ...antiga, ...verbas }])
  expect(await importar()).toMatchObject({ repetida: true, completaVerbas: false })
  expect({ ...depois, importacoes: [] }).toEqual({ ...antes, importacoes: [] })
  expect(await registrosComProblema()).toEqual([])
})
