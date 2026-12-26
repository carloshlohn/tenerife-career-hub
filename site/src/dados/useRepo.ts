// Leitura reativa para as telas: a consulta roda de novo quando os dados que ela leu mudam.
import { useLiveQuery } from 'dexie-react-hooks'
import type { DependencyList } from 'react'

export interface Consulta<T> {
  dados: T | undefined
  erro: Error | undefined
  carregando: boolean
}

/**
 * `const { dados, erro, carregando } = useRepo(() => repos.partidas.listar())`
 * A consulta só lê, e só por `repos`. Em `deps` vão os valores que ela usa; enquanto a nova consulta
 * não termina, continua o resultado anterior.
 */
export function useRepo<T>(consulta: () => Promise<T>, deps: DependencyList = []): Consulta<T> {
  const resultado = useLiveQuery(
    async (): Promise<{ dados?: T; erro?: Error }> => {
      try {
        return { dados: await consulta() }
      } catch (erro) {
        return { erro: erro as Error }
      }
    },
    [...deps],
  )
  return { dados: resultado?.dados, erro: resultado?.erro, carregando: resultado === undefined }
}
