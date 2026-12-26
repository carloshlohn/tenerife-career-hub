import { useEffect } from 'react'
import { atalhoRLigado } from './atalhoR'

const EDITAVEL = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])'

/** R registra e Ctrl+K busca. Com um painel aberto, nenhum dos dois abre outro por cima. */
export function useAtalhos({ registrar, buscar }: { registrar: () => void; buscar: () => void }) {
  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      const tecla = evento.key.toLowerCase()
      const comando = evento.ctrlKey || evento.metaKey
      const busca = tecla === 'k' && comando && !evento.altKey && !evento.shiftKey
      const registro = tecla === 'r' && !comando && !evento.altKey && atalhoRLigado()
      if (!busca && !registro) return
      if (registro && evento.target instanceof Element && evento.target.closest(EDITAVEL)) return
      // Sem isto, o Chrome leva Ctrl+K para a barra de endereço.
      evento.preventDefault()
      if (evento.repeat || document.querySelector('[aria-modal="true"]')) return
      if (busca) buscar()
      else registrar()
    }
    document.addEventListener('keydown', aoTeclar)
    return () => document.removeEventListener('keydown', aoTeclar)
  }, [registrar, buscar])
}
