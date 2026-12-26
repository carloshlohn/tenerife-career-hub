import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from '../../App'
import { registrosComProblema } from '../../dados/backup'
import { db } from '../../dados/banco'
import { chaveJogador, novoRegistro } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { registrarTransferencia } from '../../dados/transferencias'
import { jogador } from '../../dominio/fabrica.test-util'

const ana = jogador(1, { nome: 'Abel Prado', posicoes: ['ST'], salario: 5000 })

beforeEach(async () => {
  await db.delete()
  await db.open()
  await repos.jogadores.salvar({
    ...novoRegistro('jogo', 'importada'), id: chaveJogador(ana.id, ana.nascimento), jogadorId: ana.id, jogador: ana,
    noElenco: true, numero: null, nomeCorrigido: null,
  })
  window.location.hash = '#/mercado/negociacoes'
})

async function preencher(nome: string, valor: string) {
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Registrar transferência' }))
  const painel = within(await screen.findByRole('dialog', { name: 'Registrar transferência' }))
  await userEvent.type(await painel.findByLabelText('Nome do jogador'), nome)
  if (valor) await userEvent.type(painel.getByLabelText('Valor ($)'), valor)
  return painel
}

test('o alerta avisa, deixa voltar e registra mesmo assim, com a justificativa', async () => {
  const painel = await preencher('Dino Reforço', '500')
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  expect(await painel.findByText('Um alerta da filosofia')).toHaveFocus()
  expect(await repos.transferencias.listar()).toEqual([])

  await userEvent.click(painel.getByRole('button', { name: 'Voltar e mudar' }))
  expect(painel.getByLabelText('Nome do jogador')).toHaveValue('Dino Reforço')
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  await userEvent.type(await painel.findByLabelText('Justificativa (se quiser)'), 'Precisava de um nove')
  await userEvent.click(painel.getByRole('button', { name: 'Registrar mesmo assim' }))
  expect(await painel.findByText('Transferência registrada')).toHaveFocus()

  expect(await repos.transferencias.listar()).toMatchObject([
    { nome: 'Dino Reforço', jogadorId: 0, valor: 500, justificativa: 'Precisava de um nove', temporadaId: 'temporada:2026-07-01' },
  ])
  expect(await repos.alertas.listar()).toMatchObject([{ regra: 'saldo', justificativa: 'Precisava de um nove' }])
  expect(await registrosComProblema()).toEqual([])

  await userEvent.click(painel.getByRole('button', { name: 'Concluir' }))
  const temporada = within(await screen.findByRole('region', { name: 'Temporada 2026/27' }))
  expect(temporada.getByText(/deixa o saldo de compras e vendas/)).toBeInTheDocument()
  expect(temporada.getByText('Justificativa: Precisava de um nove')).toBeInTheDocument()
})

test('sem valor não há alerta; informar o valor depois mostra o alerta antes de salvar', async () => {
  const painel = await preencher('Dino Reforço', '')
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  await userEvent.click(await painel.findByRole('button', { name: 'Concluir' }))

  await userEvent.click(await screen.findByRole('button', { name: /Informar valor/ }))
  const edicao = within(await screen.findByRole('dialog', { name: 'Completar registro' }))
  await userEvent.type(await edicao.findByLabelText('Valor ($)'), '700')
  await userEvent.click(edicao.getByRole('button', { name: 'Salvar registro' }))
  await userEvent.click(await edicao.findByRole('button', { name: 'Salvar mesmo assim' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(await repos.lancamentos.listar()).toMatchObject([{ valor: 700 }])
  expect(await registrosComProblema()).toEqual([])
})

test('a venda escolhe quem sai do elenco, e o registro pode ser apagado', async () => {
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Registrar transferência' }))
  const painel = within(await screen.findByRole('dialog'))
  await userEvent.click(await painel.findByRole('radio', { name: 'Saída' }))
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  expect(painel.getByRole('alert')).toHaveTextContent('Diga quem é o jogador.')
  await userEvent.selectOptions(painel.getByLabelText('Quem sai'), '1')
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  await userEvent.click(await painel.findByRole('button', { name: 'Concluir' }))
  expect(await repos.transferencias.listar()).toMatchObject([{ nome: 'Abel Prado', sentido: 'saida', tipo: 'venda' }])

  await userEvent.click(await screen.findByRole('button', { name: /Informar valor/ }))
  const edicao = within(await screen.findByRole('dialog'))
  await userEvent.click(await edicao.findByRole('button', { name: 'Apagar registro' }))
  await userEvent.click(edicao.getByRole('button', { name: 'Apagar de vez' }))
  await waitFor(async () => expect(await repos.transferencias.listar()).toEqual([]))
})

test('os limites da filosofia são editáveis', async () => {
  render(<App />)
  await userEvent.click(await screen.findByText('Limites da filosofia'))
  const campo = screen.getByLabelText('Máximo de emprestados recebidos')
  await userEvent.clear(campo)
  await userEvent.type(campo, '5')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar limites' }))
  await waitFor(async () => expect((await repos.preferencias.obter('filosofia'))?.valor).toMatchObject({ maximoEmprestados: 5 }))
  expect(await registrosComProblema()).toEqual([])
})

test('salvar os limites mantém a seção aberta, a confirmação e o foco; vazio volta ao padrão', async () => {
  render(<App />)
  await userEvent.click(await screen.findByText('Limites da filosofia'))
  const campo = screen.getByLabelText('Máximo de emprestados recebidos')
  await userEvent.clear(campo)
  expect(campo).toHaveValue('')
  expect(screen.getByText('Em branco volta ao padrão: 3')).toBeInTheDocument()
  await userEvent.clear(screen.getByLabelText(/Máximo de reforços/))
  await userEvent.type(screen.getByLabelText(/Máximo de reforços/), '4')
  const salvar = screen.getByRole('button', { name: 'Salvar limites' })
  await userEvent.click(salvar)
  expect(await screen.findByText(/Limites salvos/)).toBeVisible()
  await waitFor(async () => expect((await repos.preferencias.obter('filosofia'))?.valor).toMatchObject({
    maximoEmprestados: 3, maximoReforcos30: 4,
  }))
  expect(campo).toHaveValue('3')
  expect(salvar).toHaveFocus()
  expect(screen.getByRole('group', { name: 'Não vender na primeira temporada' })).toBeVisible()
})

test('um nome parecido oferece completar o registro; registrar outro continua avisando no alerta', async () => {
  await registrarTransferencia({
    ...novoRegistro('jogo', 'importada'), jogadorId: 20, jogadorChave: '20:2000-01-01', nome: 'Dino Reforço',
    sentido: 'entrada', tipo: 'compra', valor: null, salario: null, clube: 'Cumbre CF', data: '2027-02-01',
    temporadaId: 'temporada:2026-07-01', janela: 'inverno', justificativa: null,
  })
  const painel = await preencher('Reforço', '500')
  expect(painel.getByText(/contaria duas vezes/)).toBeInTheDocument()
  await userEvent.click(painel.getByRole('button', { name: 'Registrar outro' }))
  expect(await painel.findByText('Um alerta da filosofia')).toBeInTheDocument()
  expect(painel.getByText(/contaria duas vezes/)).toBeInTheDocument()

  await userEvent.click(painel.getByRole('button', { name: 'Completar o registro existente' }))
  expect(await painel.findByLabelText('Valor ($)')).toHaveValue('500')
  await userEvent.click(painel.getByRole('button', { name: 'Salvar registro' }))
  await userEvent.click(await painel.findByRole('button', { name: 'Salvar mesmo assim' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(await repos.transferencias.listar()).toMatchObject([{ nome: 'Dino Reforço', valor: 500, clube: 'Cumbre CF' }])
})

test('quem já está no elenco do save e não tem registro aparece na lista de chegada', async () => {
  const painel = await preencher('Abel', '')
  await userEvent.click(within(painel.getByRole('list', { name: 'Jogadores com este nome' })).getByRole('button'))
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  await userEvent.click(await painel.findByRole('button', { name: 'Concluir' }))
  expect(await repos.transferencias.listar()).toMatchObject([{ jogadorId: 1, nome: 'Abel Prado' }])
})

test('em temporada encerrada não há o que editar', async () => {
  await registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: 'Dino', sentido: 'entrada', tipo: 'compra', valor: null,
    salario: null, clube: null, data: '2026-08-01', temporadaId: 'temporada:2026-07-01', janela: 'verao', justificativa: null,
  })
  const [temporada] = await repos.temporadas.listar()
  await repos.temporadas.salvar({ ...temporada!, encerrada: true })
  render(<App />)
  expect(await screen.findByText(/Temporada encerrada/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Informar valor/ })).not.toBeInTheDocument()
})

test('completar um registro sem custo com uma compra não perde o valor nem a data', async () => {
  await registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: 'Dino', sentido: 'entrada', tipo: 'livre', valor: null,
    salario: null, clube: null, data: '2026-07-05', temporadaId: 'temporada:2026-07-01', janela: 'verao', justificativa: null,
  })
  const painel = await preencher('Dino Reforço', '500')
  await userEvent.clear(painel.getByLabelText('Data no jogo'))
  await userEvent.type(painel.getByLabelText('Data no jogo'), '2026-08-20')
  await userEvent.click(painel.getByRole('button', { name: 'Completar o registro existente' }))

  expect(await painel.findByLabelText('Tipo')).toHaveValue('compra')
  expect(painel.getByLabelText('Valor ($)')).toHaveValue('500')
  expect(painel.getByLabelText('Data no jogo')).toHaveValue('2026-08-20')
  await userEvent.click(painel.getByRole('button', { name: 'Salvar registro' }))
  await userEvent.click(await painel.findByRole('button', { name: 'Salvar mesmo assim' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(await repos.transferencias.listar()).toMatchObject([{ tipo: 'compra', valor: 500, data: '2026-08-20' }])
  expect(await repos.lancamentos.listar()).toMatchObject([{ valor: 500 }])
})

test('o formulário pergunta se a verba do save já conta o negócio, e o usuário pode trocar', async () => {
  await repos.importacoes.salvar({
    ...novoRegistro('jogo', 'importada'), dataCarreira: '2026-10-15', geradoEm: '2026-10-15T10:00:00Z', sha256: 'a',
    temporadaId: 'temporada:2026-07-01', descartados: 0, incompletos: [], jogosNaoLidos: [], estatisticasLidas: true,
    cedidos: [], avisos: [], verba: 5000,
  })
  await new Promise((pronto) => setTimeout(pronto, 5))
  const painel = await preencher('Abel', '500')
  const pergunta = within(painel.getByRole('group', { name: /A verba do último save \(15 de outubro\) já conta/ }))
  expect(pergunta.getByRole('radio', { name: 'Sim' })).toBeChecked()
  expect(painel.getByText('Abel Prado já está no elenco do save.')).toBeInTheDocument()

  await userEvent.click(pergunta.getByRole('radio', { name: 'Não' }))
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  await userEvent.click(await painel.findByRole('button', { name: 'Registrar mesmo assim' }))
  await painel.findByText('Transferência registrada')
  expect(await repos.transferencias.listar()).toMatchObject([{ naVerbaDoSave: false }])
  expect(await registrosComProblema()).toEqual([])
  await userEvent.click(painel.getByRole('button', { name: 'Concluir' }))

  await userEvent.click(await screen.findByRole('button', { name: /Editar/ }))
  const edicao = within(await screen.findByRole('dialog', { name: 'Completar registro' }))
  expect(await edicao.findByRole('radio', { name: 'Não' })).toBeChecked()
  await userEvent.click(edicao.getByRole('radio', { name: 'Sim' }))
  await userEvent.click(edicao.getByRole('button', { name: 'Salvar registro' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(await repos.transferencias.listar()).toMatchObject([{ naVerbaDoSave: true }])
})

test('venda de quem o save não conhece: a pergunta vem sem resposta e o formulário pede uma', async () => {
  await repos.importacoes.salvar({
    ...novoRegistro('jogo', 'importada'), dataCarreira: '2026-10-15', geradoEm: '2026-10-15T10:00:00Z', sha256: 'a',
    temporadaId: 'temporada:2026-07-01', descartados: 0, incompletos: [], jogosNaoLidos: [], estatisticasLidas: true,
    cedidos: [], avisos: [], verba: 5000,
  })
  await new Promise((pronto) => setTimeout(pronto, 5))
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Registrar transferência' }))
  const painel = within(await screen.findByRole('dialog'))
  await userEvent.click(await painel.findByRole('radio', { name: 'Saída' }))
  await userEvent.selectOptions(painel.getByLabelText('Quem sai'), 'Outro, fora do elenco')
  await userEvent.type(painel.getByLabelText('Nome do jogador'), 'Zeca Fora')
  const pergunta = within(painel.getByRole('group', { name: /A verba do último save/ }))
  expect(pergunta.getByRole('radio', { name: 'Sim' })).not.toBeChecked()
  expect(pergunta.getByRole('radio', { name: 'Não' })).not.toBeChecked()

  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  expect(painel.getByRole('alert')).toHaveTextContent('Escolha se a verba do último save já conta este negócio.')
  await waitFor(() => expect(pergunta.getByRole('radio', { name: 'Sim' })).toHaveFocus())
  expect(await repos.transferencias.listar()).toEqual([])

  await userEvent.click(pergunta.getByRole('radio', { name: 'Não' }))
  expect(painel.queryByRole('alert')).not.toBeInTheDocument()
  await userEvent.click(painel.getByRole('button', { name: 'Registrar transferência' }))
  await painel.findByText('Transferência registrada')
  expect(await repos.transferencias.listar()).toMatchObject([{ nome: 'Zeca Fora', naVerbaDoSave: false }])
  expect(await registrosComProblema()).toEqual([])
})
