import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { gerarCarreiraFicticia, montarArquivo } from '../../../scripts/gerar-ficticio.mjs'
import { ATRIBUTOS } from '../../contrato/arquivoSave'
import { exportar, registrosComProblema } from '../../dados/backup'
import { partida } from '../../dados/backup.test-util'
import { db } from '../../dados/banco'
import { chaveJogador, novoRegistro, type Foto, type Jogador, type Partida } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { registrarTransferencia } from '../../dados/transferencias'
import type { Jogado } from '../../dominio/mar'
import { atalhoRLigado } from '../../estrutura/atalhoR'
import { autoresDosGols } from './dadosHoje'
import { Hoje } from './Hoje'

afterEach(() => vi.restoreAllMocks())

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

const tabela = (jogos: number, data = '2026-12-01') => repos.classificacoes.salvar({
  ...novoRegistro('jogo', 'importada'), data, temporadaId: 't1',
  linhas: [{ clubeId: 260, clube: 'CD Tenerife', posicao: 6, jogos, vitorias: 9, empates: 4, derrotas: 7, golsPro: 25, golsContra: 20, pontos: 31 }],
})
const temporada = () => repos.temporadas.salvar({
  ...novoRegistro('jogo', 'importada'), id: 't1', inicio: '2026-07-01', fim: null, encerrada: false, resumo: null,
  posicaoDigitada: null, verbaTransferencias: null,
})
const numero = (nome: string) => screen.getByText(nome).parentElement!

test('com a tabela, os pontos são os dela, e os jogos sem placar não viram rodadas que faltam', async () => {
  await temporada()
  await tabela(20)
  await repos.partidas.salvar(['1', '2', '3', '4', '5'].map((id) => jogo(id, { data: `2026-09-0${id}` })))
  render(<Hoje registrar={() => {}} />)
  await screen.findByText('15 jogos já disputados sem placar conhecido')
  expect(numero('Pontos')).toHaveTextContent('31')
  expect(numero('Posição')).toHaveTextContent('6º')
  expect(screen.getByText(/Faltam 22 rodadas/)).toBeInTheDocument()
  expect(screen.queryByText(/Tabela de/)).not.toBeInTheDocument()
  expect(screen.queryByText('Pontos só dos jogos registrados.')).not.toBeInTheDocument()
})

test('com a tabela e nenhum jogo lido, mostra posição e pontos e diz o que falta', async () => {
  await temporada()
  await tabela(20)
  render(<Hoje registrar={() => {}} />)
  expect(await screen.findByText('22 rodadas pela frente. Os jogos já disputados estão sem placar conhecido.')).toBeInTheDocument()
  expect(screen.getByText('20 jogos já disputados sem placar conhecido')).toBeInTheDocument()
  expect(numero('Pontos')).toHaveTextContent('31')
  expect(numero('Posição')).toHaveTextContent('6º')
})

test('a tabela de antes do primeiro jogo não zera os pontos dos jogos registrados', async () => {
  await temporada()
  await tabela(0, '2026-07-01')
  await repos.partidas.salvar([jogo('1', { data: '2026-08-15' })])
  render(<Hoje registrar={() => {}} />)
  await screen.findByText('Pontos só dos jogos registrados.')
  expect(numero('Pontos')).not.toHaveTextContent('31')
  expect(numero('Posição')).not.toHaveTextContent('6º')
})

test('diz de quando é a tabela quando há jogo da liga depois dela', async () => {
  await temporada()
  await tabela(1, '2026-08-20')
  await repos.partidas.salvar([jogo('1', { data: '2026-08-15' }), jogo('2', { data: '2026-08-27' })])
  render(<Hoje registrar={() => {}} />)
  expect(await screen.findByText(/Tabela de 20 de agosto/)).toBeInTheDocument()
})

test('sem a tabela, os pontos vêm dos jogos registrados e isso é dito', async () => {
  await repos.partidas.salvar([jogo('1', { golsPro: 2, golsContra: 0 }), jogo('2', { golsPro: 1, golsContra: 1 })])
  render(<Hoje registrar={() => {}} />)
  expect(await screen.findByText('Pontos só dos jogos registrados.')).toBeInTheDocument()
  expect(numero('Pontos')).toHaveTextContent('4')
})

test('um jogo sem data deixa de ser o último quando outro, com data, é registrado depois', async () => {
  await repos.partidas.salvar([jogo('1', { data: null, adversario: 'Sem Data' }), jogo('2', { data: '2026-08-22', adversario: 'Com Data' })])
  render(<Hoje registrar={() => {}} />)
  expect(within(await screen.findByRole('region', { name: 'Último jogo' })).getByText('Com Data')).toBeInTheDocument()
})

test('o time B do rival não é o clássico', async () => {
  await repos.partidas.salvar(jogo('1', { adversario: 'Las Palmas Atlético', golsPro: null, golsContra: null }))
  render(<Hoje registrar={() => {}} />)
  await screen.findByText('Las Palmas Atlético')
  expect(screen.queryByText(/clássico/)).not.toBeInTheDocument()
})

test('para resolver põe a sucessão antes, mostra três, com atalho para a posição, e conta o resto', async () => {
  const jogador = (id: number, nome: string, posicao: string, nascimento: string) => ({
    ...novoRegistro('jogo', 'importada'), id: chaveJogador(id, nascimento), jogadorId: id, noElenco: true, numero: null, nomeCorrigido: null,
    jogador: {
      id, nome, nascimento, posicoes: [posicao], overall: 70, potencial: 70, contratoAte: 2030, donoId: null,
      atributos: Object.fromEntries(ATRIBUTOS.map((a) => [a, 70])),
    },
  }) as unknown as Jogador
  await repos.jogadores.salvar([jogador(1, 'Bento Falcão', 'ST', '1988-01-01'), jogador(2, 'Caio Serra', 'GK', '2000-01-01')])
  await repos.taticas.salvar({
    ...novoRegistro('jogo', 'manual'), id: 'tatica:4-4-2', nome: '4-4-2', formacao: '4-4-2', titulares: { 'ata-e': 1, gol: 2 }, ativa: true,
  })
  render(<Hoje registrar={() => {}} />)
  const lista = within((await screen.findByRole('link', { name: 'Sucessor de Falcão' })).closest('ul')!)
  const links = lista.getAllByRole('link')
  expect(links).toHaveLength(3)
  expect(links[0]).toHaveTextContent('Sucessor de Falcão')
  expect(links[0]).toHaveAttribute('href', '#/elenco?posicao=ata-e')
  expect(screen.getByRole('link', { name: /^Ver mais \d+ no Elenco$/ })).toHaveAttribute('href', '#/elenco')
})

test('falha ao ler os dados aparece na página', async () => {
  vi.spyOn(repos.classificacoes, 'listar').mockRejectedValue(new Error('o navegador bloqueou'))
  render(<Hoje registrar={() => {}} />)
  expect(await screen.findByRole('alert')).toHaveTextContent('Não foi possível ler os seus dados: o navegador bloqueou')
})

// Como no navegador: o clique abre a escolha do arquivo, e o foco continua no botão.
async function escolher(botao: string, rotulo: string, arquivo: File) {
  await userEvent.click(await screen.findByRole('button', { name: botao }))
  expect(screen.getByRole('button', { name: botao })).toHaveFocus()
  fireEvent.change(screen.getByLabelText(rotulo), { target: { files: [arquivo] } })
  return within(await screen.findByRole('dialog'))
}
const save = () => new File(
  [new Uint8Array(montarArquivo(gerarCarreiraFicticia({ dataCarreira: '2026-08-15', partidas: 2 })))], 'tenerife-x.json.gz',
)

test('cancelar a importação, ou apertar Esc, devolve o foco ao botão', async () => {
  render(<Hoje registrar={() => {}} />)
  const painel = await escolher('Importar save', 'Arquivo do save', save())
  await userEvent.click(painel.getByRole('button', { name: 'Cancelar' }))
  expect(screen.getByRole('button', { name: 'Importar save' })).toHaveFocus()
  await escolher('Importar save', 'Arquivo do save', save())
  await userEvent.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Importar save' })).toHaveFocus()
})

test('a primeira importação leva o foco ao começo da página; as seguintes, ao botão', async () => {
  render(<Hoje registrar={() => {}} />)
  let painel = await escolher('Importar save', 'Arquivo do save', save())
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Hoje' })).toHaveFocus())
  await screen.findByRole('heading', { name: 'Atualizar com o save' })
  painel = await escolher('Importar save', 'Arquivo do save', save())
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'Importar save' })).toHaveFocus()
})

test('restaurar um backup devolve o foco ao botão', async () => {
  await repos.partidas.salvar(jogo('1'))
  const copia = new File([await (await exportar()).text()], 'tenerife-backup.json')
  render(<Hoje registrar={() => {}} />)
  const painel = await escolher('Restaurar backup', 'Arquivo de backup', copia)
  await userEvent.click(painel.getByRole('button', { name: 'Substituir os dados' }))
  expect(await screen.findByText(/Backup restaurado/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Restaurar backup' })).toHaveFocus()
})

test('jogo da liga sem data registrado depois da tabela também avisa de quando ela é', async () => {
  await temporada()
  await tabela(1, '2026-08-20')
  await repos.partidas.salvar([jogo('1', { data: null, criadoEm: '2999-01-01T00:00:00.000Z' })])
  render(<Hoje registrar={() => {}} />)
  expect(await screen.findByText(/Tabela de 20 de agosto/)).toBeInTheDocument()
})

test('uma rodada pela frente, no singular', async () => {
  await temporada()
  await tabela(41)
  render(<Hoje registrar={() => {}} />)
  expect(await screen.findByText(/^1 rodada pela frente\./)).toBeInTheDocument()
})

test('o nome do treinador é guardado, e vazio volta a ser ninguém', async () => {
  render(<Hoje registrar={() => {}} />)
  const campo = await screen.findByLabelText('Nome do treinador')
  await userEvent.type(campo, '  Vera Solvino {Enter}')
  expect(await screen.findByText('Nome salvo.')).toBeInTheDocument()
  expect((await repos.preferencias.obter('treinador'))!.valor).toBe('Vera Solvino')
  expect(await registrosComProblema()).toEqual([])
  await userEvent.clear(campo)
  await userEvent.click(screen.getByRole('button', { name: 'Salvar nome' }))
  await waitFor(async () => expect(await repos.preferencias.obter('treinador')).toBeUndefined())
})

test('se o navegador não deixa salvar, o atalho desliga nesta visita e a tela diz', async () => {
  const gravar = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new DOMException('cheio', 'QuotaExceededError')
  })
  render(<Hoje registrar={() => {}} />)
  const desligar = await screen.findByRole('checkbox', { name: 'Desligar atalho R' })
  await userEvent.click(desligar)
  expect(desligar).toBeChecked()
  expect(atalhoRLigado()).toBe(false)
  expect(screen.getByRole('alert')).toHaveTextContent('vale até você fechar a página')
  gravar.mockRestore()
  await userEvent.click(desligar)
  expect(atalhoRLigado()).toBe(true)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('a verba desconta o que foi comprado depois do save, avisa que é estimativa e diz o que falta', async () => {
  await temporada()
  await repos.temporadas.salvar({ ...(await repos.temporadas.listar())[0]!, verbaTransferencias: 1_400_000 })
  await repos.importacoes.salvar({
    ...novoRegistro('jogo', 'importada'), dataCarreira: '2026-07-01', geradoEm: '', sha256: 'a', temporadaId: 't1', descartados: 0,
    incompletos: [], jogosNaoLidos: [], estatisticasLidas: true, cedidos: [], avisos: [], verba: 1_400_000,
  })
  const { unmount } = render(<Hoje registrar={() => {}} />)
  expect((await screen.findByText('Verba')).parentElement).toHaveTextContent('$ 1,4 mi')
  unmount()

  await new Promise((pronto) => setTimeout(pronto, 5))
  const compra = {
    jogadorId: 0, nome: 'Dino', sentido: 'entrada', tipo: 'compra', salario: null, clube: null, data: '2026-07-01',
    temporadaId: 't1', janela: 'verao', justificativa: null,
  } as const
  await registrarTransferencia({ ...novoRegistro('jogo', 'manual'), ...compra, valor: 500_000 })
  await registrarTransferencia({ ...novoRegistro('jogo', 'manual'), ...compra, nome: 'Outro', valor: null })
  render(<Hoje registrar={() => {}} />)
  expect((await screen.findByText('Verba estimada')).parentElement).toHaveTextContent('$ 900 mil')
  expect(screen.getByText(/Verba do save de 1º de julho com o que você registrou depois\. Falta o valor de um negócio\./)).toBeInTheDocument()
})
