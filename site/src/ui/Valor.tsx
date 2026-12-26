import type { ReactNode } from 'react'

export const NAO_INFORMADO = 'não informado'

/** Mostra o valor ou "não informado". Zero é um valor. */
export function Valor({ children }: { children: ReactNode }) {
  if (children === null || children === undefined) return <span className="ausente">{NAO_INFORMADO}</span>
  return <>{children}</>
}
