import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from './App'

beforeEach(() => {
  window.location.hash = ''
})

const navegacao = () => screen.getByRole('navigation', { name: 'Áreas' })

test('começa em Hoje e mostra as seis áreas', () => {
  render(<App />)
  expect(screen.getByRole('heading', { level: 1, name: 'Hoje' })).toBeInTheDocument()
  const areas = within(navegacao()).getAllByRole('link')
  expect(areas.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
    ['Hoje', '#/hoje'],
    ['Elenco', '#/elenco'],
    ['Estatísticas', '#/estatisticas'],
    ['Mercado', '#/mercado'],
    ['Temporada', '#/temporada'],
    ['História', '#/historia'],
  ])
  expect(within(navegacao()).getByRole('link', { name: 'Hoje' })).toHaveAttribute('aria-current', 'page')
})

test.each([
  ['#/elenco', 'Elenco'],
  ['#/estatisticas', 'Estatísticas'],
  ['#/mercado', 'Mercado'],
  ['#/temporada', 'Temporada 2026/27'],
  ['#/historia', 'História'],
  ['#/elenco/277683', 'Elenco'],
  ['#/mercado?posicao=CDM', 'Mercado'],
  ['#/nao-existe', 'Hoje'],
])('a rota %s abre %s, com uma ação disponível', async (rota, titulo) => {
  window.location.hash = rota
  render(<App />)
  expect(screen.getByRole('heading', { level: 1, name: titulo })).toBeInTheDocument()
  const principal = within(screen.getByRole('main'))
  // A página Hoje só mostra as ações depois de ler os dados.
  await waitFor(() =>
    expect([...principal.queryAllByRole('button'), ...principal.queryAllByRole('link')]).not.toHaveLength(0),
  )
})

test('trocar de área leva o foco ao título e muda o nome da aba', async () => {
  render(<App />)
  await userEvent.click(within(navegacao()).getByRole('link', { name: 'Mercado' }))
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Mercado' })).toHaveFocus())
  expect(document.title).toBe('Mercado · CD Tenerife Career Hub')
})

test('R abre Registrar; Esc fecha e devolve o foco', async () => {
  render(<App />)
  const link = within(navegacao()).getByRole('link', { name: 'Elenco' })
  link.focus()
  await userEvent.keyboard('r')
  const painel = screen.getByRole('dialog', { name: 'Registrar' })
  expect(painel).toContainElement(document.activeElement as HTMLElement)
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(link).toHaveFocus()
})

test('R não abre Registrar durante a digitação nem com Ctrl, Alt ou Cmd', async () => {
  render(
    <>
      <App />
      <input aria-label="Texto" />
      <textarea aria-label="Nota" />
      <div aria-label="Livre" contentEditable suppressContentEditableWarning tabIndex={0} />
    </>,
  )
  for (const nome of ['Texto', 'Nota', 'Livre']) {
    screen.getByLabelText(nome).focus()
    await userEvent.keyboard('r')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  }
  within(navegacao()).getByRole('link', { name: 'Hoje' }).focus()
  await userEvent.keyboard('{Control>}r{/Control}{Alt>}r{/Alt}{Meta>}r{/Meta}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('desligado em Hoje, o R não abre nada, e o botão deixa de anunciá-lo; Ctrl+K continua', async () => {
  render(<App />)
  const desligar = await screen.findByRole('checkbox', { name: 'Desligar atalho R' })
  await userEvent.click(desligar)
  await userEvent.keyboard('r')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Registrar' })).not.toHaveAttribute('aria-keyshortcuts')
  await userEvent.keyboard('{Control>}k{/Control}')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  await userEvent.keyboard('{Escape}')
  await userEvent.click(desligar)
  // Na caixa de marcar, o R é digitação: o atalho vale fora dela.
  within(navegacao()).getByRole('link', { name: 'Hoje' }).focus()
  await userEvent.keyboard('r')
  expect(screen.getByRole('dialog', { name: 'Registrar' })).toBeInTheDocument()
})

test('Ctrl+K foca a busca, mesmo durante a digitação; Esc devolve o foco', async () => {
  render(
    <>
      <App />
      <input aria-label="Texto" />
    </>,
  )
  const texto = screen.getByLabelText('Texto')
  texto.focus()
  await userEvent.keyboard('{Control>}k{/Control}')
  expect(screen.getByRole('searchbox', { name: 'Buscar no site' })).toHaveFocus()
  await userEvent.keyboard('{Escape}')
  expect(texto).toHaveFocus()
})

test('com um painel aberto, os atalhos não abrem outro por cima', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('button', { name: 'Registrar' }))
  await userEvent.keyboard('{Control>}k{/Control}')
  expect(screen.getAllByRole('dialog')).toHaveLength(1)
  expect(screen.getByRole('dialog', { name: 'Registrar' })).toBeInTheDocument()
})

test('a busca ignora acentos, abre o primeiro resultado com Enter e oferece limpar quando nada bate', async () => {
  render(<App />)
  await userEvent.click(screen.getByRole('button', { name: 'Buscar' }))
  const campo = screen.getByRole('searchbox')
  await userEvent.type(campo, 'xyz')
  await userEvent.click(screen.getByRole('button', { name: 'Limpar busca' }))
  expect(campo).toHaveValue('')
  await userEvent.type(campo, 'historia{Enter}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'História' })).toHaveFocus())
})

test.each([
  ['#/hoje', 'Registrar jogo', 'Registrar jogo'],
  ['#/temporada', 'Registrar jogo', 'Registrar jogo'],
  ['#/elenco', 'Registrar jogador', 'Registrar jogador'],
  ['#/historia', 'Registrar jogo', 'Registrar jogo'],
])('em %s, "%s" já abre no tipo certo', async (rota, botao, titulo) => {
  window.location.hash = rota
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: botao }))
  expect(screen.getByRole('dialog', { name: titulo })).toContainElement(document.activeElement as HTMLElement)
})

test('escolher o tipo da área atual muda o painel, em vez de só fechar, e dá para voltar', async () => {
  window.location.hash = '#/temporada'
  render(<App />)
  await userEvent.keyboard('r')
  await userEvent.click(screen.getByRole('button', { name: /^Jogo/ }))
  const painel = screen.getByRole('dialog', { name: 'Registrar jogo' })
  // O formulário carrega depois: o botão de voltar da espera é trocado pelo dele.
  await within(painel).findByLabelText('Adversário')
  expect(within(painel).queryByRole('link')).not.toBeInTheDocument()
  await userEvent.click(within(painel).getByRole('button', { name: 'Escolher outro registro' }))
  expect(screen.getByRole('button', { name: /^Jogo/ })).toHaveFocus()
  await userEvent.click(screen.getByRole('button', { name: /^Transferência/ }))
  expect(await screen.findByRole('radio', { name: 'Chegada' })).toBeInTheDocument()
  expect(screen.getByRole('dialog', { name: 'Registrar transferência' })).toBeInTheDocument()
})

test('registrar um jogador à mão, de qualquer área, leva ao elenco com ele na lista', async () => {
  window.location.hash = '#/historia'
  render(<App />)
  await userEvent.keyboard('r')
  await userEvent.click(screen.getByRole('button', { name: /^Jogador/ }))
  expect(screen.getByLabelText('Nome')).toHaveFocus()
  await userEvent.type(screen.getByLabelText('Nome'), 'Tomé Barral')
  await userEvent.selectOptions(screen.getByLabelText('Posição'), 'CDM')
  await userEvent.type(screen.getByLabelText('Idade'), '19')
  await userEvent.type(screen.getByLabelText('Overall'), '64')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar jogador' }))
  expect(await screen.findByRole('button', { name: 'Tomé Barral' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})
