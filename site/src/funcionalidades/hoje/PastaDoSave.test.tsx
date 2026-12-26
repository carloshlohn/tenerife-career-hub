import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { gerarArquivoFicticio } from '../../../scripts/gerar-ficticio.mjs'
import { db } from '../../dados/banco'
import * as dados from '../../dados/pastaDoSave'
import { Hoje } from './Hoje'

type Permissao = 'granted' | 'denied' | 'prompt'
let permissao: Permissao
let aoPedir: Permissao
let sumiu: boolean
let arquivos: File[]
// O banco dos testes não copia funções: a pasta guardada é trocada por esta.
const pasta: dados.PastaDoSave = {
  name: 'Saves',
  queryPermission: async () => permissao,
  requestPermission: async () => (permissao = aoPedir),
  async *values() {
    if (sumiu) throw new DOMException('x', 'NotFoundError')
    for (const a of arquivos) yield { kind: 'file', name: a.name, getFile: async () => a }
  },
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  ;[permissao, aoPedir, sumiu, arquivos] = ['granted', 'granted', false, []]
  vi.stubGlobal('showDirectoryPicker', async () => ({ name: 'Outra' }))
  vi.spyOn(dados, 'obterPastaDoSave').mockResolvedValue(pasta)
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('I5: a pasta que sumiu é dita, com a troca à mão, e Importar para de prometer a procura', async () => {
  sumiu = true
  const trocar = vi.spyOn(dados, 'escolherPastaDoSave').mockResolvedValue(null)
  render(<Hoje />)
  expect(await screen.findByText(/A pasta “Saves” não foi encontrada/)).toBeInTheDocument()
  expect(screen.queryByText(/O site procura save novo na pasta/)).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Escolher outra pasta' }))
  expect(trocar).toHaveBeenCalledOnce()
})

test('M2: permissão negada no clique é explicada', async () => {
  ;[permissao, aoPedir] = ['prompt', 'denied']
  render(<Hoje />)
  await userEvent.click(await screen.findByRole('button', { name: 'Procurar save novo' }))
  expect(await screen.findByText(/O navegador não deu permissão/)).toBeInTheDocument()
})

test('M2: procurar por clique e não achar também tem resposta; ao abrir, silêncio', async () => {
  permissao = 'prompt'
  const { unmount } = render(<Hoje />)
  await userEvent.click(await screen.findByRole('button', { name: 'Procurar save novo' }))
  expect(await screen.findByText('Nenhum save novo na pasta.')).toBeInTheDocument()
  unmount()
  render(<Hoje />)
  await screen.findByRole('heading', { name: 'Traga o seu save' })
  await waitFor(() => expect(screen.queryByText('Nenhum save novo na pasta.')).not.toBeInTheDocument())
})

test('com save novo na pasta, o aviso continua', async () => {
  arquivos = [new File([new Uint8Array(gerarArquivoFicticio({ dataCarreira: '2026-08-17' }))], 'tenerife-2026-08-17.json.gz')]
  render(<Hoje />)
  expect(await screen.findByText('Save de 17/08 encontrado.')).toBeInTheDocument()
})
