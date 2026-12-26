// Dado ausente, marca "parcial", foco e seletor de formação nas telas de Elenco.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db } from '../../dados/banco'
import { repos } from '../../dados/repositorios'
import { jogador } from '../../dominio/fabrica.test-util'
import { CHAVE, gravarCarreira, partida } from './carreira.test-util'
import { nomesCurtos } from './dadosElenco'
import { Elenco } from './Elenco'
import { GraficoEvolucao } from './GraficoEvolucao'

beforeEach(async () => {
  window.location.hash = '#/elenco'
  await Promise.all(db.tables.map((t) => t.clear()))
})
afterEach(() => vi.useRealTimers())

const abrir = (hash = '#/elenco') => {
  window.location.hash = hash
  render(<main><Elenco registrar={() => {}} /></main>)
}
const verTemporada = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Ver temporada' }))
  return within(screen.getByRole('table', { name: 'Jogadores do elenco' }))
}
/** As células de Jogos, Gols e Nota de um jogador. */
const numerosDe = (tabela: ReturnType<typeof within>, nome: string) =>
  within(tabela.getByRole('button', { name: nome }).closest('tr')!).getAllByRole('cell').slice(-3).map((c) => c.textContent)

test('sem partidas do save, jogos e gols são "não informado", nunca zero', async () => {
  const elenco = await gravarCarreira()
  await db.table('partidas').clear()
  await repos.jogadores.salvar({ ...(await repos.jogadores.obter(CHAVE(elenco[0]!)))!, nomeCorrigido: 'Único Nome' })
  abrir()
  expect(numerosDe(await verTemporada(), 'Único Nome')).toEqual(['não informado', 'não informado', 'não informado'])
})

test('quem não aparece em jogo nenhum tem zero se os dados estão completos, e "não informado" se podem faltar', async () => {
  const elenco = await gravarCarreira()
  const partidas = await repos.partidas.listar()
  const [semJogos, comJogos] = [elenco.find((j) => !partidas.some((p) => p.atuacoes.some((a) => a.jogadorId === j.id)))!, elenco.find((j) => j.posicoes[0] === 'CM')!]
  for (const [j, nome] of [[semJogos, 'Sem Jogos'], [comJogos, 'Com Jogos']] as const) {
    await repos.jogadores.salvar({ ...(await repos.jogadores.obter(CHAVE(j)))!, nomeCorrigido: nome })
  }
  abrir()
  const tabela = await verTemporada()
  expect(numerosDe(tabela, 'Sem Jogos')).toEqual(['0', '0', 'não informado'])
  const importacao = (await repos.importacoes.listar())[0]!
  await act(() => repos.importacoes.salvar({ ...importacao, jogosNaoLidos: [{ data: '2026-10-14', tipo: 'liga' }] } as typeof importacao))
  await waitFor(() => expect(numerosDe(tabela, 'Sem Jogos')).toEqual(['não informado', 'não informado', 'não informado']))
  for (const celula of numerosDe(tabela, 'Com Jogos')) expect(celula).toMatch(/ parcial$/)
})

test('na página do jogador, cada competição e os minutos incompletos levam "parcial"; digitados vão por competição', async () => {
  const elenco = await gravarCarreira()
  const j = elenco.find((e) => e.posicoes[0] === 'CM')!
  const dele = (await repos.partidas.listar()).filter((p) => p.tipo === 'liga' && p.atuacoes.some((a) => a.jogadorId === j.id))
  await repos.partidas.salvar({ ...dele[0]!, atuacoes: dele[0]!.atuacoes.map((a) => ({ ...a, minutos: null })) })
  const importacao = (await repos.importacoes.listar())[0]!
  await repos.importacoes.salvar({ ...importacao, jogosNaoLidos: [{ data: '2026-10-14', tipo: 'liga' }] } as typeof importacao)
  const gols = [{ jogadorId: j.id, jogadorChave: CHAVE(j), assistenciaId: null, minuto: null }]
  await repos.partidas.salvar([partida({ gols, competicao: 'Copa do Rei', tipo: 'copa' }), partida({ gols, competicao: 'Torneio', tipo: 'amistoso' })])
  abrir(`#/elenco/${j.id}`)
  const [doSave, digitada] = within(await screen.findByRole('region', { name: 'Estatísticas' })).getAllByRole('table')
  const linha = within(doSave!).getByRole('row', { name: /^Segunda Divisão parcial/ })
  expect(within(linha).getAllByRole('cell')[1]).toHaveTextContent(/^\d+ parcial$/)
  expect(within(digitada!).getAllByRole('rowheader').map((c) => c.textContent)).toEqual(['Copa do Rei', 'Total oficial', 'Amistosos'])
})

test('na página do jogador, sem jogo oficial lido e com totais parciais, o total não é zero', async () => {
  const elenco = await gravarCarreira()
  const j = elenco.find((e) => e.posicoes[0] === 'CM')!
  await db.table('partidas').clear()
  const atuacao = { jogadorId: j.id, jogadorChave: CHAVE(j), minutos: 45, gols: 1, assistencias: 0, nota: null, notaExata: false, semSofrerGol: false, posicao: null }
  await repos.partidas.salvar(partida({ chaveSave: 'a1', tipo: 'amistoso', competicao: 'Torneio', atuacoes: [atuacao] }))
  const importacao = (await repos.importacoes.listar())[0]!
  await repos.importacoes.salvar({ ...importacao, jogosNaoLidos: [{ data: '2026-10-14', tipo: 'liga' }] } as typeof importacao)
  abrir(`#/elenco/${j.id}`)
  const [doSave] = within(await screen.findByRole('region', { name: 'Estatísticas' })).getAllByRole('table')
  const celulas = within(within(doSave!).getByRole('row', { name: /^Total oficial parcial/ })).getAllByRole('cell')
  for (const celula of celulas) expect(celula).toHaveTextContent(/^não informado$/)
  expect(within(within(doSave!).getByRole('row', { name: /^Amistosos/ })).getAllByRole('cell')[0]).toHaveTextContent('1')
})

test('gráfico: sem valor na última data, o antigo não aparece como atual nem é ligado à borda', () => {
  const pontos = (valores: (number | null)[]) => valores.map((valor, i) => ({ data: `2026-0${i + 7}-01`, valor }))
  const { container } = render(
    <GraficoEvolucao series={[
      { chave: 'a', nome: 'pique', cor: 1, pontos: pontos([60, 61, null]) }, { chave: 'b', nome: 'drible', cor: 2, pontos: pontos([70, 71, 72]) },
    ]} />,
  )
  expect([...container.querySelectorAll('.grafico-rotulo')].map((r) => r.textContent)).toEqual(['pique ?', '72 drible'])
  const [semValor, atual] = [...container.querySelectorAll('.grafico-guia')].map((g) => g.getAttribute('d'))
  expect(semValor).not.toContain('L')
  expect(atual).toContain('L')
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '01/09/2026: pique não informado, drible 72')
})

test('nomes curtos repetidos ganham a inicial', () => {
  const nomes = ['Teo Brumal', 'Ivo Brumal', 'Nuno Salitre', 'Brumal', null]
  expect([...nomesCurtos(nomes.map((nome, i) => jogador(i + 1, { nome }))).values()])
    .toEqual(['T. Brumal', 'I. Brumal', 'Salitre', 'Brumal', 'Jogador 5'])
})

test('mesma inicial e mesmo sobrenome continuam distinguíveis, até com o nome inteiro igual', () => {
  const nomes = ['Teo Brumal', 'Tito Brumal', 'Ivo Brumal', 'Nuno Salitre', 'Nuno Salitre', 'Lava', 'Lava']
  expect([...nomesCurtos(nomes.map((nome, i) => jogador(i + 1, { nome }))).values()])
    .toEqual(['Teo Brumal', 'Tito Brumal', 'I. Brumal', 'Nuno Salitre 1', 'Nuno Salitre 2', 'Lava 1', 'Lava 2'])
})

test('o foco segue a ação quando o botão usado some', async () => {
  await gravarCarreira()
  abrir()
  await userEvent.click(await screen.findByRole('button', { name: 'Preencher vagas' }))
  await waitFor(() => expect(screen.getByRole('heading', { name: '4-4-2' })).toHaveFocus())
  await userEvent.click(screen.getByRole('button', { name: /^Goleiro/ }))
  await userEvent.click((await screen.findAllByRole('button', { name: /^Escalar/ }))[0]!)
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Goleiro' })).toHaveFocus())
  screen.getByRole('button', { name: 'Tirar do campo' }).focus()
  await userEvent.keyboard('{Enter}')
  await waitFor(() => expect(screen.getByRole('heading', { name: 'Goleiro' })).toHaveFocus())
  expect(await screen.findByText('Sem titular. Escolha alguém da lista.')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Ver elenco todo' }))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Goleiro' })).not.toBeInTheDocument())
  expect(screen.getByRole('button', { name: /^Goleiro/ })).toHaveFocus()
})

test('as setas no seletor gravam só a formação em que o usuário para', async () => {
  await gravarCarreira()
  abrir()
  await screen.findByRole('button', { name: 'Preencher vagas' })
  const seletor = screen.getByLabelText('Trocar formação')
  for (const formacao of ['4-2-3-1', '4-3-3', '4-1-4-1']) {
    fireEvent.keyDown(seletor, { key: 'ArrowDown' })
    fireEvent.change(seletor, { target: { value: formacao } })
  }
  expect(screen.getByRole('heading', { name: '4-1-4-1' })).toBeInTheDocument()
  expect(await repos.taticas.listar()).toHaveLength(0)
  await waitFor(async () => expect((await repos.taticas.listar()).map((t) => t.formacao)).toEqual(['4-1-4-1']), { timeout: 2000 })
})
