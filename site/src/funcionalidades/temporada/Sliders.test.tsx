import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import { db } from '../../dados/banco'
import { novoRegistro, type Partida } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { Sliders } from './Sliders'
import { Temporada } from './Temporada'

// Desligados no site por enquanto (semSliders.test.tsx); aqui, como ficam ligados.
vi.mock('../../estrutura/recursos', () => ({ SLIDERS_LIGADOS: true }))

beforeEach(async () => {
  await db.delete()
  await db.open()
  window.location.hash = ''
})

const botao = (nome: string | RegExp) => screen.findByRole('button', { name: nome })

function vitoria(i: number, sliderVersaoId: string): Partida {
  return {
    ...novoRegistro('jogo', 'manual'),
    id: `p${i}`,
    chaveSave: null,
    atuacoes: [],
    atuacoesCompletas: false,
    temporadaId: 't1',
    adversario: 'Rival Inventado',
    mando: 'casa',
    competicao: 'Liga',
    tipo: 'liga',
    data: `2026-09-1${i}`,
    rodada: i,
    golsPro: 2,
    golsContra: 0,
    escalacao: null,
    gols: [],
    lesoes: [],
    cartoes: [],
    sliderVersaoId,
    rascunho: false,
  }
}

test('começa no V5 Classe Mundial, com autor, fonte, ajustes gerais e o nome em inglês', async () => {
  render(<Sliders />)
  expect(await botao('Velocidade de pique, usuário: 36')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Velocidade de pique, CPU: 36' })).toBeInTheDocument()
  expect(screen.getByText('Sprint Speed')).toBeInTheDocument()
  expect(screen.getByText(/Andreas Wilsdorf/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /moddingway/ })).toHaveAttribute('href', expect.stringContaining('v5'))
  for (const nome of [
    'Duração de cada tempo: 6 minutos',
    'Comportamento da IA: Tático',
    'Dificuldade baseada no jogador: Ligada',
    'Modo competidor: Desligado',
    'Todos os erros de passe: 50',
  ])
    expect(screen.getByRole('button', { name: nome })).toBeInTheDocument()
  expect(screen.getByText('0 de 99 conferidos')).toBeInTheDocument()
})

test('o que a fonte não diz aparece como não informado e não entra na contagem', async () => {
  render(<Sliders />)
  await userEvent.selectOptions(await screen.findByLabelText('Lista a conferir'), 'os-v2-profissional')
  const linha = screen.getByText('Run Frequency').closest('li')!
  expect(within(linha).getAllByText('não informado')).toHaveLength(2)
  expect(within(linha).queryByRole('button')).not.toBeInTheDocument()
})

test('as marcações ficam guardadas até o usuário limpar', async () => {
  const tela = render(<Sliders />)
  await userEvent.click(await botao('Aceleração, CPU: 49'))
  expect(await screen.findByText('1 de 99 conferidos')).toBeInTheDocument()
  tela.unmount()
  render(<Sliders />)
  expect(await botao('Aceleração, CPU: 49')).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Aceleração, usuário: 49' })).toHaveAttribute('aria-pressed', 'false')
  await userEvent.click(screen.getByRole('button', { name: 'Limpar marcações' }))
  await userEvent.click(screen.getByRole('button', { name: 'Confirmar limpeza' }))
  expect(await screen.findByText('0 de 99 conferidos')).toBeInTheDocument()
})

test('copia um conjunto, ajusta e salva a versão, sem a pôr em uso', async () => {
  render(<Sliders />)
  await userEvent.click(await botao('Aceleração, usuário: 49'))
  await userEvent.click(await botao('Aceleração, CPU: 49'))
  await userEvent.click(screen.getByRole('button', { name: 'Copiar e ajustar' }))
  const painel = screen.getByRole('dialog')
  const campo = within(painel).getByLabelText('Aceleração, usuário')
  await userEvent.clear(campo)
  await userEvent.type(campo, '101')
  await userEvent.click(within(painel).getByRole('button', { name: 'Salvar versão' }))
  expect(within(painel).getByRole('alert')).toHaveTextContent('de 0 a 100')
  expect(await repos.sliders.listar()).toHaveLength(0)

  await userEvent.clear(campo)
  await userEvent.type(campo, '47')
  await userEvent.click(within(painel).getByRole('button', { name: 'Salvar versão' }))
  expect(await botao('Aceleração, usuário: 47')).toHaveAttribute('aria-pressed', 'false')
  // O que não mudou continua conferido.
  expect(screen.getByRole('button', { name: 'Aceleração, CPU: 49' })).toHaveAttribute('aria-pressed', 'true')
  const [versao] = await repos.sliders.listar()
  expect(versao).toMatchObject({ conjuntoId: 'v5-classe-mundial', ativa: false, minutosPorTempo: 6 })
  expect(versao!.valores.acceleration).toEqual({ usuario: 47, cpu: 49 })
})

async function versaoUsadaEmCincoJogos() {
  const tela = render(<Sliders />)
  await userEvent.click(await botao('Copiar e ajustar'))
  await userEvent.click(screen.getByRole('button', { name: 'Salvar versão' }))
  await userEvent.click(await botao('Usar nos jogos'))
  await screen.findByText(/Em uso nos jogos/)
  const [versao] = await repos.sliders.listar()
  await repos.partidas.salvar([1, 2, 3, 4, 5].map((i) => vitoria(i, versao!.id)))
  return { tela, versao: versao! }
}

test('a sugestão é apresentada como hipótese e só muda depois de confirmada, numa versão nova', async () => {
  const { versao } = await versaoUsadaEmCincoJogos()
  expect(await screen.findByText(/hipótese/)).toBeInTheDocument()
  expect(screen.getByText(/de 55 para 58/)).toBeInTheDocument()
  expect(await repos.sliders.listar()).toHaveLength(1)

  await userEvent.click(screen.getByRole('button', { name: 'Aplicar sugestão' }))
  expect(await botao('Erro de passe rasteiro, usuário: 58')).toBeInTheDocument()
  const versoes = await repos.sliders.listar()
  expect(versoes).toHaveLength(2)
  expect(versoes.filter((v) => v.ativa)).toHaveLength(1)
  // A versão usada nos jogos fica como estava.
  expect(versoes.find((v) => v.id === versao.id)!.valores.normalGroundPassError!.usuario).toBe(55)
  expect(screen.queryByRole('button', { name: 'Aplicar sugestão' })).not.toBeInTheDocument()
})

test('ajustar uma versão já usada em jogos cria outra', async () => {
  await versaoUsadaEmCincoJogos()
  await userEvent.click(screen.getByRole('button', { name: 'Ajustar valores' }))
  expect(await screen.findByText(/já foi usada em jogos/)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Salvar versão' }))
  expect(await repos.sliders.listar()).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'Ajustar valores' }))
  const campo = screen.getByLabelText('Marcação, CPU')
  await userEvent.clear(campo)
  await userEvent.type(campo, '55')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar versão' }))
  expect(await botao('Marcação, CPU: 55')).toBeInTheDocument()
  const nomes = (await repos.sliders.listar()).map((v) => v.nome).sort()
  expect(nomes).toEqual(['Meu V5 Classe Mundial', 'Meu V5 Classe Mundial 2'])
})

test('usar um conjunto pronto cria a versão uma vez e a reaproveita depois', async () => {
  render(<Sliders />)
  expect(await screen.findByText('Nenhuma versão está em uso nos jogos.')).toBeInTheDocument()
  await userEvent.click(await botao('Aceleração, CPU: 49'))
  await userEvent.dblClick(screen.getByRole('button', { name: 'Usar nos jogos' }))
  expect(await screen.findByText(/Em uso nos jogos/)).toHaveTextContent('V5 Classe Mundial')
  expect(await botao('Aceleração, CPU: 49')).toHaveAttribute('aria-pressed', 'true')
  expect(await repos.sliders.listar()).toHaveLength(1)

  const lista = screen.getByLabelText('Lista a conferir')
  await userEvent.selectOptions(lista, 'v5-lendario')
  await userEvent.click(screen.getByRole('button', { name: 'Usar nos jogos' }))
  await vi.waitFor(async () => expect(await repos.sliders.listar()).toHaveLength(2))
  await userEvent.selectOptions(lista, 'v5-classe-mundial')
  await userEvent.click(screen.getByRole('button', { name: 'Usar nos jogos' }))
  await vi.waitFor(async () => {
    const versoes = await repos.sliders.listar()
    expect(versoes).toHaveLength(2)
    expect(versoes.filter((v) => v.ativa).map((v) => v.nome)).toEqual(['V5 Classe Mundial'])
  })
})

test('enviar o editor duas vezes grava uma versão só', async () => {
  render(<Sliders />)
  await userEvent.click(await botao('Copiar e ajustar'))
  await userEvent.dblClick(screen.getByRole('button', { name: 'Salvar versão' }))
  await botao('Ajustar valores')
  expect(await repos.sliders.listar()).toHaveLength(1)
})

test('fechar o editor com valores alterados pergunta antes de descartar', async () => {
  render(<Sliders />)
  await userEvent.click(await botao('Copiar e ajustar'))
  await userEvent.keyboard('{Escape}')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  await userEvent.click(await botao('Copiar e ajustar'))
  const painel = screen.getByRole('dialog')
  expect(within(painel).getByRole('heading', { name: 'Finalização' })).toBeInTheDocument()
  await userEvent.type(within(painel).getByLabelText('Marcação, CPU'), '{Backspace}1')
  await userEvent.keyboard('{Escape}')
  expect(within(painel).getByRole('alert')).toHaveTextContent('Descartar')
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  await userEvent.click(within(painel).getByRole('button', { name: 'Continuar editando' }))
  expect(within(painel).getByLabelText('Marcação, CPU')).toHaveValue('61')
  await userEvent.click(painel.parentElement!)
  await userEvent.click(within(painel).getByRole('button', { name: 'Descartar mudanças' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(await repos.sliders.listar()).toHaveLength(0)
})

test('a Temporada mostra só a versão em uso, a sugestão e o caminho para a lista', async () => {
  const { tela } = await versaoUsadaEmCincoJogos()
  tela.unmount()
  render(<Temporada registrar={() => {}} />)
  expect(await screen.findByText(/Em uso nos jogos/)).toHaveTextContent('Meu V5 Classe Mundial')
  expect(screen.getByText('Normal Ground Pass Error')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Aplicar sugestão' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Velocidade de pique/ })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Abrir a lista de sliders' })).toHaveAttribute('href', '#/temporada/sliders')
})

test('a subpágina mostra a lista completa', async () => {
  window.location.hash = '#/temporada/sliders'
  render(<Temporada registrar={() => {}} />)
  expect(await botao('Velocidade de pique, usuário: 36')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Voltar à Temporada' })).toHaveAttribute('href', '#/temporada')
})
