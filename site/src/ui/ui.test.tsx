import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { expect, test, vi } from 'vitest'
import { FORMACOES } from '../dominio/formacoes'
import { Campo, NUMEROS } from './Campo'
import { Painel } from './Painel'
import { Rotulo } from './Rotulo'
import { Tabela, type Coluna } from './Tabela'
import { Valor } from './Valor'

test.each([
  ['real', 'manual', 'História real'],
  ['jogo', 'importada', 'Dado do jogo'],
  ['jogo', 'gerada', 'Dado do jogo'],
  ['jogo', 'manual', 'Registrado por você'],
  ['ficcao', 'gerada', 'Ficção'],
] as const)('rótulo de %s e %s: %s', (natureza, entrada, texto) => {
  render(<Rotulo natureza={natureza} entrada={entrada} />)
  expect(screen.getByText(texto)).toBeInTheDocument()
})

test('valor ausente mostra "não informado", e zero continua zero', () => {
  const { container, rerender } = render(<Valor>{null}</Valor>)
  expect(container).toHaveTextContent('não informado')
  rerender(<Valor>{0}</Valor>)
  expect(container.textContent).toBe('0')
})

interface Linha { id: number; nome: string; overall: number | null }
const colunas: Coluna<Linha>[] = [
  { chave: 'nome', titulo: 'Nome', valor: (l) => l.nome },
  { chave: 'overall', titulo: 'Overall', valor: (l) => l.overall, numerica: true },
]
const linhas: Linha[] = [
  { id: 1, nome: 'Bento Falcão', overall: 70 },
  { id: 2, nome: 'Álvaro Prado', overall: null },
  { id: 3, nome: 'Caio Serra', overall: 64 },
]
const nomes = () =>
  screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('rowheader').textContent)

test('tabela mostra "não informado" e ordena com os ausentes sempre no fim', async () => {
  render(
    <Tabela legenda="Elenco" colunas={colunas} linhas={linhas} idLinha={(l) => l.id} ordem={{ chave: 'nome', sentido: 'crescente' }} />,
  )
  expect(nomes()).toEqual(['Álvaro Prado', 'Bento Falcão', 'Caio Serra'])
  expect(screen.getByRole('cell', { name: 'não informado' })).toBeInTheDocument()
  const cabecalho = () => screen.getByRole('columnheader', { name: 'Overall' })
  await userEvent.click(within(cabecalho()).getByRole('button'))
  expect(cabecalho()).toHaveAttribute('aria-sort', 'descending')
  expect(nomes()).toEqual(['Bento Falcão', 'Caio Serra', 'Álvaro Prado'])
  await userEvent.click(within(cabecalho()).getByRole('button'))
  expect(cabecalho()).toHaveAttribute('aria-sort', 'ascending')
  expect(nomes()).toEqual(['Caio Serra', 'Bento Falcão', 'Álvaro Prado'])
})

test('tabela refaz a ordem quando o cálculo da coluna muda', () => {
  const com = (valor: (l: Linha) => number): Coluna<Linha>[] => [colunas[0]!, { chave: 'encaixe', titulo: 'Encaixe', valor }]
  const tabela = (c: Coluna<Linha>[]) => (
    <Tabela legenda="Busca" colunas={c} linhas={linhas} idLinha={(l) => l.id} ordem={{ chave: 'encaixe', sentido: 'decrescente' }} />
  )
  const { rerender } = render(tabela(com((l) => l.id)))
  expect(nomes()).toEqual(['Caio Serra', 'Álvaro Prado', 'Bento Falcão'])
  rerender(tabela(com((l) => -l.id)))
  expect(nomes()).toEqual(['Bento Falcão', 'Álvaro Prado', 'Caio Serra'])
})

test('tabela com 22 mil linhas desenha poucas, e o teclado chega à última e a abre', async () => {
  const muitas = Array.from({ length: 22_000 }, (_, i) => ({ id: i, nome: `Jogador ${i}`, overall: 50 }))
  const aoAbrir = vi.fn()
  render(<Tabela legenda="Base" colunas={colunas} linhas={muitas} idLinha={(l) => l.id} aoAbrir={aoAbrir} />)
  expect(screen.getAllByRole('row').length).toBeLessThan(80)
  expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '22001')
  screen.getByRole('button', { name: 'Jogador 0' }).focus()
  await userEvent.keyboard('{ArrowDown}{End}')
  expect(screen.getByRole('button', { name: 'Jogador 21999' })).toHaveFocus()
  await userEvent.keyboard('{Enter}')
  expect(aoAbrir).toHaveBeenCalledExactlyOnceWith(muitas[21_999])
})

test('clicar em qualquer célula abre a linha, menos num controle próprio dela', async () => {
  const aoAbrir = vi.fn()
  const comBotao: Coluna<Linha>[] = [
    ...colunas,
    { chave: 'acao', titulo: 'Ação', valor: () => '', celula: () => <button>Observar</button> },
  ]
  render(<Tabela legenda="Elenco" colunas={comBotao} linhas={linhas.slice(0, 1)} idLinha={(l) => l.id} aoAbrir={aoAbrir} />)
  await userEvent.click(screen.getByRole('button', { name: 'Observar' }))
  expect(aoAbrir).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('cell', { name: '70' }))
  expect(aoAbrir).toHaveBeenCalledTimes(1)
})

test('tabela vazia mantém o cabeçalho e mostra o aviso', () => {
  render(<Tabela legenda="Elenco" colunas={colunas} linhas={[]} idLinha={(l) => l.id} vazio="Nenhum jogador" />)
  expect(screen.getByRole('columnheader', { name: 'Nome' })).toBeInTheDocument()
  expect(screen.getByText('Nenhum jogador')).toBeInTheDocument()
})

test('campo entrega cada posição à função e avisa qual foi escolhida', async () => {
  const aoEscolher = vi.fn()
  render(
    <Campo formacao="4-4-2" conteudo={(p) => `titular ${p.chave}`} titulo={(p) => `Nome de ${p.chave}`} selecionada="gol" aoEscolher={aoEscolher} />,
  )
  expect(screen.getAllByRole('button')).toHaveLength(11)
  expect(screen.getByRole('button', { name: /Goleiro.*titular gol/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByTitle('Nome de gol')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /Lateral esquerdo/ }))
  expect(aoEscolher).toHaveBeenCalledWith(expect.objectContaining({ chave: 'le', posicao: 'LB' }))
})

test('painel prende o Tab, fecha pelo botão e devolve o foco', async () => {
  function Exemplo() {
    const [aberto, setAberto] = useState(false)
    return (
      <>
        <button onClick={() => setAberto(true)}>Abrir</button>
        {aberto && (
          <Painel titulo="Detalhe" aoFechar={() => setAberto(false)}>
            <button>Último</button>
          </Painel>
        )}
      </>
    )
  }
  render(<Exemplo />)
  await userEvent.click(screen.getByRole('button', { name: 'Abrir' }))
  const fundo = screen.getByText('Abrir').parentElement!
  expect(fundo).toHaveAttribute('inert')
  expect(document.documentElement.style.overflow).toBe('hidden')
  const fechar = screen.getByRole('button', { name: 'Fechar' })
  const ultimo = screen.getByRole('button', { name: 'Último' })
  ultimo.focus()
  await userEvent.tab()
  expect(fechar).toHaveFocus()
  await userEvent.tab({ shift: true })
  expect(ultimo).toHaveFocus()
  await userEvent.click(fechar)
  expect(fundo).not.toHaveAttribute('inert')
  expect(document.documentElement.style.overflow).toBe('')
  expect(screen.getByRole('button', { name: 'Abrir' })).toHaveFocus()
})

test('as camisas de cada formação vão de 1 a 11, sem repetir, com o goleiro na 1', () => {
  for (const [formacao, numeros] of Object.entries(NUMEROS)) {
    expect([...numeros].sort((a, b) => a - b), formacao).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
    expect(FORMACOES[formacao as keyof typeof NUMEROS][numeros.indexOf(1)]!.chave).toBe('gol')
  }
})

test('campo mostra o número e o detalhe de cada lugar, e o número informado vence o padrão', () => {
  render(<Campo formacao="4-4-2" conteudo={(p) => p.chave} detalhe={() => '66,9'} numero={(p) => (p.chave === 'gol' ? 13 : null)} />)
  const gol = screen.getAllByRole('listitem')[0]!
  expect(gol).toHaveTextContent('13')
  expect(gol).toHaveTextContent('GOL 66,9')
  expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('3')
})
