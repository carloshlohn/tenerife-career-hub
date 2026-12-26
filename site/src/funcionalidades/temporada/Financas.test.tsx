import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { registrosComProblema } from '../../dados/backup'
import { db } from '../../dados/banco'
import { chaveJogador, novoRegistro, type DadosJogador, type Transferencia } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { mudarTransferencia, registrarTransferencia } from '../../dados/transferencias'
import { jogador } from '../../dominio/fabrica.test-util'
import { temporadaNova } from '../../dominio/temporada'
import { Financas } from './Financas'

const temporada = temporadaNova('2026-07-01')

beforeEach(async () => {
  await db.delete()
  await db.open()
  await repos.temporadas.salvar(temporada)
})

const negocio = (dados: Partial<Transferencia>): Transferencia => ({
  ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: 'Dino Reforço', sentido: 'entrada', tipo: 'compra', valor: null,
  salario: null, clube: null, data: '2026-08-01', temporadaId: temporada.id, janela: 'verao', justificativa: null,
  arquivado: false, ...dados,
})

const linha = (nome: string) => screen.getByText(nome).closest('div')!

const depois = () => new Promise((pronto) => setTimeout(pronto, 5))
const importar = async (elenco: DadosJogador[], cedidos: DadosJogador[] = [], criadoEm = new Date().toISOString()) => {
  await repos.jogadores.salvar(elenco.map((x) => ({
    ...novoRegistro('jogo', 'importada'), id: chaveJogador(x.id, x.nascimento), jogadorId: x.id, jogador: x, noElenco: true,
    numero: null, nomeCorrigido: null,
  })))
  await repos.jogadores.salvar(cedidos.map((x) => ({
    ...novoRegistro('jogo', 'importada'), id: chaveJogador(x.id, x.nascimento), jogadorId: x.id, jogador: x, noElenco: false,
    numero: null, nomeCorrigido: null,
  })))
  await repos.importacoes.salvar({
    ...novoRegistro('jogo', 'importada'), criadoEm, dataCarreira: '2026-07-10', geradoEm: '2026-07-10T10:00:00Z', sha256: 'a',
    temporadaId: temporada.id, descartados: 0, incompletos: [], jogosNaoLidos: [], estatisticasLidas: true,
    cedidos: cedidos.map((x) => chaveJogador(x.id, x.nascimento)),
    avisos: [], verba: 5000,
  })
  await depois()
}
const de = (x: DadosJogador, dados: Partial<Transferencia> = {}) =>
  negocio({ jogadorId: x.id, jogadorChave: chaveJogador(x.id, x.nascimento), nome: x.nome, ...dados })

test('só conta fora da verba o que foi registrado depois do save e o elenco não mostra', async () => {
  const jaChegou = jogador(1, { nome: 'Abel Prado' })
  const vaiSair = jogador(2, { nome: 'Bruno Sales' })
  const emprestado = jogador(3, { nome: 'Caio Luz', donoId: 9 })
  const doSave = de(jogador(4, { nome: 'Davi Mar' }), { valor: null, entrada: 'importada' })
  await registrarTransferencia(de(jogador(5), { nome: 'Antes', valor: 11 }))
  await depois()
  await registrarTransferencia(doSave)
  await depois()
  await importar([jaChegou, vaiSair, emprestado])

  await registrarTransferencia(de(jaChegou, { valor: 1000 }))
  await registrarTransferencia(de(emprestado, { valor: 300 }))
  await registrarTransferencia(de(vaiSair, { sentido: 'saida', tipo: 'venda', valor: 700 }))
  await mudarTransferencia({ ...doSave, valor: 2000 })
  render(<Financas temporada={temporada} atual />)

  await screen.findByText(/Verba no save/)
  // Só a compra de quem ainda está emprestado e a venda de quem ainda está no elenco.
  expect(linha('Gasto desde o save')).toHaveTextContent('$ 300')
  expect(linha('Recebido desde o save')).toHaveTextContent('$ 700')
  expect(screen.getByText(/A verba já desconta/)).toBeInTheDocument()
})

test('valor desconhecido nunca vira zero; com parte conhecida, a soma é parcial', async () => {
  await importar([])
  await registrarTransferencia(negocio({ nome: 'Um' }))
  const { unmount } = render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(linha('Gasto desde o save')).toHaveTextContent('não informado (falta o valor de 1)')
  expect(linha('Vendas menos compras na temporada')).toHaveTextContent('não informado (falta o valor de 1)')
  expect(linha('Recebido desde o save')).toHaveTextContent('$ 0')
  unmount()

  await registrarTransferencia(negocio({ nome: 'Dois', valor: 300 }))
  render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(linha('Gasto desde o save')).toHaveTextContent('$ 300, parcial (falta o valor de 1)')
  expect(linha('Vendas menos compras na temporada')).toHaveTextContent('-$ 300, parcial (falta o valor de 1)')
})

test('lançamento digitado entra, sai e passa no backup', async () => {
  render(<Financas temporada={temporada} atual />)
  await userEvent.click(await screen.findByText('Adicionar lançamento'))
  await userEvent.type(screen.getByLabelText('Valor do lançamento ($)'), '250')
  await userEvent.type(screen.getByLabelText('Descrição'), 'Reforma do vestiário')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar lançamento' }))
  await screen.findByText('Lançamento salvo.')
  expect(await repos.lancamentos.listar()).toMatchObject([{ tipo: 'outro', valor: -250, data: '2026-07-01' }])
  expect(await registrosComProblema()).toEqual([])

  await userEvent.click(await screen.findByRole('button', { name: /Apagar/ }))
  await waitFor(async () => expect(await repos.lancamentos.listar()).toEqual([]))
})

const naVerba = async () =>
  Object.fromEntries((await repos.transferencias.listar()).map((t) => [t.nome, t.naVerbaDoSave]))

test('nome parcial de quem chegou no save, sem registro, já está na verba', async () => {
  await importar([jogador(1, { nome: 'Dino Reforço' })])
  await registrarTransferencia(negocio({ nome: 'Dino', valor: 400 }))
  render(<Financas temporada={temporada} atual />)

  await screen.findByText(/Verba no save/)
  expect(linha('Gasto desde o save')).toHaveTextContent('$ 0')
  expect(await naVerba()).toEqual({ Dino: true })
  expect(await registrosComProblema()).toEqual([])
})

test('venda de cedido ou de quem ainda está no elenco, depois do save, entra em recebido', async () => {
  const cedido = jogador(2, { nome: 'Bruno Sales' })
  await importar([jogador(1, { nome: 'Abel Prado' })], [cedido, jogador(3, { nome: 'Caio Luz' })])
  const venda = { sentido: 'saida', tipo: 'venda' } as const
  await registrarTransferencia(de(cedido, { ...venda, valor: 700 }))
  await registrarTransferencia(negocio({ ...venda, nome: 'Caio', valor: 100 }))
  await registrarTransferencia(negocio({ ...venda, nome: 'Abel', valor: 50 }))
  await registrarTransferencia(negocio({ ...venda, nome: 'Zeca Fora', valor: 9 }))
  render(<Financas temporada={temporada} atual />)

  await screen.findByText(/Verba no save/)
  expect(linha('Recebido desde o save')).toHaveTextContent('$ 850')
  expect(await naVerba()).toEqual({ 'Bruno Sales': false, Caio: false, Abel: false, 'Zeca Fora': true })
})

test('vale o que o usuário marcou, até uma importação mais nova', async () => {
  const chegou = jogador(1, { nome: 'Abel Prado' })
  await importar([chegou])
  await registrarTransferencia(de(chegou, { valor: 1000, naVerbaDoSave: false }))
  const { unmount } = render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(linha('Gasto desde o save')).toHaveTextContent('$ 1.000')
  unmount()

  await depois()
  await importar([chegou])
  render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(linha('Gasto desde o save')).toHaveTextContent('$ 0')
})

test('a verba restante é uma estimativa quando há movimento depois do save, e diz o que falta', async () => {
  await importar([])
  const { unmount } = render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(screen.queryByText('Verba restante estimada')).not.toBeInTheDocument()
  unmount()

  await registrarTransferencia(negocio({ valor: 1200 }))
  await registrarTransferencia(negocio({ nome: 'Outro', valor: null }))
  render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(linha('Verba restante estimada')).toHaveTextContent('$ 3.800 (falta o valor de 1)')
})

test('o salário de um ano de quem chega depois do save sai da mesma verba', async () => {
  await importar([])
  await registrarTransferencia(negocio({ valor: 1200, salario: 10 }))
  await registrarTransferencia(negocio({ nome: 'Livre', tipo: 'livre', salario: 5 }))
  await registrarTransferencia(negocio({ nome: 'Quem Sai', sentido: 'saida', tipo: 'venda', valor: 100, salario: 7, naVerbaDoSave: false }))
  render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(linha('Gasto desde o save')).toHaveTextContent('$ 1.200')
  expect(linha('Salário de um ano de quem chegou')).toHaveTextContent('$ 780')
  expect(linha('Verba restante estimada')).toHaveTextContent('$ 3.120')
})

test('importação de antes de o site guardar as verbas pede o save outra vez', async () => {
  await importar([])
  const { verba: _, ...antiga } = (await repos.importacoes.listar())[0]!
  await repos.importacoes.salvar(antiga)
  const { unmount } = render(<Financas temporada={temporada} atual />)
  expect(await screen.findByText(/Importe o save outra vez para trazer a verba/)).toBeInTheDocument()
  unmount()

  // Com as verbas nulas, foi o save que não trouxe: importar de novo não adianta.
  await repos.importacoes.salvar({ ...antiga, verba: null, verbaInicial: null, verbaSalarial: null })
  render(<Financas temporada={temporada} atual />)
  await screen.findByText(/Verba no save/)
  expect(screen.queryByText(/outra vez/)).not.toBeInTheDocument()
})

test('a verba de salários vem com a explicação de por que ela não é a folha', async () => {
  await importar([jogador(1, { salario: 900 })])
  const [save] = await repos.importacoes.listar()
  await repos.importacoes.salvar({ ...save!, verbaSalarial: 96 })
  render(<Financas temporada={temporada} atual />)
  expect(await screen.findByText(/verba de salários é a de transferências dividida por 52 semanas/)).toBeInTheDocument()
})
