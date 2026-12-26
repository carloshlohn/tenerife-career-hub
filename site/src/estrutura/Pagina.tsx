import type { ReactNode } from 'react'

/** Faixa azul com o título, emendada no topo, e o conteúdo com margem. O foco vai ao título quando a área muda. */
export function Pagina({ titulo, resumo, children }: { titulo: string; resumo: ReactNode; children: ReactNode }) {
  return (
    <>
      <header className="pagina-topo sobre-azul">
        <div>
          <h1 tabIndex={-1}>{titulo}</h1>
          <p>{resumo}</p>
        </div>
      </header>
      <div className="pagina-corpo">{children}</div>
    </>
  )
}

/** Lista de assuntos: o nome à esquerda, o conteúdo à direita, uma divisória entre eles. */
export function Assunto({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="assunto">
      <h2>{titulo}</h2>
      <div>{children}</div>
    </section>
  )
}

/** Estado vazio: o que falta e o que fazer. `titulo`, em letra de placar, é para quando ele ocupa a tela. */
export function Vazio({ titulo, children, acao }: { titulo?: string; children: ReactNode; acao: ReactNode }) {
  return (
    <div className="vazio">
      {titulo && <p className="vazio-titulo">{titulo}</p>}
      <p>{children}</p>
      {acao}
    </div>
  )
}
