// @vitest-environment node
// Só roda no computador de quem tem o arquivo de verdade:
//   TENERIFE_ARQUIVO=/caminho/tenerife-2026-07-01.json.gz npm test
// Quem conferir e as notas esperadas ficam ao lado dele, em encaixes-conferidos.json, fora do repositório:
//   { "dataCarreira": "AAAA-MM-DD", "encaixes": [{ "id": 0, "funcao": "volante", "nota": "0.0" }] }
// Os atributos mudam com a carreira: com o save de outra data, a conferência é pulada.
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { expect, test } from 'vitest'
import type { Funcao } from '../dados/modelos'
import { lerArquivo } from '../importadores/lerArquivo'
import { encaixe } from './encaixe'

const caminho = process.env.TENERIFE_ARQUIVO
const conferidos = caminho && join(dirname(caminho), 'encaixes-conferidos.json')

test.skipIf(!conferidos || !existsSync(conferidos))('o encaixe confere num arquivo de verdade', async (contexto) => {
  const { dados, jogadores } = await lerArquivo(new Blob([new Uint8Array(await readFile(caminho!))]))
  const { dataCarreira, encaixes: esperados } = JSON.parse(await readFile(conferidos!, 'utf8')) as {
    dataCarreira: string
    encaixes: { id: number; funcao: Funcao; nota: string }[]
  }
  contexto.skip(dados.dataCarreira !== dataCarreira, `o gabarito é do save de ${dataCarreira}`)
  expect(esperados.length).toBeGreaterThan(0)
  for (const { id, funcao, nota } of esperados) {
    expect(encaixe(jogadores.find((j) => j.id === id)!, funcao).nota?.toFixed(1)).toBe(nota)
  }
})
