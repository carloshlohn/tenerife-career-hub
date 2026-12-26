import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from '../../App'
import type { JogadorSave } from '../../contrato/arquivoSave'
import { registrosComProblema } from '../../dados/backup'
import { chaveJogador, novoRegistro } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { registrarTransferencia } from '../../dados/transferencias'
import { atributos, jogador } from '../../dominio/fabrica.test-util'
import { acharJogadores } from './dadosMercado'
import { Mercado } from './Mercado'

const save = (id: number, dados: Partial<JogadorSave> = {}) => jogador(id, dados as object) as JogadorSave
const fora = (id: number, dados: Partial<JogadorSave> = {}) =>
  save(id, { clubeId: 9, clube: 'Clube Inventado', liga: 'Liga Inventada', salario: 2000, contratoAte: 2029, ...dados })

const ELENCO = [
  save(1, { nome: 'Titular Velho', posicoes: ['CM'], nascimento: '1992-01-01', salario: 5000, overall: 72, atributos: atributos(70) }),
  save(2, { nome: 'Nove Fraco', posicoes: ['ST'], salario: 3000, overall: 66, atributos: atributos(62) }),
]
const BASE = [
  ...ELENCO,
  fora(10, { nome: 'Édson Prado', posicoes: ['CM'], atributos: atributos(75, { stamina: 60 }) }),
  fora(11, { nome: 'Rui Falcão', posicoes: ['CM', 'CDM'], atributos: atributos(72), contratoAte: 2027 }),
  fora(12, { nome: null, posicoes: ['ST'], atributos: atributos(71), clube: null, clubeId: null, liga: null }),
  fora(13, { nome: 'Estrela Cara', posicoes: ['CM'], atributos: atributos(90), overall: 88, salario: 90_000 }),
]

beforeEach(async () => {
  for (const repo of [repos.jogadores, repos.observados, repos.taticas, repos.importacoes, repos.base, repos.temporadas]) {
    await repo.remover((await (repo as typeof repos.jogadores).listar({ arquivados: true })).map((r) => r.id))
  }
  const importada = () => novoRegistro('jogo', 'importada')
  await repos.jogadores.salvar(ELENCO.map((j) => ({
    ...importada(), id: chaveJogador(j.id, j.nascimento), jogadorId: j.id, jogador: j, noElenco: true, numero: null, nomeCorrigido: null,
  })))
  await repos.taticas.salvar({
    ...importada(), nome: '4-4-2', formacao: '4-4-2', titulares: { 'mc-e': 1, 'ata-e': 2 }, ativa: true,
  })
  await repos.temporadas.salvar({
    ...importada(), id: 't1', inicio: '2026-07-01', fim: null, encerrada: false, resumo: null, posicaoDigitada: null,
    verbaTransferencias: 1_000_000,
  })
  await repos.importacoes.salvar({
    ...importada(), dataCarreira: '2026-07-01', geradoEm: '', sha256: '', temporadaId: 't1', descartados: 0, incompletos: [], jogosNaoLidos: [], estatisticasLidas: true, cedidos: [], avisos: [],
    verba: 1_000_000, verbaInicial: 1_000_000, verbaSalarial: 25_000,
  })
  await repos.base.salvar({ ...importada(), id: 'base', dataCarreira: '2026-07-01', jogadores: BASE })
  window.location.hash = '#/mercado'
})

test('abre nos melhores para o time, com o motivo, e guarda um observado que o backup aceita', async () => {
  render(<Mercado />)
  const sucessor = await screen.findByRole('region', { name: 'Sucessor de Titular Velho' })
  expect(within(sucessor).getByText(/Ganha em .*; perde em fôlego \(−10\)\./)).toBeInTheDocument()
  expect(within(sucessor).queryByText('Estrela Cara')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Jogador 12' })).toBeInTheDocument()

  expect(within(sucessor).getByText(/Fora do alcance: 1 pelo salário\./)).toBeInTheDocument()

  await userEvent.click(within(sucessor).getByRole('button', { name: 'Édson Prado' }))
  const ficha = screen.getByRole('dialog', { name: 'Édson Prado' })
  expect(ficha).toHaveTextContent('$ 289 a 695 mil, estimativa')
  // Mais 2.000 por semana.
  expect(ficha).toHaveTextContent('Custo no primeiro ano$ 393 a 799 mil; cabe na sua verba de $ 1.000.000')
  expect(ficha).toHaveTextContent('O preço é uma estimativa, tirada dos negócios entre clubes no próprio jogo')
  await userEvent.selectOptions(within(ficha).getByLabelText('Prioridade'), 'alta')
  await userEvent.type(within(ficha).getByLabelText('Pagar até'), '900000')
  await userEvent.type(within(ficha).getByLabelText('Anotação'), 'Ver em janeiro')
  await userEvent.click(within(ficha).getByRole('button', { name: 'Observar' }))
  await within(ficha).findByText('Na lista de observados.')

  const [observado] = await repos.observados.listar()
  expect(observado).toMatchObject({ jogadorId: 10, prioridade: 'alta', preco: null, precoMaximo: 900_000, anotacao: 'Ver em janeiro' })
  expect((await repos.jogadores.obter(observado!.jogadorChave))?.noElenco).toBe(false)
  expect(await registrosComProblema()).toEqual([])
})

test('observados mostram preço ausente como "não informado"; deixar de observar tira da lista', async () => {
  render(<Mercado />)
  await userEvent.click(await screen.findByRole('button', { name: 'Édson Prado' }))
  await userEvent.click(screen.getByRole('button', { name: 'Observar' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Deixar de observar' }))
  await screen.findByRole('button', { name: 'Observar' })
  expect(await repos.observados.listar()).toEqual([])
  await userEvent.click(screen.getByRole('button', { name: 'Observar' }))
  await screen.findByRole('button', { name: 'Salvar' })
  await userEvent.click(screen.getByRole('button', { name: 'Fechar' }))
  window.location.hash = '#/mercado/observados'
  const linha = await screen.findByRole('row', { name: /Édson Prado/ })
  expect(within(linha).getAllByText('não informado')).toHaveLength(2)
})

test('a posição chega pelo endereço, e o alcance é explicado e desligável', async () => {
  window.location.hash = '#/mercado?posicao=CM'
  render(<Mercado />)
  const tabela = await screen.findByRole('table', { name: 'Jogadores encontrados' })
  expect(screen.getByLabelText('Posição')).toHaveValue('CM')
  expect(within(tabela).getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['Édson Prado', 'Rui Falcão'])
  expect(screen.getByText(/Fora do alcance: 1 pelo salário/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Só quem está ao alcance' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Cabe na verba' }))
  expect(await within(tabela).findByText('Estrela Cara')).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText('Salário até'), '3000')
  expect(await within(tabela).findByText(/acima \$ 90\.000/)).toBeInTheDocument()
  await userEvent.type(screen.getByLabelText('Nome'), 'edson')
  await waitFor(() => expect(within(tabela).getAllByRole('rowheader')).toHaveLength(1))
})

test('o limite de salário é a verba salarial do save, e quem sairia a aumenta', async () => {
  const [importacao] = await repos.importacoes.listar()
  await repos.importacoes.salvar({ ...importacao!, verbaSalarial: 1500 })
  window.location.hash = '#/mercado?posicao=CM'
  render(<Mercado />)
  expect(await screen.findByText(/Salário de até \$ 1\.500 por semana/)).toBeInTheDocument()
  expect(screen.getByText(/Fora do alcance: 3 pelo salário/)).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('Quem sairia'), 'Nove Fraco')
  expect(await screen.findByText(/Salário de até \$ 4\.500 por semana/)).toBeInTheDocument()
  // Os dois limites diferem: a tela diz qual vale.
  await userEvent.type(screen.getByLabelText('Salário até'), '9000')
  expect(await screen.findByText(/Vale o limite de salário do clube, \$ 4\.500/)).toBeInTheDocument()
  await userEvent.clear(screen.getByLabelText('Salário até'))
  await userEvent.type(screen.getByLabelText('Salário até'), '3000')
  expect(await screen.findByText(/Vale o seu limite de salário, \$ 3\.000/)).toBeInTheDocument()
})

test('sem a verba salarial no save, não há limite de salário, e a tela diz isso', async () => {
  const [importacao] = await repos.importacoes.listar()
  await repos.importacoes.salvar({ ...importacao!, verbaSalarial: null })
  window.location.hash = '#/mercado?posicao=CM'
  render(<Mercado />)
  expect(await screen.findByText(/Sem limite de salário, porque o save não trouxe a verba salarial/)).toBeInTheDocument()
  expect(screen.getByText(/Fora do alcance: 1 pelo nível/)).toBeInTheDocument()
})

test('importação de antes de o site guardar as verbas: pede o save outra vez', async () => {
  const { verbaSalarial: _, ...antiga } = (await repos.importacoes.listar())[0]!
  await repos.importacoes.salvar(antiga)
  render(<Mercado />)
  expect(await screen.findByText(/Sem limite de salário: importe o save outra vez para trazer a verba/)).toBeInTheDocument()
  expect(screen.queryByText(/o save não trouxe/)).not.toBeInTheDocument()
})

test('a verba do Mercado desconta a compra registrada depois do save, como estimativa', async () => {
  await new Promise((pronto) => setTimeout(pronto, 5))
  await registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: 'Dino', sentido: 'entrada', tipo: 'compra', valor: 450_000,
    salario: null, clube: null, data: '2026-07-01', temporadaId: 't1', janela: 'verao', justificativa: null,
  })
  render(<Mercado />)
  expect(await screen.findByText(/com \$ 550\.000 de verba estimada/)).toBeInTheDocument()
  // Com o salário de um ano, os dois do meio-campo podem custar até 799 e 663 mil: cabem só pelo meio da estimativa.
  const sucessor = screen.getByRole('region', { name: 'Sucessor de Titular Velho' })
  expect(sucessor).toHaveTextContent('Ninguém serve e, pela estimativa, cabe na verba. Fora do alcance: 1 pelo salário, 2 pela verba.')
  expect(sucessor).toHaveTextContent('No limite da verba')
  expect(sucessor).toHaveTextContent('Só o meio da estimativa cabe na verba')
  for (const repo of [repos.transferencias, repos.lancamentos]) await repo.remover((await repo.listar()).map((r) => r.id))
})

test('"Ver todos" abre com o mesmo encaixe mínimo; fora do alcance, o emprestado aparece marcado', async () => {
  const base = (await repos.base.obter('base'))!
  await repos.base.salvar({ ...base, jogadores: [...BASE, fora(14, { nome: 'Leo Cedido', posicoes: ['CM'], atributos: atributos(71), donoId: 30 }), fora(15, { posicoes: ['CM'], atributos: atributos(50) })] })
  // A base fica em memória enquanto a importação for a mesma.
  const [importacao] = await repos.importacoes.listar()
  await repos.importacoes.remover(importacao!.id)
  await repos.importacoes.salvar({ ...importacao!, id: 'outra' })
  render(<Mercado />)
  const sucessor = await screen.findByRole('region', { name: 'Sucessor de Titular Velho' })
  expect(sucessor).toHaveTextContent('2 jogadores servem e, pela estimativa, cabem na verba. Fora do alcance: 1 pelo salário, 1 por empréstimo em curso.')
  window.location.hash = within(sucessor).getByRole('link', { name: 'Ver todos' }).getAttribute('href')!
  const tabela = await screen.findByRole('table', { name: 'Jogadores encontrados' })
  expect(within(tabela).getAllByRole('rowheader')).toHaveLength(2)
  await userEvent.click(screen.getByRole('checkbox', { name: 'Só quem está ao alcance' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Cabe na verba' }))
  expect(await within(tabela).findByText('Clube Inventado (emprestado)')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Tirar encaixe mínimo' }))
  await waitFor(() => expect(within(tabela).getAllByRole('rowheader')).toHaveLength(5))
})

/** Troca a base; ela fica em memória enquanto a importação for a mesma. */
async function trocarBase(jogadores: JogadorSave[], verba = 1_000_000) {
  await repos.base.salvar({ ...(await repos.base.obter('base'))!, jogadores })
  const [importacao] = await repos.importacoes.listar()
  await repos.importacoes.remover(importacao!.id)
  await repos.importacoes.salvar({ ...importacao!, id: crypto.randomUUID(), verba })
}
const RESERVAS = Array.from({ length: 18 }, (_, i) => fora(100 + i, { nome: `Reserva ${i}`, posicoes: ['GK'], overall: 90, clubeId: 50 }))
const PROMESSA = fora(20, {
  nome: 'Beto Jovem', posicoes: ['CM'], atributos: atributos(70), nascimento: '2005-01-01', clubeId: 50, contratoAte: 2030, potencial: 74,
})
const LIVRE = fora(21, { nome: 'Nilo Livre', posicoes: ['CM'], atributos: atributos(69), clube: null, clubeId: null, liga: null })

test('cada necessidade traz os três caminhos, com preço, e a etiqueta de quem vai crescer', async () => {
  await trocarBase([...BASE, ...RESERVAS, PROMESSA, LIVRE])
  render(<Mercado />)
  const sucessor = await screen.findByRole('region', { name: 'Sucessor de Titular Velho' })
  const cartoes = within(sucessor).getAllByRole('listitem').filter((li) => li.className === 'sugestao')
  expect(cartoes.map((c) => within(c).getByRole('heading').textContent)).toEqual(['Édson Prado', 'Nilo Livre', 'Beto Jovem'])
  expect(cartoes[0]).toHaveTextContent('Cabe na verba')
  expect(cartoes[0]).toHaveTextContent('Preço: $ 289 a 695 mil, estimativa')
  expect(cartoes[0]).toHaveTextContent('Custo no primeiro ano: $ 393 a 799 mil')
  expect(cartoes[1]).toHaveTextContent('Sem taxa')
  expect(cartoes[1]).toHaveTextContent('Custo no primeiro ano: $ 104 mil, só o salário')
  expect(cartoes[2]).toHaveTextContent('Custo no primeiro ano: $ 104 mil, só o salário')
  expect(cartoes[2]).toHaveTextContent('Pedir emprestadoPara crescer')
  expect(cartoes[2]).toHaveTextContent('O clube pode recusar, e o save não informa se ele está disponível.')
})

test('o mesmo save importado de novo com outros nomes aparece na hora', async () => {
  render(<Mercado />)
  await screen.findByRole('button', { name: 'Édson Prado' })
  await repos.base.salvar({ ...(await repos.base.obter('base'))!, jogadores: BASE.map((j) => (j.id === 10 ? { ...j, nome: 'Dinho P.' } : j)) })
  const [importacao] = await repos.importacoes.listar()
  await repos.importacoes.salvar({ ...importacao!, sha256: 'outro' })
  expect(await screen.findByRole('button', { name: 'Dinho P.' })).toBeInTheDocument()
})

test('sem livre dentro do teto, mostra o melhor que a verba paga, com o alerta', async () => {
  const caro = { ...LIVRE, id: 23, nome: 'Livre Acima', salario: 6000, overall: 74 }
  await trocarBase([...BASE, caro])
  render(<Mercado />)
  const sucessor = await screen.findByRole('region', { name: 'Sucessor de Titular Velho' })
  const cartao = within(sucessor).getByRole('button', { name: 'Livre Acima' }).closest('li')!
  expect(cartao).toHaveTextContent('Acima do seu maior salário, de $ 5.000')
  expect(cartao).toHaveTextContent('Acima do nível atual do elenco: ele pode recusar')
})

test('caminho sem ninguém diz por quê', async () => {
  await trocarBase([...BASE, fora(22, { nome: 'Livre Caro', posicoes: ['CM'], atributos: atributos(80), clube: null, clubeId: null, salario: 80_000 })], 1000)
  render(<Mercado />)
  const sucessor = await screen.findByRole('region', { name: 'Sucessor de Titular Velho' })
  expect(sucessor).toHaveTextContent('Ninguém que serve cabe em $ 1.000. O mais barato deve custar $ 336 a 663 mil no primeiro ano.')
  expect(sucessor).toHaveTextContent('Um serviria, mas o salário de um ano não cabe na verba.')
  expect(sucessor).toHaveTextContent('Nenhum jovem fora dos 18 melhores do próprio clube atende a esse critério.')
})

test('o que se gasta depois do save também baixa o limite de salário', async () => {
  const [importacao] = await repos.importacoes.listar()
  await repos.importacoes.salvar({ ...importacao!, verbaSalarial: 5000, verba: 260_000 })
  await new Promise((pronto) => setTimeout(pronto, 5))
  await registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: 'Dino', sentido: 'entrada', tipo: 'compra', valor: 104_000,
    salario: 1000, clube: null, data: '2026-07-01', temporadaId: 't1', janela: 'verao', justificativa: null,
  })
  render(<Mercado />)
  // 104 mil da taxa e 1.000 por semana de salário: 156 mil, uma vez só. São 3 mil por semana a menos.
  expect(await screen.findByText(/com \$ 104\.000 de verba estimada/)).toBeInTheDocument()
  expect(screen.getByText(/Salário de até \$ 2\.000 por semana/)).toBeInTheDocument()
  for (const repo of [repos.transferencias, repos.lancamentos]) await repo.remover((await repo.listar()).map((r) => r.id))
})

test('a compra registrada tira o jogador dos alvos e o põe no elenco', async () => {
  await new Promise((pronto) => setTimeout(pronto, 5))
  const edson = BASE.find((j) => j.id === 10)!
  await registrarTransferencia({
    ...novoRegistro('jogo', 'manual'), jogadorId: 10, jogadorChave: chaveJogador(10, edson.nascimento), nome: edson.nome,
    sentido: 'entrada', tipo: 'compra', valor: 100_000, salario: null, clube: null, data: '2026-07-01', temporadaId: 't1',
    janela: 'verao', justificativa: null,
  }, { jogador: edson })
  render(<Mercado />)
  expect(await screen.findByText(/com \$ 900\.000 de verba estimada/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Édson Prado' })).not.toBeInTheDocument()
  // Ele já faz sombra ao titular: não falta mais um sucessor.
  expect(screen.queryByRole('region', { name: 'Sucessor de Titular Velho' })).not.toBeInTheDocument()
  for (const repo of [repos.transferencias, repos.lancamentos]) await repo.remover((await repo.listar()).map((r) => r.id))
})

test('na busca, a verba filtra por padrão, e dá para ver só livres ou só empréstimos', async () => {
  await trocarBase([...BASE, ...RESERVAS, PROMESSA, LIVRE], 200_000)
  window.location.hash = '#/mercado/busca?posicao=CM'
  render(<Mercado />)
  const tabela = await screen.findByRole('table', { name: 'Jogadores encontrados' })
  const nomes = () => within(tabela).queryAllByRole('rowheader').map((c) => c.textContent)
  expect(screen.getByRole('checkbox', { name: 'Cabe na verba' })).toBeChecked()
  expect(nomes()).toEqual(['Nilo Livre'])
  expect(within(tabela).getByText('sem custo')).toBeInTheDocument()
  expect(screen.getByText(/3 pela verba/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('checkbox', { name: 'Dá para pedir emprestado' }))
  await waitFor(() => expect(nomes()).toEqual(['Beto Jovem']))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Só sem clube' }))
  await waitFor(() => expect(nomes()).toEqual(['Nilo Livre']))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Só sem clube' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Cabe na verba' }))
  await waitFor(() => expect(nomes()).toHaveLength(4))
  await userEvent.click(within(tabela).getByRole('button', { name: /Preço/ }))
  const porPreco = ['Nilo Livre', 'Rui Falcão', 'Édson Prado', 'Beto Jovem']
  await waitFor(() => expect([porPreco, [...porPreco].reverse()]).toContainEqual(nomes()))
  const primeira = nomes()
  await userEvent.click(within(tabela).getByRole('button', { name: /Preço/ }))
  await waitFor(() => expect(nomes()).toEqual([...primeira].reverse()))
})

test('compara até três na mesma escala, com o titular', async () => {
  window.location.hash = '#/mercado?posicao=CM'
  render(<Mercado />)
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Comparar Édson Prado' }))
  await userEvent.click(screen.getByRole('checkbox', { name: 'Comparar Rui Falcão' }))
  await userEvent.click(screen.getByRole('link', { name: 'Comparar os 2' }))
  const tabela = await screen.findByRole('table', { name: 'Comparação como meia central' })
  const folego = within(tabela).getByRole('row', { name: /fôlego/ })
  expect(within(folego).getAllByRole('cell').map((c) => c.textContent)).toEqual(['60', '72'])
  expect(folego).toHaveTextContent('titular 70')
  expect(within(tabela).getByRole('row', { name: /^Custo no primeiro ano/ })).toHaveTextContent('$ 393 a 799 mil')
  expect(within(tabela).getByRole('row', { name: /^Preço/ })).toHaveTextContent('$ 289 a 695 mil, estimativa')
  await userEvent.click(within(tabela).getByRole('button', { name: 'Tirar Édson Prado' }))
  expect(within(tabela).queryByText('Édson Prado')).not.toBeInTheDocument()
})

test('o nome digitado vale na tela, na busca geral e no backup, sem trocar o do save', async () => {
  window.location.hash = '#/mercado/jogador/12'
  render(<Mercado />)
  const ficha = await screen.findByRole('dialog', { name: 'Jogador 12' })
  await userEvent.type(within(ficha).getByLabelText('Nome (o save não trouxe)'), 'Caio Serra')
  await userEvent.click(within(ficha).getByRole('button', { name: 'Salvar nome' }))
  expect(await screen.findByRole('dialog', { name: 'Caio Serra' })).toBeInTheDocument()
  expect(await repos.jogadores.obter(chaveJogador(12, '2000-01-01'))).toMatchObject({ nomeCorrigido: 'Caio Serra', jogador: { nome: null } })
  expect(await acharJogadores('caio')).toEqual([{ chave: 'jogador:12:2000-01-01', nome: 'Caio Serra', detalhe: 'Atacante, overall 65, Livre', href: '#/mercado/jogador/12' }])
  expect((await acharJogadores('titular'))[0]!.href).toBe('#/elenco/1:1992-01-01')
  expect(await registrosComProblema()).toEqual([])
})

test('Ctrl+K acha um jogador da base, sem acento, e abre a ficha dele', async () => {
  window.location.hash = '#/hoje'
  render(<App />)
  await userEvent.keyboard('{Control>}k{/Control}')
  await userEvent.type(screen.getByRole('searchbox'), 'edson')
  await userEvent.click(await screen.findByRole('link', { name: /Édson Prado/ }))
  expect(await screen.findByRole('dialog', { name: 'Édson Prado' })).toBeInTheDocument()
})

test('sem a base, convida a importar', async () => {
  await repos.base.remover('base')
  await repos.importacoes.remover((await repos.importacoes.listar()).map((i) => i.id))
  render(<Mercado />)
  expect(await screen.findByText(/Importe o arquivo do leitor/)).toBeInTheDocument()
})
