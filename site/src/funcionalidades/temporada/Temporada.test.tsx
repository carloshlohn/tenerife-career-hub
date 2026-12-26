import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from '../../App'
import { registrosComProblema } from '../../dados/backup'
import { db } from '../../dados/banco'
import { chaveJogador, novoRegistro, type Classificacao, type Partida } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { jogador } from '../../dominio/fabrica.test-util'
import { temporadaNova } from '../../dominio/temporada'
import { guardarRascunho, lerRascunho, type Campos } from './camposDoJogo'

const T = 'temporada:2026-07-01'
const ana = jogador(1, { nome: 'Abel Prado', posicoes: ['ST'] })
const bruno = jogador(2, { nome: 'Bruno Sales', posicoes: ['CM'] })
const chave = (j: typeof ana) => chaveJogador(j.id, j.nascimento)

beforeEach(async () => {
  await db.delete()
  await db.open()
  window.location.hash = '#/temporada'
})

const partida = (dados: Partial<Partida> = {}): Partida => ({
  ...novoRegistro('jogo', 'manual'), chaveSave: null, atuacoes: [], atuacoesCompletas: false, temporadaId: T,
  adversario: 'CD Marejada', mando: 'casa', competicao: 'Segunda Divisão', tipo: 'liga', data: '2026-09-05', rodada: null,
  golsPro: 2, golsContra: 1, escalacao: null, gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, rascunho: false, ...dados,
})
const doSave = () => partida({
  id: 'save', chaveSave: '2026-09-05:C54:9', entrada: 'importada', atuacoesCompletas: true,
  atuacoes: [{
    jogadorId: 1, jogadorChave: chave(ana), minutos: 90, gols: 2, assistencias: 0, semSofrerGol: false, nota: 8.4, notaExata: true, posicao: 25,
  }],
})
async function comElenco() {
  await repos.temporadas.salvar(temporadaNova('2026-07-01'))
  await repos.jogadores.salvar([ana, bruno].map((j) => ({
    ...novoRegistro('jogo', 'importada'), id: chave(j), jogadorId: j.id, jogador: j, noElenco: true, nomeCorrigido: null, numero: null,
  })))
}
async function abrirRegistro() {
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Registrar jogo' }))
  return within(screen.getByRole('dialog', { name: 'Registrar jogo' }))
}

test('só com o teclado: adversário, placar e Enter; depois dá para desfazer', async () => {
  const painel = await abrirRegistro()
  await waitFor(() => expect(painel.getByLabelText('Adversário')).toHaveFocus())
  await userEvent.keyboard('Serrania{Tab}{Tab}{Tab}2{Tab}1{Enter}')
  expect(await painel.findByText('Tenerife 2 x 1 Serrania')).toHaveFocus()
  expect(await repos.partidas.listar()).toMatchObject([{ adversario: 'Serrania', golsPro: 2, golsContra: 1, tipo: 'liga', rascunho: false }])
  expect(await repos.preferencias.obter('rascunho:jogo:novo')).toBeUndefined()
  expect(await registrosComProblema()).toEqual([])

  await userEvent.click(painel.getByRole('button', { name: 'Desfazer' }))
  await waitFor(async () => expect(await repos.partidas.listar({ arquivados: true })).toEqual([]))
  expect(await repos.acontecimentos.listar({ arquivados: true })).toEqual([])
})

test('sem placar, diz o que falta e leva o foco até lá', async () => {
  const painel = await abrirRegistro()
  await userEvent.type(await painel.findByLabelText('Adversário'), 'Serrania{Enter}')
  await waitFor(() => expect(painel.getByLabelText(/Gols: Tenerife/)).toHaveFocus())
  expect(painel.getByText('Informe os gols do Tenerife.')).toBeInTheDocument()
  expect(await repos.partidas.listar()).toEqual([])
})

test('completar depois marca o jogo; ao registrar de novo, ele abre com o foco no placar', async () => {
  const painel = await abrirRegistro()
  await userEvent.type(await painel.findByLabelText('Adversário'), 'Serrania')
  await userEvent.click(painel.getByLabelText('Fora'))
  await userEvent.click(painel.getByRole('button', { name: 'Completar depois' }))
  await userEvent.click(await painel.findByRole('button', { name: 'Concluir' }))
  expect(await screen.findByText('Falta o placar')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Registrar jogo' }))
  await waitFor(() => expect(screen.getByLabelText(/Gols: Tenerife/)).toHaveFocus())
  await userEvent.keyboard('0{Tab}0{Enter}')
  await screen.findByText('Tenerife 0 x 0 Serrania')
  expect(await repos.partidas.listar()).toMatchObject([{ adversario: 'Serrania', mando: 'fora', golsPro: 0, rascunho: false }])
})

test('o rascunho sobrevive a recarregar a página', async () => {
  const primeira = await abrirRegistro()
  await userEvent.type(await primeira.findByLabelText('Adversário'), 'Serr')
  await userEvent.type(primeira.getByLabelText(/Gols: Tenerife/), '3')
  cleanup()
  await waitFor(async () => expect(await repos.preferencias.obter('rascunho:jogo:novo')).toBeDefined())
  expect(await registrosComProblema()).toEqual([])

  const painel = await abrirRegistro()
  expect(await painel.findByLabelText('Adversário')).toHaveValue('Serr')
  expect(painel.getByLabelText(/Gols: Tenerife/)).toHaveValue('3')
  await userEvent.click(painel.getByRole('button', { name: 'Descartar rascunho' }))
  await waitFor(() => expect(painel.getByLabelText('Adversário')).toHaveValue(''))
})

test('gols com autor, cartão, lesão e observação entram no jogo com a chave de cada jogador', async () => {
  await comElenco()
  const painel = await abrirRegistro()
  await userEvent.type(await painel.findByLabelText('Adversário'), 'Serrania')
  await userEvent.type(painel.getByLabelText(/Gols: Tenerife/), '1')
  await userEvent.type(painel.getByLabelText(/Gols: Serrania/), '0')
  await userEvent.selectOptions(painel.getByLabelText('1º gol'), 'Abel Prado')
  await userEvent.selectOptions(painel.getByLabelText('Assistência'), 'Bruno Sales')
  await userEvent.type(painel.getByLabelText('Minuto'), '12')
  await userEvent.click(painel.getByText('Cartões e lesões'))
  await userEvent.click(painel.getByRole('button', { name: 'Adicionar cartão' }))
  await userEvent.click(painel.getByRole('button', { name: 'Salvar jogo' }))
  expect(await painel.findByText('Escolha o jogador ou remova o cartão.')).toBeInTheDocument()
  await userEvent.selectOptions(painel.getByLabelText('Cartão para'), 'Bruno Sales')
  await userEvent.click(painel.getByRole('button', { name: 'Adicionar lesão' }))
  await userEvent.selectOptions(painel.getByLabelText('Lesão de'), 'Abel Prado')
  await userEvent.type(painel.getByLabelText('O que vale lembrar deste jogo'), 'Virada')
  await userEvent.click(painel.getByRole('button', { name: 'Salvar jogo' }))
  await painel.findByText('Tenerife 1 x 0 Serrania')
  expect(await repos.partidas.listar()).toMatchObject([{
    gols: [{ jogadorId: 1, jogadorChave: chave(ana), assistenciaId: 2, assistenciaChave: chave(bruno), minuto: 12 }],
    cartoes: [{ jogadorId: 2, cor: 'amarelo' }], lesoes: [{ jogadorId: 1, descricao: null }], observacao: 'Virada',
  }])
  expect(await registrosComProblema()).toEqual([])
})

test('jogo que já veio do save não é criado de novo: abre o existente, com o que já foi digitado', async () => {
  await comElenco()
  await repos.partidas.salvar(doSave())
  const painel = await abrirRegistro()
  await userEvent.type(await painel.findByLabelText('Adversário'), 'marejada')
  await userEvent.click(painel.getByLabelText('Em casa'))
  await userEvent.type(painel.getByLabelText('O que vale lembrar deste jogo'), 'Estádio cheio')
  await userEvent.type(painel.getByLabelText(/Gols: Tenerife/), '5')
  await userEvent.type(painel.getByLabelText(/Gols: marejada/), '0{Enter}')
  const completar = await painel.findByRole('button', { name: 'Completar esse jogo' })
  await waitFor(() => expect(completar).toHaveFocus())
  await userEvent.keyboard('{Enter}')
  await waitFor(() => expect(painel.queryByLabelText(/Gols: Tenerife/)).not.toBeInTheDocument())
  expect(painel.getByText('Dado do jogo')).toBeInTheDocument()
  await userEvent.click(painel.getByRole('button', { name: 'Salvar jogo' }))
  await painel.findByText('Tenerife 2 x 1 CD Marejada')
  expect(await repos.partidas.listar()).toMatchObject([{ id: 'save', golsPro: 2, observacao: 'Estádio cheio' }])
})

test('a página do jogo separa o que veio do save do que foi anotado', async () => {
  await comElenco()
  await repos.partidas.salvar({ ...doSave(), cartoes: [{ jogadorId: 2, jogadorChave: chave(bruno), cor: 'vermelho', minuto: 80 }] })
  window.location.hash = '#/temporada/jogo/save'
  render(<App />)
  const linha = await screen.findByRole('row', { name: /Abel Prado/ })
  expect(linha).toHaveTextContent('8,4')
  expect(screen.getByText("Bruno Sales, vermelho aos 80'")).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Apagar jogo' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Completar jogo' }))
  expect(await screen.findByText('Cartões e lesões', { selector: 'strong' })).toBeInTheDocument()
})

test('apagar um jogo digitado pede confirmação e volta à temporada', async () => {
  await comElenco()
  await repos.partidas.salvar(partida({ id: 'meu' }))
  window.location.hash = '#/temporada/jogo/meu'
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Apagar jogo' }))
  expect(await repos.partidas.listar()).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'Apagar este jogo' }))
  expect(await screen.findByText('Nenhum jogo registrado')).toBeInTheDocument()
  expect(await repos.partidas.listar({ arquivados: true })).toEqual([])
})

test('a tabela do save aparece no lugar da posição digitada', async () => {
  await comElenco()
  await repos.temporadas.salvar({ ...temporadaNova('2026-07-01'), posicaoDigitada: 2 })
  await repos.partidas.salvar(partida())
  render(<App />)
  expect(await screen.findByLabelText('Posição do Tenerife na liga')).toHaveValue('2')
  const linha = { clubeId: 260, clube: 'CD Tenerife', posicao: 9, jogos: 1, vitorias: 1, empates: 0, derrotas: 0, golsPro: 2, golsContra: 1, pontos: 3 }
  await repos.classificacoes.salvar({ ...novoRegistro('jogo', 'importada'), data: '2026-09-06', temporadaId: T, linhas: [linha] } satisfies Classificacao)
  expect(await screen.findByRole('row', { name: /CD Tenerife/ })).toBeInTheDocument()
  expect(screen.getByText('9º')).toBeInTheDocument()
  expect(screen.queryByLabelText('Posição do Tenerife na liga')).not.toBeInTheDocument()
})

test('metas: editar, cumprir e ver as das próximas temporadas', async () => {
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: /^Editar meta: Ficar entre os 12/ }))
  await userEvent.clear(screen.getByLabelText('Meta'))
  await userEvent.type(screen.getByLabelText('Meta'), 'Ficar entre os 10{Enter}')
  await userEvent.selectOptions(await screen.findByLabelText('Situação da meta: Ficar entre os 10'), 'cumprida')
  await waitFor(async () => expect(await repos.acontecimentos.listar()).toMatchObject([{ tipo: 'meta', dados: { situacao: 'cumprida' } }]))
  for (const meta of ['Chegar aos playoffs', 'Subir', 'Permanecer na La Liga']) expect(screen.getByText(meta)).toBeInTheDocument()
  expect(await registrosComProblema()).toEqual([])
})

test('encerrar mostra o resumo, e reabrir volta a aceitar jogos', async () => {
  await comElenco()
  await repos.partidas.salvar([partida(), partida({ data: '2026-09-12', golsPro: 0, golsContra: 0, adversario: 'Portela' })])
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Encerrar temporada' }))
  const painel = within(screen.getByRole('dialog', { name: 'Encerrar 2026/27' }))
  expect(painel.getByText(/2 jogos oficiais: 1 vitória, 1 empate e 0 derrotas/)).toBeInTheDocument()
  await userEvent.click(painel.getByLabelText('Não cumprida'))
  await userEvent.click(painel.getByRole('button', { name: 'Encerrar temporada' }))
  expect(await screen.findByText(/^Encerrada em 12 de setembro/)).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Temporada 2026/27' })).toBeInTheDocument()

  // Hoje fica na mesma; a seguinte continua à mão, na lista.
  window.location.hash = '#/hoje'
  expect(await screen.findByText('Quem subiu')).toBeInTheDocument()
  expect(screen.getByText('Portela', { selector: '.placar *' })).toBeInTheDocument()
  window.location.hash = '#/temporada'
  await userEvent.selectOptions(await screen.findByLabelText('Ver outra temporada'), '2027')
  expect(await screen.findByRole('heading', { level: 1, name: 'Temporada 2027/28' })).toBeInTheDocument()
  await userEvent.selectOptions(screen.getByLabelText('Ver outra temporada'), '2026')
  await userEvent.click(await screen.findByRole('button', { name: 'Reabrir temporada' }))
  expect(await screen.findByRole('button', { name: 'Registrar jogo' })).toBeInTheDocument()
  expect((await repos.temporadas.obter(T))!.resumo).toBeNull()
})

const camposVelhos = (dados: Partial<Campos> = {}): Campos => ({
  adversario: 'marejda', mando: 'casa', competicao: 'Liga', tipo: 'liga', outra: false, data: '', rodada: '99', golsPro: '',
  golsContra: '', posicao: '88', observacao: 'Chuva forte', gols: [{ autor: '', assistencia: '', minuto: '10' }], cartoes: [],
  lesoes: [], escalacao: null, ...dados,
})

test('rascunho de antes da importação não trava o jogo do save nem muda o que veio dele', async () => {
  await comElenco()
  await repos.partidas.salvar(doSave())
  await guardarRascunho('save', camposVelhos())
  window.location.hash = '#/temporada/jogo/save'
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Completar jogo' }))
  await userEvent.click(await screen.findByRole('button', { name: 'Salvar jogo' }))
  await screen.findByText('Tenerife 2 x 1 CD Marejada')
  expect(await repos.partidas.listar()).toMatchObject([{ ...doSave(), criadoEm: expect.any(String), observacao: 'Chuva forte' }])
  expect((await repos.temporadas.obter(T))!.posicaoDigitada).toBeNull()
})

test('data de outra temporada pede confirmação antes de salvar', async () => {
  await comElenco()
  const painel = await abrirRegistro()
  await userEvent.type(await painel.findByLabelText('Adversário'), 'Serrania')
  await userEvent.type(painel.getByLabelText(/Gols: Tenerife/), '1')
  await userEvent.type(painel.getByLabelText(/Gols: Serrania/), '0')
  await userEvent.click(painel.getByText('Data, rodada e posição'))
  await userEvent.type(painel.getByLabelText('Data na carreira'), '2027-09-05')
  await userEvent.click(painel.getByRole('button', { name: 'Salvar jogo' }))
  expect(await painel.findByRole('button', { name: 'Corrigir a data' })).toHaveFocus()
  expect(await repos.partidas.listar()).toEqual([])
  await userEvent.click(painel.getByRole('button', { name: 'Começar 2027/28 e salvar' }))
  await painel.findByText('Tenerife 1 x 0 Serrania')
  expect(await repos.temporadas.listar()).toHaveLength(2)
})

test('totais parciais aparecem assim no topo, ao encerrar e no resumo gravado', async () => {
  await comElenco()
  await repos.partidas.salvar(partida())
  await repos.importacoes.salvar({
    ...novoRegistro('jogo', 'importada'), dataCarreira: '2026-10-01', geradoEm: '', sha256: '', temporadaId: T, descartados: 0,
    incompletos: [], jogosNaoLidos: [{ data: '2026-09-20', tipo: 'copa' }], estatisticasLidas: true, cedidos: [], avisos: [],
  })
  render(<App />)
  const topo = within(await screen.findByText('Vitórias, empates e derrotas').then((e) => e.closest('dl')!))
  expect(topo.getAllByText('parcial')).toHaveLength(3)
  expect(topo.getByText('Pontos nos jogos registrados')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Encerrar temporada' }))
  const painel = within(screen.getByRole('dialog'))
  expect(painel.getByText(/O resumo fica marcado como parcial/)).toBeInTheDocument()
  await userEvent.click(painel.getByRole('button', { name: 'Encerrar temporada' }))
  await waitFor(async () => expect((await repos.temporadas.obter(T))!.resumo).toMatchObject({ parcial: true }))
})

test('o que foi digitado passa para o jogo existente sem apagar o dele, e sobrevive a fechar', async () => {
  await comElenco()
  const dela = { formacao: '4-3-3' as const, titulares: { gol: 2 } }
  await repos.partidas.salvar(partida({ id: 'marcado', golsPro: null, golsContra: null, data: null, rascunho: true, escalacao: dela, observacao: 'Ida' }))
  await guardarRascunho(null, camposVelhos({
    adversario: 'Marejada', competicao: 'Segunda Divisão', rodada: '', posicao: '', gols: [], golsPro: '3', golsContra: '0', observacao: 'Volta',
    escalacao: { formacao: '4-4-2', titulares: { gol: 1 } },
  }))
  const painel = await abrirRegistro()
  await userEvent.click(await painel.findByRole('button', { name: 'Pôr o placar nesse jogo' }))
  await waitFor(() => expect(painel.getByLabelText('O que vale lembrar deste jogo')).toHaveValue('Ida\nVolta'))
  await userEvent.click(painel.getByRole('button', { name: 'Fechar' }))
  expect(await lerRascunho(null)).toBeNull()
  expect(await lerRascunho('marcado')).toMatchObject({ golsPro: '3', escalacao: dela, observacao: 'Ida\nVolta' })
})

test('corrigir um jogo já disputado até ele repetir outro não leva nada de um para o outro', async () => {
  await comElenco()
  await repos.partidas.salvar([partida({ id: 'a', observacao: 'Só do primeiro' }), partida({ id: 'b', data: '2026-09-12', adversario: 'Portela' })])
  window.location.hash = '#/temporada/jogo/a'
  render(<App />)
  await userEvent.click(await screen.findByRole('button', { name: 'Corrigir jogo' }))
  const painel = within(await screen.findByRole('dialog'))
  await userEvent.click(await painel.findByText('Data, rodada e posição'))
  await userEvent.clear(painel.getByLabelText('Data na carreira'))
  await userEvent.type(painel.getByLabelText('Data na carreira'), '2026-09-12')
  await userEvent.click(painel.getByRole('button', { name: 'Abrir esse jogo' }))
  await waitFor(() => expect(painel.getByLabelText('Adversário')).toHaveValue('Portela'))
  expect(painel.getByLabelText('O que vale lembrar deste jogo')).toHaveValue('')
  expect((await lerRascunho('a'))!.data).toBe('2026-09-12')
})

test('o placar recém-digitado vence o rascunho incompleto do jogo marcado', async () => {
  await comElenco()
  await repos.partidas.salvar(partida({ id: 'marcado', golsPro: null, golsContra: null, rascunho: true, data: null, adversario: 'Portela' }))
  await guardarRascunho('marcado', camposVelhos({ adversario: 'Portela', golsPro: '1', gols: [] }))
  window.location.hash = '#/temporada'
  const painel = await abrirRegistro()
  await userEvent.click(await painel.findByRole('button', { name: 'Registrar outro jogo' }))
  await userEvent.type(await painel.findByLabelText('Adversário'), 'Portela')
  await userEvent.type(painel.getByLabelText(/Gols: Tenerife/), '3')
  await userEvent.type(painel.getByLabelText(/Gols: Portela/), '2')
  await userEvent.click(await painel.findByRole('button', { name: 'Pôr o placar nesse jogo' }))
  await waitFor(() => expect(painel.getByLabelText(/Gols: Tenerife/)).toHaveValue('3'))
  expect(painel.getByLabelText(/Gols: Portela/)).toHaveValue('2')
})
