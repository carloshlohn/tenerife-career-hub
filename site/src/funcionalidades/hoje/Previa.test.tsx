import { render, screen } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { db } from '../../dados/banco'
import { repos } from '../../dados/repositorios'
import { aplicar, prepararPrevia } from '../../importadores/aplicar'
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

test('reimportar para completar as verbas diz isso, e só da segunda vez nada muda', async () => {
  const escolhas = { transferenciasAceitas: [], arquivarPosteriores: false }
  const ler = async () => prepararPrevia(await salvarNaData('2026-10-15', (r) => (r.partidas = [])))
  await aplicar(await ler(), escolhas)
  const { verba: _, verbaInicial: __, verbaSalarial: ___, ...antiga } = (await repos.importacoes.listar())[0]!
  await repos.importacoes.salvar(antiga)
  const mostrar = async () => {
    const previa = { ...(await ler()), jogosFaltando: 0, notasPodemFaltar: [], arquivo: { ...(await ler()).arquivo, descartados: 0 } }
    previa.arquivo.dados.avisos = []
    return render(<Previa previa={previa} moeda="$" corrigidos={new Map()} aoMudar={() => {}} escolhas={escolhas} />)
  }
  const { unmount } = await mostrar()
  expect(screen.getByText(/Vai completar as verbas deste save/)).toBeInTheDocument()
  expect(screen.queryByText(/Nada mudou/)).not.toBeInTheDocument()
  unmount()

  await aplicar(await ler(), escolhas)
  await mostrar()
  expect(screen.queryByText(/Vai completar/)).not.toBeInTheDocument()
  expect(screen.getByText(/Nada mudou/)).toBeInTheDocument()
})
