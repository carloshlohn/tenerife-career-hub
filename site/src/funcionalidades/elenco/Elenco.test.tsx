import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test, vi } from 'vitest'
import type { JogadorSave } from '../../contrato/arquivoSave'
import { db } from '../../dados/banco'
import { obterPesos } from '../../dados/preferencias'
import { repos } from '../../dados/repositorios'
import { CHAVE, gravarCarreira, partida } from './carreira.test-util'
import { Cadastro } from './Cadastro'
import { Elenco } from './Elenco'

beforeEach(async () => {
  window.location.hash = '#/elenco'
  await Promise.all(db.tables.map((t) => t.clear()))
})

const abrir = (hash = '#/elenco') => {
  window.location.hash = hash
  render(<main><Elenco registrar={() => {}} /></main>)
}
const abrirJogador = (j: JogadorSave) => abrir(`#/elenco/${j.id}`)
const lista = () => screen.findByRole('table', { name: 'Jogadores do elenco' })
const daPosicao = (elenco: JogadorSave[], posicao: string) => elenco.find((j) => j.posicoes[0] === posicao)!

test('monta e guarda o 4-4-2, troca um titular e passa para outra formação', async () => {
  const elenco = await gravarCarreira()
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Preencher vagas' }))
  await waitFor(() => expect(screen.queryByText('vaga')).not.toBeInTheDocument())

  await userEvent.click(screen.getByRole('button', { name: /^Goleiro/ }))
  const opcoes = await screen.findByRole('table', { name: 'Opções para Goleiro' })
  expect(within(opcoes).getAllByRole('row')).toHaveLength(4)
  expect(screen.getByRole('link', { name: 'Buscar substituto' })).toHaveAttribute('href', '#/mercado?posicao=GK')
  const [outro] = within(opcoes).getAllByRole('button', { name: /^Escalar/ })
  const nome = outro!.getAttribute('aria-label')!.replace('Escalar ', '')
  await userEvent.click(outro!)
  expect(await screen.findByText(nome, { selector: 'p strong' })).toBeInTheDocument()

  await userEvent.selectOptions(screen.getByLabelText('Trocar formação'), '4-3-3')
  expect(await screen.findByRole('list', { name: 'Formação 4-3-3' })).toBeInTheDocument()
  const taticas = await repos.taticas.listar()
  expect(taticas.map((t) => [t.formacao, t.ativa]).sort()).toEqual([['4-3-3', true], ['4-4-2', false]])
  const goleiro = elenco.find((j) => j.id === taticas[0]!.titulares.gol)
  expect(goleiro?.nome).toBe(nome)
})

test('jogador sem nome aparece como "Jogador" e o ID, e abre a página dele', async () => {
  const [primeiro] = await gravarCarreira()
  const registro = (await repos.jogadores.obter(CHAVE(primeiro!)))!
  await repos.jogadores.salvar({ ...registro, jogador: { ...registro.jogador, nome: null } })
  abrir()
  await userEvent.click(await within(await lista()).findByRole('button', { name: 'Jogador 900001' }))
  await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: 'Jogador 900001' })).toHaveFocus())
})

test('a lista marca como parcial o total de quem tem jogo não lido', async () => {
  await gravarCarreira({ incompleta: true })
  const { incompletos } = (await repos.importacoes.listar())[0]!
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Ver temporada' }))
  const parciais = within(await lista()).getAllByText('parcial')
  expect(incompletos).toHaveLength(1)
  // Jogos, gols, assistências e nota.
  expect(parciais).toHaveLength(4)
})

test('na pré-temporada, a lista mostra os números dos amistosos e diz isso', async () => {
  const elenco = await gravarCarreira()
  const atacante = daPosicao(elenco, 'ST')
  const [modelo] = (await repos.partidas.listar()).filter((p) => p.atuacoes.length > 0)
  await repos.partidas.remover((await repos.partidas.listar()).map((p) => p.id))
  await repos.classificacoes.remover((await repos.classificacoes.listar()).map((c) => c.id))
  const atuacao = { ...modelo!.atuacoes[0]!, jogadorId: atacante.id, jogadorChave: CHAVE(atacante), gols: 7, assistencias: 5, nota: 8.4 }
  await repos.partidas.salvar({ ...modelo!, tipo: 'amistoso', atuacoesCompletas: true, atuacoes: [atuacao] })
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Ver temporada' }))
  // A lista só desenha as linhas à vista: quem fez gol vai para o topo.
  await userEvent.click(within(await lista()).getByRole('button', { name: /^Gols/ }))
  const linha = await within(await lista()).findByRole('row', { name: new RegExp(atacante.nome!) })
  const celulas = within(linha).getAllByRole('cell').map((c) => c.textContent)
  expect(celulas.slice(-4)).toEqual(['1', '7', '5', '8,4'])
  expect(screen.getByText(/Jogos, gols, assistências e nota dos amistosos/)).toBeInTheDocument()
})

test('uma foto só pede outro save, sem gráfico', async () => {
  const elenco = await gravarCarreira({ saves: 1 })
  abrirJogador(elenco[0]!)
  expect(await screen.findByText('Importe outro save para ver a evolução.')).toBeInTheDocument()
  expect(screen.queryByRole('slider')).not.toBeInTheDocument()
})

test('gráfico: teclado lê cada data, até quatro linhas, valor ausente interrompe a linha e há tabela', async () => {
  const elenco = await gravarCarreira()
  const atacante = daPosicao(elenco, 'ST')
  const doMeio = (await repos.fotos.obter(`${CHAVE(atacante)}:2026-09-05`))!
  await repos.fotos.salvar({
    ...doMeio, jogador: { ...doMeio.jogador, atributos: { ...doMeio.jogador.atributos, finishing: null } },
  })
  abrirJogador(atacante)
  const grafico = await screen.findByRole('slider')
  expect(grafico.querySelectorAll('[data-serie="finishing"] polyline')).toHaveLength(2)
  expect(grafico.querySelectorAll('[data-serie="overall"] polyline')).toHaveLength(1)
  grafico.focus()
  await userEvent.keyboard('{Home}{ArrowRight}{ArrowRight}')
  expect(grafico).toHaveAttribute('aria-valuetext', expect.stringMatching(/^05\/09\/2026: overall \d+, finalização não informado/))

  await userEvent.click(screen.getByRole('button', { name: /^fôlego/ }))
  await userEvent.click(screen.getByRole('button', { name: /^drible/ }))
  expect(grafico.querySelectorAll('[data-serie]')).toHaveLength(4)
  expect(screen.getByRole('button', { name: /^drible/ })).toHaveAttribute('aria-pressed', 'false')

  await userEvent.click(screen.getByRole('button', { name: 'Ver em tabela' }))
  const tabela = within(screen.getByRole('region', { name: 'Evolução em tabela' }))
  expect(tabela.getAllByRole('row')).toHaveLength(6)
  expect(tabela.getByRole('cell', { name: 'não informado' })).toBeInTheDocument()
})

test('números do save e digitados ficam em tabelas separadas', async () => {
  const elenco = await gravarCarreira()
  const atacante = daPosicao(elenco, 'ST')
  await repos.partidas.salvar(partida({
    gols: [{ jogadorId: atacante.id, jogadorChave: CHAVE(atacante), assistenciaId: null, minuto: null }],
  }))
  abrirJogador(atacante)
  const secao = within(await screen.findByRole('region', { name: 'Estatísticas' }))
  const [doSave, digitada] = secao.getAllByRole('table')
  const gols = (await repos.partidas.listar())
    .filter((p) => p.tipo !== 'amistoso')
    .flatMap((p) => p.atuacoes).filter((a) => a.jogadorId === atacante.id).reduce((s, a) => s + a.gols, 0)
  const total = within(doSave!).getByRole('row', { name: /^Total oficial/ })
  expect(within(total).getAllByRole('cell')[2]).toHaveTextContent(String(gols))
  expect(within(digitada!).getAllByRole('cell')[0]).toHaveTextContent('1')
  expect(secao.queryByText('Sem sofrer gol')).not.toBeInTheDocument()
})

test('cadastro: só quatro campos obrigatórios, erro no primeiro que falta, e o resto fica null', async () => {
  const aoSalvar = vi.fn()
  render(<Cadastro aoSalvar={aoSalvar} />)
  await userEvent.click(screen.getByRole('button', { name: 'Salvar jogador' }))
  expect(screen.getByText('Informe o nome.')).toBeInTheDocument()
  await waitFor(() => expect(screen.getByLabelText('Nome')).toHaveFocus())
  await userEvent.type(screen.getByLabelText('Nome'), 'Tomé Barral')
  await userEvent.selectOptions(screen.getByLabelText('Posição'), 'CDM')
  await userEvent.type(screen.getByLabelText('Idade'), '19')
  await userEvent.type(screen.getByLabelText('Overall'), '640')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar jogador' }))
  expect(screen.getByText('Use um número inteiro de 1 a 99.')).toBeInTheDocument()
  expect(aoSalvar).not.toHaveBeenCalled()
  await userEvent.type(screen.getByLabelText('Overall'), '{Backspace}')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar jogador' }))
  await waitFor(() => expect(aoSalvar).toHaveBeenCalled())
  const [salvo] = await repos.jogadores.listar()
  expect(salvo).toMatchObject({
    id: '-1:manual', jogadorId: -1, noElenco: true, numero: null, entrada: 'manual',
    jogador: { idadeInformada: 19, overall: 64, potencial: null, salario: null, contratoAte: null },
  })
  expect(new Set(Object.values(salvo!.jogador.atributos))).toEqual(new Set([null]))
})

test('pesos: salvar muda o encaixe guardado, e restaurar volta aos iniciais', async () => {
  await gravarCarreira()
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Ajustar pesos' }))
  const campo = () => screen.getByLabelText('interceptação')
  await userEvent.clear(campo())
  await userEvent.type(campo(), '40')
  await userEvent.click(screen.getByRole('button', { name: 'Salvar pesos' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect((await obterPesos()).volante.interceptions).toBe(40)
  await userEvent.click(screen.getByRole('button', { name: 'Ajustar pesos' }))
  await waitFor(() => expect(campo()).toHaveValue('40'))
  await userEvent.click(screen.getByRole('button', { name: 'Restaurar pesos' }))
  expect(campo()).toHaveValue('13')
})

test('observação leva à posição', async () => {
  await gravarCarreira()
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Preencher vagas' }))
  await screen.findByText(/^O menor encaixe entre os titulares/)
  const item = screen.getByText(/^O menor encaixe entre os titulares/).closest('li')!
  await userEvent.click(within(item).getByRole('button'))
  await waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
  expect(window.location.hash).toContain('?posicao=')
})
