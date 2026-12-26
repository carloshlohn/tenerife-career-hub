// @vitest-environment node
// Só roda no computador de quem tem o arquivo de verdade:
//   TENERIFE_ARQUIVO=/caminho/tenerife-2026-07-01.json.gz npm test
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { lerArquivo } from '../importadores/lerArquivo'
import { encaixe } from './encaixe'

const caminho = process.env.TENERIFE_ARQUIVO

test.skipIf(!caminho)('encaixe de volante confere num arquivo de verdade', async () => {
  const { jogadores } = await lerArquivo(new Blob([new Uint8Array(await readFile(caminho!))]))
  const comoVolante = (id: number) => encaixe(jogadores.find((j) => j.id === id)!, 'volante').nota?.toFixed(1)

  expect(comoVolante(250992)).toBe('67.2')
  expect(comoVolante(252290)).toBe('72.9')
})
