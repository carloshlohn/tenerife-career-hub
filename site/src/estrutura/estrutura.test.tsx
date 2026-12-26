import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test } from 'vitest'
import { escolherTema } from '../ui/tema'
import { Busca } from './Busca'
import { FONTES } from './fontesDeBusca'
import { Rodape } from './Rodape'

afterEach(() => {
  escolherTema('automatico')
  FONTES.length = 1
})

test('o rodapé troca o tema na hora', async () => {
  render(<Rodape />)
  const tema = screen.getByLabelText('Tema do site')
  expect(tema).toHaveDisplayValue('Automático')
  await userEvent.selectOptions(tema, 'Noturno')
  expect(document.documentElement).toHaveAttribute('data-tema', 'noturno')
})

test('a busca junta outra fonte, mesmo demorada, e descarta a resposta de um termo antigo', async () => {
  const respostas: Record<string, (nomes: string[]) => void> = {}
  FONTES.push({
    nome: 'Jogadores',
    buscar: (termo) =>
      new Promise((responder) => {
        respostas[termo] = (nomes) => responder(nomes.map((n) => ({ chave: n, nome: n, detalhe: 'Volante', href: '#/elenco/1' })))
      }),
  })
  render(<Busca aoFechar={() => {}} />)
  await userEvent.type(screen.getByRole('searchbox'), 'zé')
  expect(screen.queryByText(/Nada encontrado/)).not.toBeInTheDocument()
  respostas.ze!(['Zé Inventado'])
  expect(await screen.findByRole('link', { name: /Zé Inventado/ })).toBeInTheDocument()
  respostas.z!(['Zico Falso'])
  await Promise.resolve()
  expect(screen.queryByRole('link', { name: /Zico/ })).not.toBeInTheDocument()
})

test('uma fonte que falha na hora não derruba as outras', async () => {
  FONTES.unshift({ nome: 'Quebrada', buscar: () => { throw new Error('falhou') } })
  try {
    render(<Busca aoFechar={() => {}} />)
    await userEvent.type(screen.getByRole('searchbox'), 'mercado')
    expect(screen.getByRole('link', { name: /Mercado/ })).toBeInTheDocument()
  } finally {
    FONTES.shift()
  }
})
