import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { db } from '../../dados/banco'
import { prepararPrevia } from '../../importadores/aplicar'
import { salvarNaData } from '../../importadores/carreira.test-util'
import { Previa } from './Previa'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test('avisa quando as estatísticas do save não puderam ser lidas', async () => {
  const previa = await prepararPrevia(
    await salvarNaData('2026-10-15', (r) => Object.assign(r, { estatisticasLidas: false, partidas: [], classificacao: [] })),
  )
  render(
    <Previa
      previa={previa} moeda="$" corrigidos={new Map()} aoMudar={() => {}}
      escolhas={{ transferenciasAceitas: [], arquivarPosteriores: false }}
    />,
  )
  expect(screen.getByText(/As estatísticas deste save não puderam ser lidas/)).toBeInTheDocument()
})
