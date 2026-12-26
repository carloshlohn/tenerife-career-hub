// O caminho do usuário: importou dois saves com o leitor antigo e reimporta o último com o novo. Tudo inventado.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from '../App'
import { registrosComProblema } from '../dados/backup'
import { db } from '../dados/banco'
import { repos } from '../dados/repositorios'
import { carregarHoje } from '../funcionalidades/hoje/dadosHoje'
import { camposDe } from '../funcionalidades/temporada/camposDoJogo'
import { carregarTemporada } from '../funcionalidades/temporada/dadosTemporada'
import { aplicar, prepararPrevia } from '../importadores/aplicar'
import { salvarNaData, tirar, type Ajuste } from '../importadores/carreira.test-util'

beforeEach(async () => {
  window.location.hash = ''
  await db.delete()
  await db.open()
})

const HOJE = '2026-08-17'
let titular = 0
let nome = ''
/** Titular lesionado até janeiro, um vendido por 80 mil, uma proposta por outro e o calendário. */
const novo: Ajuste = (r) => {
  tirar(r, r.jogadores.find((j) => j.id === 900011)!, {})
  const proposta = { tipo: 'venda' as const, clubeId: 700200, clube: 'Cumbre CF' }
  const jogo = { competicao: 'C54', competicaoNome: 'Liga Inventada', tipo: 'liga' as const, rodada: null, adversarioId: 1 }
  Object.assign(r, {
    lesoes: [{ id: titular, inicio: '2026-07-25', retorno: '2027-01-09' }],
    negocios: [{ ...proposta, id: 900011, valor: 80_000, data: '2026-07-12', salarioNovo: null }],
    propostas: [
      { ...proposta, id: 900011, valor: 80_000, data: '2026-07-12', estado: 'aceita' },
      { ...proposta, id: 900025, valor: 90_000_000, data: '2026-08-08', estado: null },
    ],
    proximosJogos: [
      { ...jogo, data: '2026-08-20', mando: 'fora', adversario: 'UD Las Palmas' },
      { ...jogo, data: '2026-08-28', mando: 'casa', adversario: 'SD Calima' },
    ],
    contas: {
      totais: [
        { codigo: 16, categoria: 'salarios', tipo: 'despesa', valor: 6000 }, { codigo: 13, categoria: null, tipo: 'receita', valor: 700 },
        { codigo: 19, categoria: null, tipo: null, valor: 55 },
      ],
      movimentos: [{ data: '2026-08-09', codigo: 16, categoria: 'salarios', tipo: 'despesa', valor: 3000 }], movimentosCompletos: false,
    },
  })
}
const semMais: Ajuste = (r) => void tirar(r, r.jogadores.find((j) => j.id === 900011)!, {})
async function importar(data: string, ajuste?: Ajuste) {
  const previa = await prepararPrevia(await salvarNaData(data, ajuste))
  await aplicar(previa, { transferenciasAceitas: previa.propostas.map((p) => p.id), arquivarPosteriores: false })
  return previa
}
async function carreira(completa = true) {
  await importar('2026-07-01')
  const { titulares } = (await repos.taticas.listar())[0]!
  titular = titulares['zag-e']!
  nome = (await repos.jogadores.listar()).find((j) => j.jogadorId === titular)!.jogador.nome!
  await importar(HOJE, semMais)
  if (completa) await importar(HOJE, novo)
}
const abrir = (rota: string) => {
  window.location.hash = rota
  return render(<App />)
}

test('a prévia da reimportação diz o que entra', async () => {
  await carreira(false)
  abrir('#/hoje')
  const { montarArquivo } = await import('../../scripts/gerar-ficticio.mjs')
  const { dados } = await salvarNaData(HOJE, novo)
  await userEvent.upload(await screen.findByLabelText('Arquivo do save'), new File([new Uint8Array(montarArquivo(dados))], 'x.json.gz'))
  const painel = within(await screen.findByRole('dialog', { name: 'Conferir importação' }))
  expect(painel.getByText('Vai acrescentar a este save: 2 próximos jogos, 1 lesão, 1 proposta recebida, as contas do clube.')).toBeInTheDocument()
  expect(painel.getByRole('heading', { name: 'Negócios completados (1)' })).toBeInTheDocument()
  expect(painel.getByText('$ 80.000, em 12/07/2026, para Cumbre CF')).toBeInTheDocument()
  expect(painel.queryByText(/Nada mudou/)).not.toBeInTheDocument()
  await userEvent.click(painel.getByRole('button', { name: 'Importar' }))
  expect(await screen.findByText('Save de 17/08/2026 importado.')).toBeInTheDocument()
  expect(await registrosComProblema()).toEqual([])
})

test('Hoje: próximo jogo do save, desfalque, cobertura e propostas', async () => {
  await carreira()
  abrir('#/hoje')
  const proximo = within((await screen.findByRole('heading', { name: 'Próximo jogo' })).parentElement!)
  expect(proximo.getByText('UD Las Palmas')).toBeInTheDocument()
  expect(proximo.getByText(/fora, quinta-feira, 20 de agosto\. É o clássico\./)).toBeInTheDocument()
  expect(proximo.getByRole('link', { name: nome })).toBeInTheDocument()
  expect(proximo.getByText(/lesionado até 9 de janeiro de 2027/)).toBeInTheDocument()
  expect(proximo.queryByRole('button', { name: /Registrar/ })).not.toBeInTheDocument()
  const resolver = within(screen.getByRole('heading', { name: 'Para resolver' }).parentElement!)
  expect(resolver.getByRole('link', { name: /^Cobrir / })).toHaveAttribute('href', '#/mercado')
  expect(resolver.getByRole('link', { name: '1 proposta recebida' })).toHaveAttribute('href', '#/mercado/negociacoes')
})

test('Elenco e ficha marcam o lesionado; a escalação sugerida o troca por quem está disponível', async () => {
  await carreira()
  const { unmount } = abrir('#/elenco')
  const linha = (await screen.findByRole('button', { name: new RegExp(`^${nome}`) })).closest('tr')!
  expect(linha).toHaveTextContent('Lesionado até 9 de janeiro de 2027')
  expect(screen.getByRole('button', { name: /lesionado até 9 de janeiro de 2027/ })).toBeInTheDocument()
  // O zagueiro à esquerda está fora: o que se diz do substituto leva ao lugar que ele ocupa.
  const dados = await carregarHoje()
  expect(dados.pendencias.filter((p) => p.href.includes('zag-e') || p.href.includes('zag-d')).every((p) => p.href.endsWith('zag-e'))).toBe(true)
  await userEvent.click(screen.getByRole('button', { name: 'Escalar quem está disponível' }))
  await waitFor(async () => expect(Object.values((await repos.taticas.listar())[0]!.titulares)).not.toContain(titular))
  expect(screen.queryByRole('button', { name: 'Escalar quem está disponível' })).not.toBeInTheDocument()
  unmount()
  abrir(`#/elenco/${titular}`)
  expect(await screen.findByRole('heading', { level: 1, name: nome })).toBeInTheDocument()
  expect(screen.getByText('Lesionado até 9 de janeiro de 2027')).toBeInTheDocument()
})

test('Mercado: cobrir o titular vem primeiro, e a proposta aparece com a leitura e o papel', async () => {
  await carreira()
  const { unmount } = abrir('#/mercado')
  await screen.findByRole('region', { name: `Cobrir ${nome}, fora até 9 de janeiro de 2027` })
  const primeira = screen.getAllByRole('region').find((r) => r.classList.contains('necessidade'))!
  expect(primeira).toHaveAccessibleName(/^Cobrir /)
  expect(within(primeira).getAllByRole('listitem').filter((li) => li.classList.contains('sugestao'))).toHaveLength(3)
  unmount()

  abrir('#/mercado/negociacoes')
  const propostas = within(await screen.findByRole('region', { name: 'Propostas recebidas' }))
  expect(propostas.getAllByRole('heading', { level: 3 })).toHaveLength(1)
  expect(propostas.getByText('$ 90.000.000')).toBeInTheDocument()
  expect(propostas.getByText('Acima do estimado')).toBeInTheDocument()
  expect(propostas.getByText(/Passa do topo da estimativa/)).toBeInTheDocument()
  expect(propostas.getByText(/^(Titular como|Primeiro reserva|Segundo reserva|Terceiro reserva)/)).toBeInTheDocument()
  expect(propostas.getByText(/não informa se ainda está aberta/)).toBeInTheDocument()
  const venda = within(screen.getByRole('region', { name: 'Temporada 2026/27' }))
  expect(venda.getByText('$ 80.000')).toBeInTheDocument()
  expect(venda.getByText(/em 12 de julho/)).toBeInTheDocument()
})

test('negócio sem valor no save não pede digitação', async () => {
  await carreira(false)
  abrir('#/mercado/negociacoes')
  await waitFor(() => expect(screen.getByText('valor não informado pelo save')).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: /Informar/ })).not.toBeInTheDocument()
})

test('Temporada: os próximos jogos e as contas do clube', async () => {
  await carreira()
  abrir('#/temporada')
  const lista = within(await screen.findByRole('list', { name: 'Próximos jogos' }))
  expect(lista.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    '20 agoUD Las Palmasfora, Liga Inventada', '28 agoSD Calimaem casa, Liga Inventada',
  ])
  const contas = within(await screen.findByRole('region', { name: 'Contas do clube' }))
  expect(contas.getByText('Salários', { selector: 'dt' }).closest('div')).toHaveTextContent('$ 6.000')
  expect(contas.getByText('Outros, sem nome no save').closest('div')).toHaveTextContent('$ 700')
  expect(contas.getByText(/\$ 55 sem dizer se entrou ou saiu/)).toBeInTheDocument()
  expect(contas.getByText(/9 de agosto/)).toBeInTheDocument()
  expect(contas.getByText(/não são a verba de transferências/)).toBeInTheDocument()
})

test('a escalação sugerida ao registrar um jogo não traz o lesionado', async () => {
  await carreira()
  const { escalacao } = camposDe(null, await carregarTemporada())
  const ids = Object.values(escalacao!.titulares)
  expect(ids).not.toContain(titular)
  expect(ids.filter((id) => id !== null).length).toBeGreaterThan(8)
})

test('a linha do mar anuncia o próximo jogo da liga e os meses que faltam', async () => {
  await carreira()
  abrir('#/hoje')
  const mar = within(await screen.findByRole('group', { name: /Linha do mar/ }))
  await waitFor(() => expect(mar.getByText(/Próximo: UD Las Palmas, fora, 20 de agosto\./)).toBeInTheDocument())
  expect(mar.getByText('ago')).toBeInTheDocument()
})

test('a ação principal do topo é importar, e nenhuma tela vazia convida a digitar', async () => {
  const { unmount } = render(<App />)
  const topo = within(document.querySelector<HTMLElement>('.topo')!)
  expect(topo.getByRole('button', { name: 'Importar save' })).toHaveClass('botao-principal')
  expect(topo.queryByRole('button', { name: /Registrar/ })).not.toBeInTheDocument()
  expect(within(screen.getByRole('contentinfo')).getByRole('button', { name: 'Registrar à mão' })).toBeInTheDocument()
  unmount()
  for (const rota of ['#/hoje', '#/elenco', '#/temporada', '#/historia', '#/mercado', '#/mercado/negociacoes']) {
    const tela = abrir(rota)
    const principal = within(screen.getByRole('main'))
    expect((await principal.findAllByRole('button', { name: 'Importar save' })).length, rota).toBeGreaterThan(0)
    expect(principal.queryByRole('button', { name: /Registrar/ }), rota).not.toBeInTheDocument()
    expect(principal.queryByText(/à mão/), rota).not.toBeInTheDocument()
    tela.unmount()
  }
})

test('de outra área, Importar save leva a Hoje e abre a escolha do arquivo', async () => {
  abrir('#/historia')
  let abriu = 0
  const original = HTMLInputElement.prototype.click
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') abriu++; else original.call(this) }
  try {
    await userEvent.click(within(document.querySelector<HTMLElement>('.topo')!).getByRole('button', { name: 'Importar save' }))
    await waitFor(() => expect(abriu).toBe(1))
    expect(window.location.hash).toBe('#/hoje')
  } finally {
    HTMLInputElement.prototype.click = original
  }
})
