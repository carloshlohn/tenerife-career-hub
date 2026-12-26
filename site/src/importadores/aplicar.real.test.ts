import { readFile } from 'node:fs/promises'
import { beforeEach, expect, test } from 'vitest'
import { gerarCarreiraFicticia } from '../../scripts/gerar-ficticio.mjs'
import { registrosComProblema } from '../dados/backup'
import { db } from '../dados/banco'
import { repos } from '../dados/repositorios'
import { aplicar, prepararPrevia } from './aplicar'
import { lerCarreira } from './carreira.test-util'
import { lerArquivo } from './lerArquivo'
import type { ArquivoLido } from './comparar'

// Só rodam no computador de quem tem os arquivos:
//   TENERIFE_ARQUIVO=/caminho/tenerife-AAAA-MM-DD.json.gz  (um arquivo do leitor)
//   TENERIFE_ESTATISTICAS=/caminho/estatisticas.json       (só partidas, classificacao, incompletos e avisos)
const { TENERIFE_ARQUIVO: caminho, TENERIFE_ESTATISTICAS: estatisticas } = process.env

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const importar = async (arquivo: ArquivoLido) => {
  const previa = await prepararPrevia(arquivo)
  await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })
  return previa
}

test.skipIf(!caminho)('importa um arquivo de verdade, e repetir não muda nada', async () => {
  const arquivo = await lerArquivo(new Blob([new Uint8Array(await readFile(caminho!))]))
  await importar(arquivo)
  const elenco = (await repos.jogadores.listar()).filter((j) => j.noElenco)
  expect(elenco).toHaveLength(arquivo.dados.elencoIds.length)
  const titulares = Object.values((await repos.taticas.listar())[0]!.titulares)
  expect(new Set(titulares.filter((id) => id !== null)).size).toBe(11)
  expect(await registrosComProblema()).toEqual([])

  const jogadores = await repos.jogadores.listar()
  const outra = await importar(arquivo)
  expect(outra).toMatchObject({ repetida: true, mudancas: [], chegadas: [], saidas: [], propostas: [] })
  expect(await repos.jogadores.listar()).toEqual(jogadores)
  expect(await repos.importacoes.listar()).toHaveLength(1)
}, 60_000)

test.skipIf(!estatisticas)('importa estatísticas de verdade numa carreira inventada', async () => {
  const reais = JSON.parse(await readFile(estatisticas!, 'utf8'))
  const arquivo = await lerCarreira(
    gerarCarreiraFicticia({ dataCarreira: '2026-10-15', partidas: 0, ajustar: (r) => void Object.assign(r, reais) }),
  )
  await importar(arquivo)
  const partidas = await repos.partidas.listar()
  expect(partidas).toHaveLength(reais.partidas.length)
  expect(partidas.reduce((n, p) => n + p.atuacoes.length, 0)).toBe(
    reais.partidas.reduce((n: number, p: { atuacoes: unknown[] }) => n + p.atuacoes.length, 0),
  )
  expect((await repos.acontecimentos.listar()).filter((a) => a.tipo === 'resultado')).toHaveLength(partidas.length)
  expect(await registrosComProblema()).toEqual([])
  await importar(arquivo)
  expect(await repos.partidas.listar()).toEqual(partidas)
})
