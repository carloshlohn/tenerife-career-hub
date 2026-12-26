import { expect, test } from 'vitest'
import { gerarArquivoFicticio } from '../../scripts/gerar-ficticio.mjs'
import { lerArquivo } from './lerArquivo'

// As telas entregam um File do navegador; este teste usa o do jsdom.
test('lê o File escolhido numa página', async () => {
  const arquivo = new File([new Uint8Array(gerarArquivoFicticio())], 'tenerife-2026-07-01.json.gz')
  const { jogadores } = await lerArquivo(arquivo)
  expect(jogadores.length).toBeGreaterThan(400)
})
