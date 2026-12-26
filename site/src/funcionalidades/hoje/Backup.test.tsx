import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { exportar, registrarBackup } from '../../dados/backup'
import { partida } from '../../dados/backup.test-util'
import { db } from '../../dados/banco'
import { novoRegistro, type Meta } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { Backup, LembreteBackup } from './Backup'

const meta = (id: string): Meta => ({
  ...novoRegistro('jogo', 'manual'),
  id,
  temporadaId: 't1',
  descricao: id,
  situacao: 'aberta',
})

let baixados: string[]

function armazenamento(persisted: boolean, persist = persisted) {
  const falso = { persisted: vi.fn(async () => persisted), persist: vi.fn(async () => persist) }
  Object.defineProperty(navigator, 'storage', { configurable: true, value: falso })
  return falso
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  baixados = []
  URL.createObjectURL = vi.fn(() => 'blob:copia')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    baixados.push(this.download)
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'storage')
})

const escolher = (arquivo: Blob | string) =>
  userEvent.upload(screen.getByLabelText('Arquivo de backup'), new File([arquivo], 'tenerife-backup.json'))

test('diz que salva sozinho, que nunca houve backup e que a proteção foi concedida', async () => {
  const falso = armazenamento(false, true)
  render(<Backup />)
  expect(screen.getByText(/salvo automaticamente neste navegador/)).toBeInTheDocument()
  expect(await screen.findByText(/ainda não fez backup/)).toBeInTheDocument()
  expect(await screen.findByText(/Proteção concedida/)).toBeInTheDocument()
  expect(falso.persist).toHaveBeenCalled()
  // O jsdom não oferece pastas, como o Firefox e o Safari.
  expect(screen.queryByRole('button', { name: /pasta/ })).not.toBeInTheDocument()
})

test('proteção negada é dita e pode ser pedida de novo', async () => {
  const falso = armazenamento(false)
  render(<Backup />)
  expect(await screen.findByText(/Proteção não concedida/)).toBeInTheDocument()
  falso.persist.mockResolvedValue(true)
  await userEvent.click(screen.getByRole('button', { name: 'Pedir proteção' }))
  expect(await screen.findByText(/Proteção concedida/)).toBeInTheDocument()
})

test('baixar a cópia registra o último backup', async () => {
  render(<Backup />)
  await userEvent.click(screen.getByRole('button', { name: 'Baixar cópia' }))
  expect(await screen.findByText(/Último backup: \d{2}\/\d{2}\/\d{4}/)).toBeInTheDocument()
  expect(baixados).toEqual([expect.stringMatching(/^tenerife-backup-\d{4}-\d{2}-\d{2}\.json$/)])
})

test('restaurar pede confirmação, substitui os dados e oferece a cópia anterior', async () => {
  await repos.metas.salvar(meta('do arquivo'))
  const arquivo = await (await exportar()).text()
  await repos.metas.remover('do arquivo')
  await repos.metas.salvar(meta('atual'))
  render(<Backup />)

  await escolher(arquivo)
  const painel = within(await screen.findByRole('dialog', { name: 'Restaurar backup' }))
  expect(await repos.metas.listar()).toMatchObject([{ id: 'atual' }])
  await userEvent.click(painel.getByRole('button', { name: 'Baixar os dados atuais' }))
  await waitFor(() => expect(baixados).toHaveLength(1))

  await userEvent.click(painel.getByRole('button', { name: 'Substituir os dados' }))
  expect(await screen.findByText(/Backup restaurado/)).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(await repos.metas.listar()).toMatchObject([{ id: 'do arquivo' }])

  await userEvent.click(await screen.findByRole('button', { name: /^Baixar dados de antes de \d{2}\/\d{2}/ }))
  await waitFor(() => expect(baixados.at(-1)).toMatch(/^tenerife-antes-da-restauracao-/))
})

test('falha ao baixar de dentro do painel aparece no painel', async () => {
  const arquivo = await (await exportar()).text()
  render(<Backup />)
  await escolher(arquivo)
  const painel = within(await screen.findByRole('dialog', { name: 'Restaurar backup' }))
  URL.createObjectURL = vi.fn(() => {
    throw new Error('falhou')
  })
  await userEvent.click(painel.getByRole('button', { name: 'Baixar os dados atuais' }))
  expect(await painel.findByRole('alert')).toHaveTextContent('Não foi possível concluir')
  expect(screen.getAllByRole('alert')).toHaveLength(1)
})

test('aponta o registro que impediria restaurar a cópia', async () => {
  await repos.metas.salvar({ ...meta('longa'), descricao: 'a'.repeat(30_000) })
  render(<Backup />)
  expect(await screen.findByText(/não vai poder ser restaurada/)).toBeInTheDocument()
  expect(screen.getByRole('listitem', { name: /Metas/ })).toHaveTextContent('descricao')
})

test('arquivo inválido é explicado em português e nada muda', async () => {
  await repos.metas.salvar(meta('atual'))
  render(<Backup />)
  await escolher('não é um backup')
  expect(await screen.findByRole('alert')).toHaveTextContent('Nada mudou')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(await repos.metas.listar()).toHaveLength(1)
})

test('lembra de fazer backup a cada dez jogos registrados', async () => {
  await repos.partidas.salvar(Array.from({ length: 9 }, (_, i) => partida(`p${i}`, '2026-08-01T00:00:00.000Z')))
  render(<LembreteBackup>Nada para resolver.</LembreteBackup>)
  await waitFor(() => expect(screen.getByText('Nada para resolver.')).toBeInTheDocument())

  await repos.partidas.salvar(partida('p9', '2026-08-01T00:00:00.000Z'))
  expect(await screen.findByText(/10 jogos desde o último backup/)).toBeInTheDocument()

  await registrarBackup()
  expect(await screen.findByText('Nada para resolver.')).toBeInTheDocument()
})

test('pasta sem nome, como a raiz de um disco, continua valendo', async () => {
  vi.stubGlobal('showDirectoryPicker', vi.fn())
  await repos.preferencias.salvar({
    ...novoRegistro('jogo', 'gerada'),
    id: 'backup:estado',
    valor: { ultimoEm: null, pasta: { name: '' } },
  })
  render(<Backup />)
  expect(await screen.findByRole('button', { name: 'Salvar cópia na pasta' })).toBeInTheDocument()
  expect(screen.getByText(/Cópias na pasta escolhida/)).toBeInTheDocument()
  vi.unstubAllGlobals()
})
