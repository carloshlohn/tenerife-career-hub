// O sw.js fora do navegador, para o que um teste de ponta a ponta não consegue provocar na hora certa.
import { readFileSync } from 'node:fs'
import { expect, test, vi } from 'vitest'

const ESCOPO = 'https://exemplo.test/tenerife-career-hub/'
const codigo = readFileSync('sw.js', 'utf8').replace("const VERSAO = ''", "const VERSAO = 'v2'")

type Evento = { waitUntil?: (p: Promise<unknown>) => void; respondWith?: (p: Promise<unknown>) => void; request?: unknown }

function carregar(caches: object, registro: object = {}, rede = vi.fn()) {
  const ouvintes = new Map<string, (e: Evento) => void>()
  const self = {
    registration: { scope: ESCOPO, ...registro },
    clients: { claim: vi.fn() },
    addEventListener: (tipo: string, ouvinte: (e: Evento) => void) => ouvintes.set(tipo, ouvinte),
  }
  new Function('self', 'caches', 'fetch', codigo)(self, caches, rede)
  return async (tipo: string, request?: unknown) => {
    let feito: Promise<unknown> | undefined
    const guardar = (p: Promise<unknown>) => void (feito = p)
    ouvintes.get(tipo)!({ waitUntil: guardar, respondWith: guardar, request })
    return feito
  }
}

const comCaixas = () => {
  const apagar = vi.fn()
  const keys = async () => ['tenerife-career-hub:v1', 'tenerife-career-hub:v2', 'tenerife-career-hub:v3', 'outro-site']
  return { apagar, caches: { keys, delete: apagar } }
}

test('ao entrar, apaga só as caixas antigas deste site', async () => {
  const { apagar, caches } = comCaixas()
  await carregar(caches)('activate')
  expect(apagar.mock.calls.flat()).toEqual(['tenerife-career-hub:v1', 'tenerife-career-hub:v3'])
})

test.each(['installing', 'waiting'])('com outra versão em "%s", não apaga caixa nenhuma', async (estado) => {
  const { apagar, caches } = comCaixas()
  await carregar(caches, { [estado]: {} })('activate')
  expect(apagar).not.toHaveBeenCalled()
})

test.each(['navigate', 'no-cors'])('se o armazenamento falha, o pedido "%s" vai à rede', async (mode) => {
  const rede = vi.fn(async () => 'da rede')
  const falha = async () => {
    throw new Error('armazenamento indisponível')
  }
  const pedir = carregar({ open: falha }, {}, rede)
  expect(await pedir('fetch', { method: 'GET', mode, url: `${ESCOPO}x` })).toBe('da rede')
})
