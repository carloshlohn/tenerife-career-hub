import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'
import { db } from './banco'
import { novoRegistro, type Meta } from './modelos'
import { repos } from './repositorios'
import { useRepo } from './useRepo'

const meta = (id: string, temporadaId = 't1'): Meta => ({
  ...novoRegistro('jogo', 'manual'),
  id,
  temporadaId,
  descricao: 'Subir',
  situacao: 'aberta',
})

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test('carrega e se atualiza quando os dados mudam, mesmo depois de ler a base', async () => {
  await repos.base.salvar({ ...novoRegistro('jogo', 'importada'), id: 'base', dataCarreira: '2026-07-01', jogadores: [] })
  const { result } = renderHook(() =>
    useRepo(async () => {
      await repos.base.obter('base')
      return repos.metas.listar()
    }),
  )
  expect(result.current.carregando).toBe(true)
  await waitFor(() => expect(result.current.dados).toEqual([]))
  expect(result.current.carregando).toBe(false)
  // Deixa a consulta assentar: daqui em diante, só a mudança em `metas` pode disparar outra.
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

  await act(() => repos.metas.salvar(meta('a')))
  await waitFor(() => expect(result.current.dados).toHaveLength(1))
})

test('refaz a consulta quando as dependências mudam', async () => {
  await repos.metas.salvar([meta('a', 't1'), meta('b', 't2')])
  const { result, rerender } = renderHook(
    (temporada: string) =>
      useRepo(async () => (await repos.metas.listar()).filter((m) => m.temporadaId === temporada), [temporada]),
    { initialProps: 't1' },
  )
  await waitFor(() => expect(result.current.dados?.map((m) => m.id)).toEqual(['a']))
  rerender('t2')
  await waitFor(() => expect(result.current.dados?.map((m) => m.id)).toEqual(['b']))
})

test('entrega o erro para a tela mostrar, sem derrubá-la', async () => {
  const { result } = renderHook(() => useRepo(() => Promise.reject(new Error('falhou'))))
  await waitFor(() => expect(result.current.erro?.message).toBe('falhou'))
  expect(result.current.carregando).toBe(false)
  expect(result.current.dados).toBeUndefined()
})
