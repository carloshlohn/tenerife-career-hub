import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from '../../App'
import { registrosComProblema } from '../../dados/backup'
import { db } from '../../dados/banco'
import { chaveJogador, novoRegistro, type Atuacao, type Classificacao, type Partida } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { jogador } from '../../dominio/fabrica.test-util'
import { temporadaNova } from '../../dominio/temporada'

const T = 'temporada:2026-07-01'
const abel = jogador(1, { nome: 'Abel Prado', posicoes: ['ST'], nascimento: '2006-01-01' })
const bruno = jogador(2, { nome: 'Bruno Sales', posicoes: ['CB'], nascimento: '1990-01-01' })
const caio = jogador(3, { nome: 'Caio Fontes', posicoes: ['CM'] })
const davi = jogador(4, { nome: 'Davi Rocha', posicoes: ['GK'] })
const chave = (j: typeof abel) => chaveJogador(j.id, j.nascimento)

const atuacao = (j: typeof abel, dados: Partial<Atuacao> = {}): Atuacao => ({
  jogadorId: j.id, jogadorChave: chave(j), minutos: 90, gols: 0, assistencias: 0, semSofrerGol: false, nota: 7, notaExata: true,
  posicao: null, ...dados,
})
const jogo = (id: string, golsPro: number, golsContra: number, dados: Partial<Partida> = {}): Partida => ({
  ...novoRegistro('jogo', 'importada'), id, chaveSave: id, atuacoes: [], atuacoesCompletas: true, temporadaId: T, adversario: 'CD Marejada',
  mando: 'casa', competicao: 'Segunda Divisão', tipo: 'liga', data: '2026-09-05', rodada: null, golsPro, golsContra, escalacao: null,
  gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, rascunho: false, ...dados,
})
const amistoso = () => jogo('a', 5, 0, {
  tipo: 'amistoso', competicao: 'Amistoso', data: '2026-07-20',
  atuacoes: [atuacao(abel, { gols: 4, minutos: 45, nota: 9.5 }), atuacao(davi, { semSofrerGol: true, nota: 8 })],
})
const daLiga = () => [
  jogo('b', 3, 1, { atuacoes: [atuacao(abel, { gols: 1 }), atuacao(bruno, { assistencias: 2, nota: 8 }), atuacao(davi, { gols: 0, nota: 6 })] }),
  jogo('c', 0, 2, { data: '2026-09-12', mando: 'fora', adversario: 'Portela', atuacoes: [atuacao(bruno, { nota: 5 }), atuacao(davi, { nota: 6 })] }),
]

beforeEach(async () => {
  await db.delete()
  await db.open()
  window.location.hash = '#/estatisticas'
  await repos.temporadas.salvar(temporadaNova('2026-07-01'))
  await repos.jogadores.salvar([abel, bruno, caio, davi].map((j) => ({
    ...novoRegistro('jogo', 'importada'), id: chave(j), jogadorId: j.id, jogador: j, noElenco: j !== bruno, nomeCorrigido: null, numero: null,
  })))
  await repos.importacoes.salvar({
    ...novoRegistro('jogo', 'importada'), dataCarreira: '2026-10-01', geradoEm: '', sha256: '', temporadaId: T, descartados: 0,
    incompletos: [], jogosNaoLidos: [], estatisticasLidas: true, cedidos: [], avisos: [],
  })
})

const tabela = () => screen.findByRole('table', { name: 'Números dos jogadores' })
const nomes = async () => within(await tabela()).getAllByRole('rowheader').map((c) => c.textContent)
const celulas = async (nome: RegExp) =>
  within(within(await tabela()).getByRole('row', { name: nome })).getAllByRole('cell').map((c) => c.textContent)
const destaque = async (nome: string) => (await screen.findByText(nome, { selector: 'dt' })).closest('div')!

test('sem jogo nenhum, pede para importar um save novo', async () => {
  render(<App />)
  expect(await screen.findByText('Nenhum jogo nesta temporada')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Importar o save' })).toHaveAttribute('href', '#/hoje')
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
})

test('só com amistosos, mostra os amistosos e diz isso; com o primeiro jogo oficial, passa aos oficiais', async () => {
  await repos.partidas.salvar(amistoso())
  render(<App />)
  expect(await screen.findByText(/Ainda não há jogo oficial/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Amistosos' })).toHaveAttribute('aria-pressed', 'true')
  expect(await destaque('Artilheiro')).toHaveTextContent('Abel Prado4 gols')
  await repos.partidas.salvar(daLiga())
  await waitFor(() => expect(screen.getByRole('button', { name: 'Oficiais' })).toHaveAttribute('aria-pressed', 'true'))
  expect(screen.queryByText(/Ainda não há jogo oficial/)).not.toBeInTheDocument()
  expect(await destaque('Artilheiro')).toHaveTextContent('Abel Prado1 gol')
})

test('a tabela: números, quem não jogou no fim em qualquer ordem, quem saiu marcado, e a linha abre a ficha', async () => {
  await repos.partidas.salvar([amistoso(), ...daLiga()])
  render(<App />)
  // Jogos, minutos, gols, assistências, G+A, por 90, nota, melhor nota, sem sofrer gol.
  expect((await celulas(/^Bruno Sales/)).slice(1)).toEqual(['2', '180', '0', '2', '2', '1,00', '6,5', '8,0', '0'])
  expect((await celulas(/^Abel Prado/)).at(-1)).toBe('–não se aplica')
  expect((await celulas(/^Caio Fontes/))[1]).toBe('não jogou')
  expect(await nomes()).toEqual(expect.arrayContaining(['Bruno Sales saiu']))
  expect((await nomes()).at(-1)).toBe('Caio Fontes')
  await userEvent.click(within(await tabela()).getByRole('button', { name: 'Jogador' }))
  expect(await nomes()).toEqual(['Abel Prado', 'Bruno Sales saiu', 'Davi Rocha', 'Caio Fontes'])

  await userEvent.selectOptions(screen.getByLabelText('Posição'), 'Defesa')
  expect(await nomes()).toEqual(['Bruno Sales saiu'])
  await userEvent.selectOptions(screen.getByLabelText('Posição'), 'Atacante')
  expect(await nomes()).toEqual(['Abel Prado'])
  await userEvent.click(within(await tabela()).getByRole('button', { name: 'Abel Prado' }))
  expect(await screen.findByRole('heading', { level: 1, name: 'Abel Prado' })).toBeInTheDocument()
})

test('todos os jogos somam oficiais e amistosos', async () => {
  await repos.partidas.salvar([amistoso(), ...daLiga()])
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Todos' }))
  expect(await destaque('Artilheiro')).toHaveTextContent('Abel Prado5 gols')
  expect(await destaque('Maior nota média')).toHaveTextContent('mínimo de 2 jogos')
  expect(await destaque('Mais minutos')).toHaveTextContent('Davi Rocha270 minutos')
})

test('quando pode faltar jogo, o total é parcial e quem não aparece é "não informado"', async () => {
  await repos.partidas.salvar(daLiga())
  const [importacao] = await repos.importacoes.listar()
  await repos.importacoes.salvar({ ...importacao!, jogosNaoLidos: [{ data: '2026-09-20', tipo: 'liga' }] })
  render(<App />)
  expect((await celulas(/^Abel Prado/))[1]).toBe('1 parcial')
  expect((await celulas(/^Caio Fontes/))[1]).toBe('não informado')
})

test('Time: resumo, desempenho, divisão dos gols, posição e idade, sem pedir nada ao usuário', async () => {
  await repos.partidas.salvar([amistoso(), ...daLiga()])
  render(<App />)
  await userEvent.click(await screen.findByRole('link', { name: 'Time' }))
  expect(await destaque('Vitórias, empates e derrotas')).toHaveTextContent('1–0–1')
  expect(await destaque('Aproveitamento')).toHaveTextContent('50%')
  expect(await destaque('Gols por jogo')).toHaveTextContent('1,5')
  expect(await destaque('Maior vitória')).toHaveTextContent('3 a 1 contra CD Marejada')
  expect(await destaque('Sequência atual')).toHaveTextContent('1 derrota')

  const linha = (nome: string, quem: string | RegExp) =>
    within(within(screen.getByRole('table', { name: nome })).getByRole('row', { name: quem })).getAllByRole('cell').map((c) => c.textContent)
  expect(linha('Desempenho', /^Em casa/)).toEqual(['1', '1–0–0', '3', '1', '100%'])
  expect(linha('Desempenho', /^Segunda Divisão/)).toEqual(['2', '1–0–1', '3', '3', '50%'])
  expect(linha('Participação nos gols', /^Bruno Sales/)).toEqual(['0', '2', '67%'])
  expect(linha('Participação nos gols', /^Sem autor no save/)[0]).toBe('2')
  expect(linha('Por posição', /^Zagueiro/)).toEqual(['1', '180', '0', '6,5'])
  expect(linha('Por idade', /^Até 21/)).toEqual(['1', '90', '20%', '1'])
  expect(screen.getByText(/O jogo não grava no save a posse de bola/)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /registrar (os )?números|completar/i })).not.toBeInTheDocument()
  expect(await registrosComProblema()).toEqual([])
})

test('Time: contra a liga só depois da estreia nela', async () => {
  await repos.partidas.salvar(daLiga())
  const linha = (clubeId: number, jogos: number, golsPro: number, golsContra: number) =>
    ({ clubeId, clube: `Clube ${clubeId}`, posicao: 1, jogos, vitorias: 0, empates: 0, derrotas: 0, golsPro, golsContra, pontos: 0 })
  const classificacao: Classificacao = {
    ...novoRegistro('jogo', 'importada'), id: 'x', data: '2026-09-13', temporadaId: T, linhas: [linha(260, 0, 0, 0), linha(1, 1, 1, 0)],
  }
  await repos.classificacoes.salvar(classificacao)
  window.location.hash = '#/estatisticas/time'
  render(<App />)
  await screen.findByRole('heading', { name: 'Jogo a jogo' })
  expect(screen.queryByRole('heading', { name: 'Contra a liga' })).not.toBeInTheDocument()
  await repos.classificacoes.salvar({ ...classificacao, linhas: [linha(260, 2, 3, 3), linha(1, 2, 5, 1)] })
  const quadro = await screen.findByRole('table', { name: 'Contra a liga' })
  expect(within(quadro).getByRole('row', { name: /^Gols feitos/ })).toHaveTextContent('Gols feitos por jogo1,52,02º de 2')
})

test('o gráfico lê cada jogo com o teclado e tem a tabela equivalente', async () => {
  await repos.partidas.salvar(daLiga())
  window.location.hash = '#/estatisticas/time'
  render(<App />)
  const grafico = await screen.findByRole('slider', { name: /Gols e nota/ })
  grafico.focus()
  await userEvent.keyboard('{Home}')
  expect(grafico).toHaveAttribute('aria-valuetext', '05/09/2026, CD Marejada em casa: Tenerife 3, adversário 1, nota 7,0')
  const emTabela = within(screen.getByRole('table', { name: 'Gols e nota em cada jogo', hidden: true }))
  expect(emTabela.getByRole('link', { name: 'Portela', hidden: true })).toHaveAttribute('href', '#/temporada/jogo/c')
})
