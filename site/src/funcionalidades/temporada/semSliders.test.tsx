// Os sliders estão desligados: nenhuma tela os cita, e o que foi salvo continua guardado e no backup.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, test } from 'vitest'
import { App } from '../../App'
import { exportar, registrosComProblema, restaurar } from '../../dados/backup'
import { exemplos } from '../../dados/backup.test-util'
import { db } from '../../dados/banco'
import { repos } from '../../dados/repositorios'
import { temporadaNova } from '../../dominio/temporada'

beforeEach(async () => {
  await db.delete()
  await db.open()
  window.location.hash = ''
})

const semCitar = () => expect(document.body.textContent).not.toMatch(/slider/i)

test('o endereço antigo da página leva à Temporada, que não os cita', async () => {
  window.location.hash = '#/temporada/sliders'
  render(<App />)
  await waitFor(() => expect(window.location.hash).toBe('#/temporada'))
  expect(await screen.findByRole('heading', { level: 2, name: 'Finanças' })).toBeInTheDocument()
  semCitar()
})

test('a página de um jogo com versão marcada e a busca não os citam', async () => {
  await repos.temporadas.salvar({ ...temporadaNova('2026-07-01'), id: 't1' })
  await repos.sliders.salvar(exemplos().sliders)
  await repos.partidas.salvar(exemplos().partidas)
  window.location.hash = '#/temporada/jogo/p1'
  render(<App />)
  expect(await screen.findByText('virada no fim')).toBeInTheDocument()
  semCitar()
  await userEvent.keyboard('{Control>}k{/Control}')
  await userEvent.type(screen.getByRole('searchbox'), 'slider')
  expect(within(screen.getByRole('dialog')).queryByRole('link')).not.toBeInTheDocument()
})

test('o que foi salvo sobrevive ao backup, e um registro torto é apontado sem citá-los', async () => {
  const { sliders } = exemplos()
  await repos.sliders.salvar(sliders)
  await repos.preferencias.salvar({ ...exemplos().preferencias, id: 'sliders-conferidos', valor: { padrao: ['x'] } })
  const copia = await exportar()
  await repos.sliders.remover(sliders.id)
  await restaurar(copia)
  expect(await repos.sliders.listar()).toEqual([sliders])
  expect((await repos.preferencias.obter('sliders-conferidos'))?.valor).toEqual({ padrao: ['x'] })

  await repos.sliders.salvar({ ...sliders, minutosPorTempo: Number.NaN })
  const [problema] = await registrosComProblema()
  expect(problema).toBeDefined()
  expect(problema).not.toMatch(/slider/i)
})
