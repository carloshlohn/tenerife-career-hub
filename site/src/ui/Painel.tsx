import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Botao } from './Botao'
import './Painel.css'

const FOCAVEIS =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'

interface Propriedades {
  titulo: string
  aoFechar: () => void
  children: ReactNode
  /** Ações fixas no pé do painel. */
  rodape?: ReactNode
}

/**
 * Painel lateral. Existe enquanto estiver montado: `{aberto && <Painel … />}`. Nunca abra um sobre o outro.
 * O foco entra no elemento marcado com `data-foco-inicial` ou no próprio painel, e volta a quem o abriu.
 */
export function Painel({ titulo, aoFechar, children, rodape }: Propriedades) {
  const fundo = useRef<HTMLDivElement>(null)
  const painel = useRef<HTMLElement>(null)
  const idTitulo = useId()

  useLayoutEffect(() => {
    const anterior = document.activeElement
    const atras = [...document.body.children].filter((e) => e !== fundo.current && !e.hasAttribute('inert'))
    const raiz = document.documentElement
    const { overflow, paddingRight } = raiz.style
    // O lugar da barra de rolagem, que some: sem ele, a página atrás daria um salto.
    const barra = window.innerWidth - raiz.clientWidth
    for (const elemento of atras) elemento.setAttribute('inert', '')
    raiz.style.overflow = 'hidden'
    if (barra > 0) raiz.style.paddingRight = `${barra}px`
    const alvo = painel.current?.querySelector<HTMLElement>('[data-foco-inicial]') ?? painel.current
    alvo?.focus()
    return () => {
      for (const elemento of atras) elemento.removeAttribute('inert')
      raiz.style.overflow = overflow
      raiz.style.paddingRight = paddingRight
      // Só depois de tirar o inert: quem está inerte não recebe foco.
      if (anterior instanceof HTMLElement && anterior.isConnected) anterior.focus()
    }
  }, [])

  // Esc vale mesmo se o foco escapar, por exemplo quando o elemento focado some da tela.
  useEffect(() => {
    const aoTeclar = (evento: globalThis.KeyboardEvent) => {
      if (evento.key === 'Escape' && !evento.defaultPrevented) aoFechar()
    }
    document.addEventListener('keydown', aoTeclar)
    return () => document.removeEventListener('keydown', aoTeclar)
  }, [aoFechar])

  function prenderFoco(evento: KeyboardEvent) {
    if (evento.key !== 'Tab') return
    const itens = [...painel.current!.querySelectorAll<HTMLElement>(FOCAVEIS)].filter((e) => e.tabIndex >= 0)
    const primeiro = itens[0]
    const ultimo = itens.at(-1)
    const atual = document.activeElement
    if (evento.shiftKey && (atual === primeiro || atual === painel.current)) {
      evento.preventDefault()
      ultimo?.focus()
    } else if (!evento.shiftKey && atual === ultimo) {
      evento.preventDefault()
      primeiro?.focus()
    }
  }

  return createPortal(
    <div ref={fundo} className="painel-fundo" onMouseDown={(e) => e.target === e.currentTarget && aoFechar()}>
      <section
        ref={painel}
        className="painel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        tabIndex={-1}
        onKeyDown={prenderFoco}
      >
        <div className="painel-topo sobre-azul">
          <h2 id={idTitulo}>{titulo}</h2>
          <Botao tipo="discreto" onClick={aoFechar} aria-keyshortcuts="Escape" title="Atalho: Esc">
            Fechar
          </Botao>
        </div>
        <div className="painel-corpo">{children}</div>
        {rodape && <div className="painel-pe">{rodape}</div>}
      </section>
    </div>,
    document.body,
  )
}
