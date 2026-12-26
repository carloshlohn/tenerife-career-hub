import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { gerarCarreiraFicticia, montarArquivo } from '../../../scripts/gerar-ficticio.mjs'
import { partida } from '../../dados/backup.test-util'
import { db } from '../../dados/banco'
import { chaveJogador, novoRegistro, type Foto, type Jogador, type Partida } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import type { Jogado } from '../../dominio/mar'
import { autoresDosGols } from './dadosHoje'
import { Hoje } from './Hoje'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const jogo = (id: string, mudancas: Partial<Partida> = {}): Partida => ({
  ...partida(id, `2026-08-0${id}T00:00:00.000Z`), chaveSave: null, atuacoes: [], gols: [], ...mudancas,
})
const regiao = (nome: string) => within(screen.getByRole('heading', { level: 2, name: nome }).parentElement!)

test('no primeiro dia, anuncia a temporada e mostra os três caminhos para começar', async () => {
  render(<Hoje registrar={() => {}} />)
  expect(await screen.findByText('2026/27')).toBeInTheDocument()
  expect(screen.getByText('1º de julho, começo da temporada')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Hoje' })).toBeInTheDocument()
  for (const nome of ['Traga o seu save', 'Ou comece à mão', 'Já tem um backup?']) expect(regiao(nome)).toBeTruthy()
  expect(screen.queryByText('Posição')).not.toBeInTheDocument()
})

test('mostra o último placar, o próximo jogo e abre um jogo pela linha do mar', async () => {
  await repos.partidas.salvar([
    jogo('1', { data: '2026-08-15', adversario: 'CD Marejada', golsPro: 2, golsContra: 0 }),
    jogo('2', { data: '2026-08-22', adversario: 'UD Ventisca', mando: 'fora', golsPro: 1, golsContra: 1 }),
    jogo('3', { data: '2026-08-26', adversario: 'Cumbre CF', tipo: 'copa', competicao: 'Copa Inventada', golsPro: 0, golsContra: 3 }),
    jogo('4', { data: '2026-09-05', adversario: 'UD Las Palmas', mando: 'fora', golsPro: null, golsContra: null }),
  ])
  render(<Hoje registrar={() => {}} />)
  const ultimo = within(await screen.findByRole('region', { name: 'Último jogo' }))
  expect(ultimo.getByText('Quarta-feira, 26 de agosto, em casa, Copa Inventada')).toBeInTheDocument()
  expect(ultimo.getByText('Cumbre CF').parentElement).toHaveTextContent('Cumbre CF 3')
  expect(screen.getByText('Pontos').parentElement).toHaveTextContent('4')
  expect(screen.getByText('Posição').parentElement).toHaveTextContent('não informado')
  expect(regiao('Próximo jogo').getByText(/fora, sábado, 5 de setembro\. É o clássico\./)).toBeInTheDocument()

  // A copa não entra na linha da liga.
  await userEvent.click(screen.getByRole('button', { name: /^Jogo 2: empate/ }))
  const painel = within(screen.getByRole('dialog', { name: 'Empate' }))
  expect(painel.getByText('UD Ventisca')).toBeInTheDocument()
  expect(painel.getByText('Sábado, 22 de agosto')).toBeInTheDocument()
})

test('importar o primeiro save preenche a página e mantém o aviso', async () => {
  const arquivo = new File(
    [new Uint8Array(montarArquivo(gerarCarreiraFicticia({ dataCarreira: '2026-08-15', partidas: 2 })))],
    'tenerife-x.json.gz',
  )
  render(<Hoje registrar={() => {}} />)
  await userEvent.upload(await screen.findByLabelText('Arquivo do save'), arquivo)
  await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Importar' }))
  expect(await screen.findByRole('heading', { name: 'Atualizar com o save' })).toBeInTheDocument()
  expect(await screen.findByText('Save de 15/08/2026 importado.')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Último jogo' })).toBeInTheDocument()
})

test('quem subiu mostra a alta e leva ao jogador', async () => {
  const chave = chaveJogador(5, '2004-01-01')
  const dados = { id: 5, nome: 'Bento Falcão', nascimento: '2004-01-01', overall: 64, potencial: 75, posicoes: ['ST'], atributos: {} }
  const foto = (data: string, overall: number) =>
    ({ ...novoRegistro('jogo', 'importada'), data, temporadaId: 't1', jogadorId: 5, jogadorChave: chave, jogador: { ...dados, overall } }) as unknown as Foto
  await repos.fotos.salvar([foto('2026-07-01', 64), foto('2026-10-01', 67)])
  await repos.jogadores.salvar({ ...novoRegistro('jogo', 'importada'), id: chave, jogadorId: 5, jogador: { ...dados, overall: 67 } as never, noElenco: true, numero: null, nomeCorrigido: null } as Jogador)
  await repos.partidas.salvar(jogo('1'))
  render(<Hoje registrar={() => {}} />)
  const link = await screen.findByRole('link', { name: 'Bento Falcão' })
  expect(link).toHaveAttribute('href', `#/elenco/${chave}`)
  expect(link.parentElement).toHaveTextContent('overall de 64para 67')
})

test('os autores dos gols vêm das atuações ou do que foi digitado, e o que falta é dito', () => {
  const nomes = new Map([['7:2000-01-01', 'Prado']])
  const doSave = partida('1', '') as Jogado
  expect(autoresDosGols({ ...doSave, golsPro: 3 }, nomes)).toBe('Prado e mais 2 sem autor conhecido')
  const digitado = { ...doSave, atuacoes: [], golsPro: 1 }
  expect(autoresDosGols(digitado, nomes)).toBe("Prado 10'")
  expect(autoresDosGols({ ...digitado, gols: [] }, nomes)).toBeNull()
})
