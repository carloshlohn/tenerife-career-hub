// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { lerArquivo } from './lerArquivo'

// Só roda no computador de quem tem um arquivo de verdade:
//   TENERIFE_ARQUIVO=/caminho/tenerife-AAAA-MM-DD.json.gz npm test
const caminho = process.env.TENERIFE_ARQUIVO

test.skipIf(!caminho)('lê um arquivo de verdade dentro do tempo', async () => {
  const entrada = new Blob([new Uint8Array(await readFile(caminho!))])
  const inicio = performance.now()
  const { jogadores, dados, descartados } = await lerArquivo(entrada)
  const segundos = (performance.now() - inicio) / 1000
  process.stdout.write(`lerArquivo: ${jogadores.length} jogadores (${descartados} descartados) em ${segundos.toFixed(2)} s\n`)

  expect(jogadores.length + descartados).toBe(dados.linhas.length)
  expect(segundos).toBeLessThan(10)
})
