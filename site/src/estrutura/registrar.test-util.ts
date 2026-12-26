import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

/** Registrar à mão fica no pé da página: abre a escolha e, nela, o tipo. */
export async function abrirRegistro(tipo: 'Jogo' | 'Transferência' | 'Jogador') {
  await userEvent.click(await screen.findByRole('button', { name: 'Registrar à mão' }))
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${tipo}`) }))
}
