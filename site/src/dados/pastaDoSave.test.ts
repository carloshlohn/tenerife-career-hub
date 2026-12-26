import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { gerarArquivoFicticio } from '../../scripts/gerar-ficticio.mjs'
import { exportar } from './backup'
import { db } from './banco'
import { aplicar, prepararPrevia } from '../importadores/aplicar'
import { lerArquivo } from '../importadores/lerArquivo'
import { escolherPastaDoSave, lePasta, procurarSave, type PastaDoSave } from './pastaDoSave'

beforeEach(async () => {
  await db.delete()
  await db.open()
})
afterEach(() => vi.unstubAllGlobals())

const save = (dataCarreira: string, nome = `tenerife-${dataCarreira}.json.gz`, lastModified = 1, semente = 1) =>
  new File([new Uint8Array(gerarArquivoFicticio({ dataCarreira, semente }))], nome, { lastModified })

function pasta(arquivos: File[], permissao: 'granted' | 'prompt' | 'denied' = 'granted') {
  return {
    name: 'Saves', permissao,
    queryPermission: vi.fn(async function (this: { permissao: string }) { return this.permissao as 'granted' }),
    requestPermission: vi.fn(async function (this: { permissao: string }) { this.permissao = 'granted'; return 'granted' as const }),
    async *values() { for (const a of arquivos) yield { kind: 'file' as const, name: a.name, getFile: async () => a } },
  } satisfies PastaDoSave & Record<string, unknown>
}
/** O navegador guarda a pasta no banco; aqui, as funções dela não podem ser copiadas. */
const usar = async (p: PastaDoSave) => {
  vi.stubGlobal('showDirectoryPicker', async () => p)
  await escolherPastaDoSave()
}
const importar = async (arquivo: File) =>
  aplicar(await prepararPrevia(await lerArquivo(arquivo)), { transferenciasAceitas: [], arquivarPosteriores: false })

test('sem a função no navegador, não há o que oferecer', () => {
  expect(lePasta()).toBe(false)
  vi.stubGlobal('showDirectoryPicker', () => {})
  expect(lePasta()).toBe(true)
})

describe('procurar', () => {
  test('acha o de data mais nova e ignora outros arquivos', async () => {
    const p = pasta([save('2026-08-17'), save('2026-07-01'), new File(['x'], 'tenerife-backup-2030-01-01.json'), new File(['x'], 'foto.png')])
    expect(await procurarSave(p)).toMatchObject({ situacao: 'novo', data: '2026-08-17' })
  })

  test('o já importado não é avisado; o mesmo save lido de novo, sim', async () => {
    await importar(save('2026-08-17'))
    expect(await procurarSave(pasta([save('2026-08-17'), save('2026-07-01')]))).toEqual({ situacao: 'nada' })
    expect(await procurarSave(pasta([save('2026-08-17'), save('2026-08-17', 'tenerife-2026-08-17 (1).json.gz', 9, 2)])))
      .toMatchObject({ situacao: 'novo', data: '2026-08-17' })
  })

  test('sem permissão, avisa e só pede quando vem de um clique', async () => {
    const p = pasta([save('2026-08-17')], 'prompt')
    expect(await procurarSave(p)).toEqual({ situacao: 'permissao' })
    expect(p.requestPermission).not.toHaveBeenCalled()
    expect(await procurarSave(p, true)).toMatchObject({ situacao: 'novo' })
  })

  test('pasta apagada ou arquivo estragado não derruba nada', async () => {
    expect(await procurarSave(pasta([new File(['x'], 'tenerife-2026-08-17.json.gz')]))).toEqual({ situacao: 'nada' })
    const sumiu = { ...pasta([]), values: () => { throw new DOMException('x', 'NotFoundError') } }
    expect(await procurarSave(sumiu)).toEqual({ situacao: 'falhou' })
  })
})

test('a escolha fica só neste navegador, fora do backup', async () => {
  await usar({ name: 'Saves' } as PastaDoSave)
  const { obterPastaDoSave } = await import('./pastaDoSave')
  expect((await obterPastaDoSave())?.name).toBe('Saves')
  expect(await (await exportar()).text()).not.toContain('Saves')
})
