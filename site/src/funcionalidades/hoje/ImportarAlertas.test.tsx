import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { montarArquivo, gerarCarreiraFicticia, type Rascunho } from '../../../scripts/gerar-ficticio.mjs'
import { db } from '../../dados/banco'
import { novoRegistro } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { registrarTransferencia } from '../../dados/transferencias'
import { trazer } from '../../importadores/carreira.test-util'
import { Importar } from './Importar'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const save = (data: string, ajustar?: (r: Rascunho) => void) =>
  new File(
    [new Uint8Array(montarArquivo(gerarCarreiraFicticia({ ajustar: (r) => { r.dataCarreira = data; ajustar?.(r) } })))],
    `tenerife-${data}.json.gz`,
  )

const chegada = (r: Rascunho) => {
  const fora = r.jogadores.find((j) => j.clubeId !== 260 && j.genero === 'M' && !j.aposentado)!
  trazer(r, fora.id, { nome: 'Dino Reforço', salario: 900_000 })
}

async function importar(arquivo: File, antesDeConfirmar?: (painel: ReturnType<typeof within>) => void) {
  await userEvent.upload(screen.getByLabelText('Arquivo do save'), arquivo)
  const painel = within(await screen.findByRole('dialog', { name: 'Conferir importação' }))
  antesDeConfirmar?.(painel as never)
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  await screen.findByText(/importado\./)
}

test('depois de importar, avisa dos alertas e leva às negociações', async () => {
  render(<Importar />)
  await importar(save('2026-08-01'))
  expect(screen.queryByText(/da filosofia do clube/)).not.toBeInTheDocument()
  await importar(save('2026-09-01', chegada))
  expect(screen.getByText(/Uma transferência registrada gerou um alerta|registradas geraram/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Ver os alertas' })).toHaveAttribute('href', '#/mercado/negociacoes')
})

test('a prévia diz que vai completar o que foi digitado; em dúvida, vem desmarcada', async () => {
  render(<Importar />)
  await importar(save('2026-08-01'))
  await registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: 'Pedro Reforço', sentido: 'entrada', tipo: 'compra', valor: null,
    salario: null, clube: null, data: '2026-08-10', temporadaId: (await repos.temporadas.listar())[0]!.id, janela: 'verao',
    justificativa: null,
  })
  await importar(save('2026-09-01', chegada), (painel) => {
    expect(painel.getByRole('checkbox', { name: /Completar o seu registro de Pedro Reforço/ })).not.toBeChecked()
    expect(painel.getByText(/É o mesmo negócio\? Marque/)).toBeInTheDocument()
  })
  expect(await repos.transferencias.listar()).toHaveLength(1)
})

test('o negócio do save completa o digitado só pelo nome, e a prévia avisa, sem perguntar', async () => {
  render(<Importar />)
  await importar(save('2026-08-01', (r) => void (r.jogadores.find((j) => j.id === 900006)!.nome = 'Nilo Portobrás')))
  await registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: 'nilo portobras', sentido: 'saida', tipo: 'venda', valor: 90_000, salario: null,
    clube: null, data: '2026-08-10', temporadaId: (await repos.temporadas.listar())[0]!.id, janela: 'verao', justificativa: null, naVerbaDoSave: false,
  })
  const vendido = (r: Rascunho) => {
    const j = r.jogadores.find((x) => x.id === 900006)!
    r.elencoIds = r.elencoIds.filter((id) => id !== j.id)
    Object.assign(j, { nome: 'Nilo Portobrás', clubeId: 700200, clube: 'Cumbre CF' })
    r.negocios = [{ id: j.id, tipo: 'venda', clubeId: 700200, clube: 'Cumbre CF', valor: 80_000, data: '2026-08-09', salarioNovo: null }]
  }
  await importar(save('2026-09-01', vendido), (painel) => {
    expect(painel.getByRole('heading', { name: 'Negócios completados (1)' })).toBeInTheDocument()
    expect(painel.getByText('$ 90.000, em 10/08/2026, para Cumbre CF. É o seu registro de nilo portobras. A verba do save já conta este negócio')).toBeInTheDocument()
    expect(painel.queryByRole('checkbox')).not.toBeInTheDocument()
  })
  expect(await repos.transferencias.listar()).toMatchObject([{ jogadorId: 900006, valor: 90_000, naVerbaDoSave: true }])
})

const registro = async (nome: string, data: string) =>
  registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome, sentido: 'entrada', tipo: 'compra', valor: null, salario: null,
    clube: null, data, temporadaId: (await repos.temporadas.listar())[0]!.id, janela: 'verao', justificativa: null,
  })

const duas = (r: Rascunho) => {
  const fora = r.jogadores.filter((j) => j.clubeId !== 260 && j.genero === 'M' && !j.aposentado)
  trazer(r, fora[0]!.id, { nome: 'Bruno Reforço' })
  trazer(r, fora[1]!.id, { nome: 'Carlos Reforço' })
}

test('duas propostas para o mesmo registro: só a primeira o completa, e nenhuma chegada se perde', async () => {
  render(<Importar />)
  await importar(save('2026-08-01'))
  await registro('Pedro Reforço', '2026-08-10')
  await userEvent.upload(screen.getByLabelText('Arquivo do save'), save('2026-09-01', duas))
  const painel = within(await screen.findByRole('dialog', { name: 'Conferir importação' }))
  for (const caixa of painel.getAllByRole('checkbox', { name: /Completar o seu registro/ })) await userEvent.click(caixa)
  expect(painel.getAllByRole('checkbox', { name: /Completar o seu registro/ })).toHaveLength(1)
  expect(painel.getByRole('checkbox', { name: /^Registrar compra/ })).toBeChecked()
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  await screen.findByText(/importado\./)

  const nomes = (await repos.transferencias.listar()).map((t) => t.nome).sort()
  expect(nomes).toEqual(['Bruno Reforço', 'Carlos Reforço'])
})

test('ao voltar a um save antigo, a proposta também completa o que foi digitado', async () => {
  render(<Importar />)
  await importar(save('2026-07-01'))
  await importar(save('2026-10-01'))
  await registro('Dino', '2026-07-15')
  await userEvent.upload(screen.getByLabelText('Arquivo do save'), save('2026-08-01', chegada))
  const painel = within(await screen.findByRole('dialog', { name: 'Conferir importação' }))
  await userEvent.click(painel.getByRole('radio', { name: /Voltar/ }))
  expect(painel.getByRole('checkbox', { name: /Completar o seu registro de Dino/ })).toBeChecked()
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  await screen.findByText(/importado\./)

  expect(await repos.transferencias.listar()).toMatchObject([{ nome: 'Dino Reforço' }])
})
