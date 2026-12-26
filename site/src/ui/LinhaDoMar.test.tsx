import { render, screen } from '@testing-library/react'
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
