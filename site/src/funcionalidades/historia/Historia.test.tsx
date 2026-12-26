import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { registrosComProblema } from '../../dados/backup'
import { db } from '../../dados/banco'
import { novoRegistro, type Partida } from '../../dados/modelos'
import { salvarPartidas } from '../../dados/partidas'
import { repos } from '../../dados/repositorios'
import { registrarTransferencia } from '../../dados/transferencias'
import { calcularRecordes } from './recordes'
import { Historia } from './Historia'

const jogo = (id: string, data: string, golsPro: number, golsContra: number, extra: Partial<Partida> = {}): Partida => ({
  ...novoRegistro('jogo', 'manual'), id, chaveSave: null, atuacoes: [], atuacoesCompletas: true, temporadaId: 't1',
  adversario: 'Eibar', mando: 'casa', competicao: 'Liga', tipo: 'liga', data, rodada: null, golsPro, golsContra,
  escalacao: null, gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, rascunho: false, ...extra,
})
const gol = { jogadorId: -1, jogadorChave: '-1:manual', assistenciaId: null, minuto: null }

beforeEach(async () => {
  await db.delete()
  await db.open()
  await repos.temporadas.salvar({
    ...novoRegistro('jogo', 'manual'), id: 't1', inicio: '2026-07-01', fim: null, encerrada: false, resumo: null,
    posicaoDigitada: null, verbaTransferencias: null,
  })
})

describe('História', () => {
  it('sem acontecimento não há texto, só o convite e os marcos', async () => {
    render(<Historia registrar={() => {}} />)
    expect(await screen.findByText(/Nenhuma página escrita/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Fundação' })).toBeInTheDocument()
    expect(await repos.textos.listar()).toEqual([])
  })

  it('escreve a crônica, a mais recente primeiro, e avisa quando o jogo é editado', async () => {
    await salvarPartidas([jogo('p1', '2026-08-20', 2, 1), jogo('p2', '2026-08-27', 0, 3, { adversario: 'Cádiz' })])
    await registrarTransferencia({
      ...novoRegistro('jogo', 'manual'), jogadorId: -1, nome: 'Prado', sentido: 'entrada', tipo: 'livre', valor: null,
      salario: null, clube: null, data: '2026-09-01', temporadaId: 't1', janela: 'verao', justificativa: null,
    })
    const tela = render(<Historia registrar={() => {}} />)
    const cronica = await screen.findByText(/2 a 1/, { selector: '.cronica-texto' })
    const itens = within(cronica.closest('ol')!).getAllByRole('listitem')
    expect(itens.map((i) => i.textContent)).toEqual([
      expect.stringContaining('Prado'), expect.stringContaining('3 a 0'), expect.stringContaining('2 a 1'),
    ])
    expect(await repos.textos.listar()).toHaveLength(3)
    expect(screen.queryByText(/O registro mudou/)).not.toBeInTheDocument()

    await salvarPartidas([jogo('p1', '2026-08-20', 4, 1)])
    expect((await repos.textos.listar()).filter((t) => t.desatualizado)).toHaveLength(1)
    expect(await screen.findByText(/O registro mudou/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reescrever texto' }))
    await waitFor(() => expect(screen.queryByText(/O registro mudou/)).not.toBeInTheDocument())
    expect(screen.getByText(/4 a 1/, { selector: '.cronica-texto' })).toBeInTheDocument()
    expect(await repos.textos.listar()).toHaveLength(3)
    expect(await registrosComProblema()).toEqual([])
    tela.unmount()
  })

  it('cada texto leva ao registro de origem', async () => {
    await salvarPartidas([jogo('p1', '2026-08-20', 2, 1)])
    render(<Historia registrar={() => {}} />)
    await userEvent.click(await screen.findByRole('button', { name: /Ver o registro/ }))
    const painel = screen.getByRole('dialog', { name: 'Vitória' })
    expect(within(painel).getByText('Liga')).toBeInTheDocument()
  })
})

describe('temporadas e recordes', () => {
  it('mostram a origem, o resumo parcial, o empate na artilharia e a série no singular', async () => {
    await repos.temporadas.salvar({
      ...novoRegistro('jogo', 'importada'), id: 't1', inicio: '2026-07-01', fim: '2027-06-30', encerrada: true,
      posicaoDigitada: null, verbaTransferencias: null, fimNaoImportado: true,
      resumo: { jogos: 1, vitorias: 1, empates: 0, derrotas: 0, golsPro: 2, golsContra: 0, posicao: 7 },
    })
    await salvarPartidas([jogo('p1', '2026-08-20', 2, 0, { gols: [gol, { ...gol, jogadorId: -2, jogadorChave: '-2:manual' }] })])
    render(<Historia registrar={() => {}} />)
    const recordes = (await screen.findByRole('heading', { name: 'Recordes' })).closest('section')!
    expect(within(recordes).getByText('1 gol cada')).toBeInTheDocument()
    expect(within(recordes).getByText('1 vitória')).toBeInTheDocument()
    expect(within(recordes).getAllByText('Registrado por você')).toHaveLength(3)
    const temporadas = screen.getByRole('heading', { name: 'Temporadas encerradas' }).closest('section')!
    expect(within(temporadas).getByText(/Resumo parcial/)).toBeInTheDocument()
    expect(within(temporadas).getByText('Registrado por você')).toBeInTheDocument()
  })
})

describe('resumo gravado como parcial', () => {
  it('não aparece como completo na lista de temporadas nem na crônica', async () => {
    const resumo = { jogos: 1, vitorias: 1, empates: 0, derrotas: 0, golsPro: 2, golsContra: 0, posicao: 7, parcial: true }
    await repos.temporadas.salvar({
      ...novoRegistro('jogo', 'importada'), id: 't1', inicio: '2026-07-01', fim: '2027-06-30', encerrada: true,
      posicaoDigitada: null, verbaTransferencias: null, resumo,
    })
    const { parcial: _, ...numeros } = resumo
    await repos.acontecimentos.salvar({
      ...novoRegistro('jogo', 'gerada'), tipo: 'fimDeTemporada', data: '2027-06-30', temporadaId: 't1', refId: 't1',
      dados: { temporada: '2026/27', ...numeros },
    })
    render(<Historia registrar={() => {}} />)
    const temporadas = (await screen.findByRole('heading', { name: 'Temporadas encerradas' })).closest('section')!
    expect(within(temporadas).getByText(/Resumo parcial: faltavam jogos/)).toBeInTheDocument()
    expect(await screen.findByText(/Os números são parciais/, { selector: '.cronica-texto' })).toBeInTheDocument()
    expect(screen.queryByText(/terminou em 7º/)).not.toBeInTheDocument()
  })
})

describe('recordes', () => {
  it('conta só jogos oficiais', () => {
    const r = calcularRecordes([
      jogo('a', '2026-08-01', 9, 0, { tipo: 'amistoso' }),
      jogo('b', '2026-08-02', 2, 0, { gols: [gol, gol] }),
      jogo('c', '2026-08-03', 3, 0, { gols: [gol] }),
      jogo('d', '2026-08-04', 1, 1),
      jogo('e', '2026-08-05', 1, 0, { gols: [gol] }),
    ])
    expect(r).toMatchObject({ jogos: 4, sequencia: 2, faltamAutores: true })
    expect(r.maiorVitoria?.id).toBe('c')
    expect(r.artilheiros).toEqual([{ chave: '-1:manual', id: -1, gols: 4 }])
  })
})
