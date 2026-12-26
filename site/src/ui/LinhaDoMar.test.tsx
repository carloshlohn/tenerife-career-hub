import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { partida } from '../dados/backup.test-util'
import type { Jogado } from '../dominio/mar'
import { LinhaDoMar } from './LinhaDoMar'

const jogos = [
  { ...partida('a', ''), adversario: 'Marejada', mando: 'casa', golsPro: 2, golsContra: 0 },
  { ...partida('b', ''), adversario: 'Ventisca', mando: 'fora', golsPro: 1, golsContra: 1, data: null },
  { ...partida('c', ''), adversario: 'Salitre', mando: 'casa', golsPro: 0, golsContra: 1 },
] as Jogado[]

test('descreve cada jogo, com o resultado escrito', () => {
  render(<LinhaDoMar jogos={jogos} aoAbrir={() => {}} />)
  expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual([
    'Jogo 1: vitória, Tenerife 2, Marejada 0, em casa, 20 de agosto',
    'Jogo 2: empate, Tenerife 1, Ventisca 1, fora',
    'Jogo 3: derrota, Tenerife 0, Salitre 1, em casa, 20 de agosto',
  ])
  expect(screen.getByText(/3 de 42 jogos da liga: 1 vitória, 1 empate e 1 derrota/)).toBeInTheDocument()
})

test('um Tab entra no último jogo, as setas andam e Enter abre', async () => {
  const aoAbrir = vi.fn()
  render(<LinhaDoMar jogos={jogos} aoAbrir={aoAbrir} />)
  await userEvent.tab()
  expect(screen.getByRole('button', { name: /^Jogo 3/ })).toHaveFocus()
  await userEvent.keyboard('{ArrowRight}{ArrowLeft}')
  expect(screen.getByRole('button', { name: /^Jogo 2/ })).toHaveFocus()
  expect(screen.getByText('Tenerife 1 x 1 Ventisca')).toBeInTheDocument()
  await userEvent.keyboard('{Enter}')
  expect(aoAbrir).toHaveBeenCalledWith(jogos[1])
  await userEvent.keyboard('{Home}')
  expect(screen.getByRole('button', { name: /^Jogo 1/ })).toHaveFocus()
  await userEvent.tab()
  expect(document.body).toHaveFocus()
})

test('sem jogos, diz quantas rodadas faltam e não oferece nada para abrir', () => {
  render(<LinhaDoMar jogos={[]} aoAbrir={() => {}} />)
  expect(screen.getByText(/Faltam 42 rodadas/)).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

test('jogos disputados sem placar são ditos à parte, e os lidos perdem o número, que não se sabe', () => {
  render(<LinhaDoMar jogos={jogos} semPlacar={17} aoAbrir={() => {}} />)
  expect(screen.getByText(/3 jogos da liga com placar/)).toHaveTextContent(/17 já disputados sem placar conhecido.*Faltam 22 rodadas/)
  expect(screen.getByText('17 jogos já disputados sem placar conhecido')).toBeInTheDocument()
  expect(screen.getAllByRole('button')[0]).toHaveAccessibleName(/^Jogo: vitória/)
})

test('a rolagem causada pelo foco mantém a dica; a do usuário a apaga', async () => {
  const { container } = render(<LinhaDoMar jogos={jogos} aoAbrir={() => {}} />)
  const faixa = container.querySelector('.mar-rolagem')!
  await userEvent.tab()
  fireEvent.scroll(faixa)
  expect(screen.getByText('Tenerife 0 x 1 Salitre')).toBeInTheDocument()
  await userEvent.tab()
  await userEvent.hover(screen.getByRole('button', { name: /^Jogo 1/ }))
  expect(screen.getByText('Tenerife 2 x 0 Marejada')).toBeInTheDocument()
  fireEvent.scroll(faixa)
  expect(screen.queryByText('Tenerife 2 x 0 Marejada')).not.toBeInTheDocument()
})

test('reler os mesmos jogos não desfaz a rolagem; um jogo novo leva a ele', () => {
  const { container, rerender } = render(<LinhaDoMar jogos={jogos} aoAbrir={() => {}} />)
  const faixa = container.querySelector('.mar-rolagem')!
  faixa.scrollLeft = 5
  rerender(<LinhaDoMar jogos={jogos.map((j) => ({ ...j }))} aoAbrir={() => {}} />)
  expect(faixa.scrollLeft).toBe(5)
  rerender(<LinhaDoMar jogos={[...jogos, { ...jogos[0]!, id: 'd' }]} aoAbrir={() => {}} />)
  expect(faixa.scrollLeft).not.toBe(5)
})

test('uma rodada só é dita no singular', () => {
  render(<LinhaDoMar jogos={jogos.slice(0, 1)} semPlacar={40} aoAbrir={() => {}} />)
  expect(screen.getByText(/1 jogo da liga com placar/)).toHaveTextContent(/Falta 1 rodada\./)
  cleanup()
  render(<LinhaDoMar jogos={jogos.slice(0, 1)} semPlacar={1} aoAbrir={() => {}} />)
  expect(screen.getByText(/1 jogo da liga com placar/)).toHaveTextContent(/Outro 1 já disputado sem placar/)
})
