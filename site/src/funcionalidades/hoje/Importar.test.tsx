import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { gerarCarreiraFicticia, montarArquivo } from '../../../scripts/gerar-ficticio.mjs'
import { db } from '../../dados/banco'
import { repos } from '../../dados/repositorios'
import { aplicar, prepararPrevia } from '../../importadores/aplicar'
import { doElenco, salvarNaData, tirar, trazer, type Ajuste } from '../../importadores/carreira.test-util'
import { Importar } from './Importar'

beforeEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
  await db.open()
})

const arquivoDe = (dataCarreira: string, ajustar?: Ajuste) =>
  new File([new Uint8Array(montarArquivo(gerarCarreiraFicticia({ dataCarreira, partidas: 2, ajustar })))], 'tenerife-x.json.gz')

const jaImportado = async (data: string) =>
  aplicar(await prepararPrevia(await salvarNaData(data)), { transferenciasAceitas: [], arquivarPosteriores: false })

async function abrir(arquivo: File) {
  render(<Importar />)
  await userEvent.upload(screen.getByLabelText('Arquivo do save'), arquivo)
  return within(await screen.findByRole('dialog', { name: 'Conferir importação' }))
}

test('sem dados, explica como gerar o arquivo e só grava depois de confirmar', async () => {
  render(<Importar />)
  expect(await screen.findByText(/Abra o leitor no computador do jogo/)).toBeInTheDocument()
  await userEvent.upload(screen.getByLabelText('Arquivo do save'), arquivoDe('2026-08-15'))
  const painel = within(await screen.findByRole('dialog', { name: 'Conferir importação' }))
  expect(painel.getByText('28 jogadores no elenco')).toBeInTheDocument()
  expect(painel.getByRole('heading', { name: 'Jogos novos (2)' })).toBeInTheDocument()
  expect(await repos.importacoes.listar()).toEqual([])

  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  expect(await screen.findByText('Save de 15/08/2026 importado.')).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(await screen.findByText(/Última importação: carreira em 15\/08\/2026/)).toBeInTheDocument()
})

test('cancelar não grava nada', async () => {
  const painel = await abrir(arquivoDe('2026-08-15'))
  await userEvent.click(painel.getByRole('button', { name: 'Cancelar' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(await repos.jogadores.listar()).toEqual([])
})

test('mostra quem chega e quem sai; a transferência desmarcada não é registrada', async () => {
  await jaImportado('2026-07-01')
  const painel = await abrir(
    arquivoDe('2026-08-15', (r) => {
      trazer(r, 910002, { nome: 'Reforço Inventado' })
      tirar(r, doElenco(r, 4), {})
    }),
  )
  expect(painel.getByRole('heading', { name: 'Chegam (1)' })).toBeInTheDocument()
  expect(painel.getByText('Reforço Inventado')).toBeInTheDocument()
  expect(painel.getByText(/^1 chega, 1 sai, .*2 jogos novos/)).toBeInTheDocument()
  await userEvent.click(painel.getByRole('checkbox', { name: /Registrar venda \(para Cumbre CF\)/ }))
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  await screen.findByText(/importado\./)
  expect(await repos.transferencias.listar()).toMatchObject([{ sentido: 'entrada', nome: 'Reforço Inventado' }])
})

test('os avisos do leitor e os nomes de quem tem total parcial aparecem', async () => {
  let nome = ''
  const painel = await abrir(
    arquivoDe('2026-08-15', (r) => {
      const ultima = r.partidas.at(-1)!
      r.incompletos = [ultima.atuacoes.pop()!.id]
      nome = r.jogadores.find((j) => j.id === r.incompletos[0])!.nome!
      ultima.atuacoesCompletas = false
      r.avisos = ['Frase do leitor.']
    }),
  )
  expect(painel.getByText('Frase do leitor.')).toBeInTheDocument()
  expect(painel.getByText(`Totais parciais: ${nome}.`)).toBeInTheDocument()
})

test('save antigo: começa por só completar o histórico; voltar arquiva e oferece a cópia', async () => {
  await jaImportado('2026-10-15')
  const painel = await abrir(arquivoDe('2026-08-15'))
  expect(painel.getByRole('radio', { name: /Só completar o histórico/ })).toBeChecked()
  await userEvent.click(painel.getByRole('radio', { name: /Voltar a carreira/ }))
  expect(painel.getByText(/Nada é apagado/)).toBeInTheDocument()
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  expect(await screen.findByText(/foi arquivado/)).toBeInTheDocument()
  expect(await screen.findByRole('button', { name: /Baixar dados de antes da volta de/ })).toBeInTheDocument()
})

test('ao voltar, mostra a transferência que já tinha acontecido e a registra', async () => {
  const importar = async (data: string, ajustar?: Ajuste) => {
    const previa = await prepararPrevia(await salvarNaData(data, ajustar))
    await aplicar(previa, { transferenciasAceitas: previa.propostas.map((p) => p.id), arquivarPosteriores: false })
  }
  const venda: Ajuste = (r) => tirar(r, doElenco(r, 4), {})
  await importar('2026-07-01')
  await importar('2026-10-15', venda)
  const painel = await abrir(arquivoDe('2026-08-15', venda))
  expect(painel.queryByRole('checkbox')).not.toBeInTheDocument()
  await userEvent.click(painel.getByRole('radio', { name: /Voltar a carreira/ }))
  expect(painel.getByRole('checkbox', { name: /Registrar venda/ })).toBeChecked()
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  await screen.findByText(/foi arquivado/)
  expect(await repos.transferencias.listar()).toMatchObject([{ sentido: 'saida', data: '2026-08-15' }])
})

test('avisa quando a temporada anterior ficou sem o fim', async () => {
  await jaImportado('2027-02-01')
  const painel = await abrir(arquivoDe('2027-07-20'))
  expect(painel.getByText(/O fim da temporada 2026\/27 não foi importado/)).toBeInTheDocument()
})

test('arquivo errado é explicado, sem abrir a prévia', async () => {
  render(<Importar />)
  await userEvent.upload(screen.getByLabelText('Arquivo do save'), new File(['oi'], 'x.gz'))
  expect(await screen.findByRole('alert')).toHaveTextContent('Este não é um arquivo do leitor')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('falha ao gravar mantém a prévia aberta, com o motivo', async () => {
  const painel = await abrir(arquivoDe('2026-08-15'))
  vi.spyOn(repos.base, 'salvar').mockRejectedValueOnce(new Error('x'))
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  expect(await painel.findByRole('alert')).toHaveTextContent('Não foi possível concluir')
  expect(await repos.jogadores.listar()).toEqual([])
  await waitFor(() => expect(painel.getByRole('button', { name: 'Importar' })).toBeEnabled())
})

test('aceita o arquivo solto em qualquer lugar da página', async () => {
  render(<Importar />)
  const dataTransfer = { types: ['Files'], files: [arquivoDe('2026-08-15')] }
  // Sem cancelar o evento, o navegador abriria o arquivo no lugar do site.
  expect(fireEvent.dragOver(document.body, { dataTransfer })).toBe(false)
  expect(fireEvent.drop(document.body, { dataTransfer })).toBe(false)
  expect(await screen.findByRole('dialog', { name: 'Conferir importação' })).toBeInTheDocument()
})
