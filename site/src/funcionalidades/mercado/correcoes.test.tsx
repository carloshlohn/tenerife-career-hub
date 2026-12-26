// "Ver todos" conta o mesmo que a sugestão, e o encaixe mínimo é da posição em que ela foi feita.
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import type { JogadorSave } from '../../contrato/arquivoSave'
import { db } from '../../dados/banco'
import { chaveJogador, novoRegistro } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { atributos, jogador } from '../../dominio/fabrica.test-util'
import { Mercado } from './Mercado'

const save = (id: number, dados: Partial<JogadorSave>) => jogador(id, dados as object) as JogadorSave
const fora = (id: number, dados: Partial<JogadorSave>) =>
  save(id, { clubeId: 9, clube: 'Clube Inventado', liga: 'Liga Inventada', salario: 2000, contratoAte: 2029, ...dados })
// O titular não tem atributos: a necessidade fica sem encaixe mínimo.
const SEM_ATRIBUTOS = Object.fromEntries(Object.keys(atributos(1)).map((a) => [a, null])) as JogadorSave['atributos']

beforeEach(async () => {
  await db.delete()
  await db.open()
  const importada = () => novoRegistro('jogo', 'importada')
  const titular = save(1, { nome: 'Titular Velho', posicoes: ['CM'], nascimento: '1992-01-01', salario: 5000, atributos: SEM_ATRIBUTOS })
  await repos.jogadores.salvar({
    ...importada(), id: chaveJogador(titular.id, titular.nascimento), jogadorId: 1, jogador: titular, noElenco: true,
    numero: null, nomeCorrigido: null,
  })
  await repos.taticas.salvar({ ...importada(), nome: '4-4-2', formacao: '4-4-2', titulares: { 'mc-e': 1 }, ativa: true })
  await repos.base.salvar({
    ...importada(), id: 'base', dataCarreira: '2026-07-01',
    jogadores: [
      titular,
      fora(10, { nome: 'Édson Prado', posicoes: ['CM'], atributos: atributos(60) }),
      fora(11, { nome: 'Rui Falcão', posicoes: ['CM'], atributos: SEM_ATRIBUTOS }),
    ],
  })
  window.location.hash = '#/mercado'
})

const verTodos = async () => {
  render(<Mercado />)
  const necessidade = (await screen.findByRole('button', { name: 'Édson Prado' })).closest('section')!
  expect(necessidade).toHaveTextContent('Um jogador serve.')
  window.location.hash = within(necessidade).getByRole('link', { name: 'Ver todos' }).getAttribute('href')!
  await screen.findByRole('button', { name: 'Tirar encaixe mínimo' })
}

test('sem encaixe mínimo na necessidade, "Ver todos" mostra a mesma quantidade da sugestão', async () => {
  await verTodos()
  expect(screen.getByRole('status')).toHaveTextContent('1 jogador.')
  expect(screen.getByText(/Só quem tem atributos para medir o encaixe, como na sugestão\./)).toBeInTheDocument()
})

test('ao mudar a posição, o encaixe mínimo da sugestão sai', async () => {
  await verTodos()
  await userEvent.selectOptions(screen.getByLabelText('Posição'), 'ST')
  expect(screen.queryByText(/como na sugestão/)).not.toBeInTheDocument()
})
