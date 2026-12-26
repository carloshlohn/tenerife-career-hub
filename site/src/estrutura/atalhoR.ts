// O atalho de uma tecla só pode ser desligado (WCAG 2.1.4). Fica no navegador, como o tema, e vale na hora.
import { useSyncExternalStore } from 'react'

const CHAVE = 'atalho-r'
const ouvintes = new Set<() => void>()
/** A escolha que o navegador não deixou salvar: vale até fechar a página. */
let soNestaVisita: boolean | null = null

export function atalhoRLigado(): boolean {
  if (soNestaVisita !== null) return soNestaVisita
  try {
    return localStorage.getItem(CHAVE) !== 'desligado'
  } catch {
    return true
  }
}

/** Devolve se a escolha ficou salva. Sem salvar, ela vale do mesmo jeito até fechar a página. */
export function ligarAtalhoR(ligado: boolean): boolean {
  try {
    if (ligado) localStorage.removeItem(CHAVE)
    else localStorage.setItem(CHAVE, 'desligado')
    soNestaVisita = null
  } catch {
    soNestaVisita = ligado
  }
  for (const avisar of ouvintes) avisar()
  return soNestaVisita === null
}

function assinar(avisar: () => void) {
  ouvintes.add(avisar)
  return () => ouvintes.delete(avisar)
}

export const useAtalhoR = () => useSyncExternalStore(assinar, atalhoRLigado)
