import { useSyncExternalStore } from 'react'

/** Se a consulta de mídia vale agora; acompanha a janela. Sem `matchMedia` (testes), falso. */
export function useJanela(consulta: string): boolean {
  return useSyncExternalStore(
    (avisar) => {
      const midia = window.matchMedia?.(consulta)
      midia?.addEventListener('change', avisar)
      return () => midia?.removeEventListener('change', avisar)
    },
    () => window.matchMedia?.(consulta).matches ?? false,
  )
}
