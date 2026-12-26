// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { lerArquivo } from '../importadores/lerArquivo'
import { novoRegistro } from './modelos'
import { repos } from './repositorios'

// Só roda no computador de quem tem um arquivo de verdade:
//   TENERIFE_ARQUIVO=/caminho/tenerife-AAAA-MM-DD.json.gz npm test
const caminho = process.env.TENERIFE_ARQUIVO

test.skipIf(!caminho)('grava e lê a base de busca de verdade num registro só', async () => {
  const { jogadores, dados } = await lerArquivo(new Blob([new Uint8Array(await readFile(caminho!))]))

  let inicio = performance.now()
  await repos.base.salvar({
    ...novoRegistro('jogo', 'importada', 'save'),
    id: 'base',
    dataCarreira: dados.dataCarreira,
    jogadores,
  })
  const gravar = (performance.now() - inicio) / 1000
  inicio = performance.now()
  const lida = await repos.base.obter('base')
  const ler = (performance.now() - inicio) / 1000
  process.stdout.write(`base: ${jogadores.length} jogadores, gravar ${gravar.toFixed(2)} s, ler ${ler.toFixed(2)} s\n`)

  expect(lida?.jogadores).toEqual(jogadores)
  expect(gravar).toBeLessThan(5)
  expect(ler).toBeLessThan(3)
})
