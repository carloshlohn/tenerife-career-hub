import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Botao } from '../ui/Botao'
import { Painel } from '../ui/Painel'
import { FONTES, simples, type ResultadoDeBusca } from './fontesDeBusca'

interface Grupo {
  nome: string
  termo: string
  resultados: ResultadoDeBusca[]
}

/** Pergunta a todas as fontes; a resposta que chega depois de o termo mudar é descartada. */
function useResultados(termo: string) {
  const [grupos, setGrupos] = useState<(Grupo | null)[]>([])
  useEffect(() => {
    let valendo = true
    FONTES.forEach((fonte, i) => {
      const guardar = (resultados: ResultadoDeBusca[]) => {
        if (valendo) setGrupos((atuais) => Object.assign([...atuais], { [i]: { nome: fonte.nome, termo, resultados } }))
      }
      // Uma fonte que falha, na hora ou depois, não derruba as outras.
      let resposta: ReturnType<typeof fonte.buscar>
      try {
        resposta = fonte.buscar(termo)
      } catch {
        resposta = []
      }
      if (resposta instanceof Promise) resposta.then(guardar, () => guardar([]))
      else guardar(resposta)
    })
    return () => { valendo = false }
  }, [termo])
  const prontos = grupos.filter((g) => g?.termo === termo) as Grupo[]
  return { grupos: prontos.filter((g) => g.resultados.length > 0), pronto: prontos.length === FONTES.length }
}

/** Busca geral, com os resultados agrupados por fonte. */
export function Busca({ aoFechar }: { aoFechar: () => void }) {
  const [termo, setTermo] = useState('')
  const campo = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const { grupos, pronto } = useResultados(simples(termo))
  const total = grupos.reduce((soma, g) => soma + g.resultados.length, 0)

  function navegar(evento: KeyboardEvent) {
    const links = [...(lista.current?.querySelectorAll('a') ?? [])]
    const atual = links.indexOf(document.activeElement as HTMLAnchorElement)
    if (evento.key === 'Enter' && atual === -1 && evento.target === campo.current) {
      evento.preventDefault()
      links[0]?.click()
    } else if (evento.key === 'ArrowDown') {
      evento.preventDefault()
      links[Math.min(atual + 1, links.length - 1)]?.focus()
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault()
      if (atual > 0) links[atual - 1]?.focus()
      else campo.current?.focus()
    }
  }

  return (
    <Painel titulo="Buscar" aoFechar={aoFechar}>
      <div className="busca" onKeyDown={navegar}>
        <label htmlFor="busca-geral">Buscar no site</label>
        <input
          id="busca-geral"
          ref={campo}
          type="search"
          className="controle"
          autoComplete="off"
          data-foco-inicial
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
        />
        <p className="so-leitor" role="status">
          {!pronto ? '' : total === 1 ? '1 resultado' : `${total} resultados`}
        </p>
        <div ref={lista}>
          {grupos.map((grupo) => (
            <section key={grupo.nome} aria-label={grupo.nome}>
              {FONTES.length > 1 && <h3>{grupo.nome}</h3>}
              <ul className="escolhas">
                {grupo.resultados.map((r) => (
                  <li key={r.chave}>
                    <a href={r.href} onClick={aoFechar}>
                      <strong>{r.nome}</strong>
                      <span>{r.detalhe}</span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        {pronto && total === 0 && (
          <div className="vazio">
            <p>Nada encontrado para “{termo}”.</p>
            <Botao onClick={() => { setTermo(''); campo.current?.focus() }}>Limpar busca</Botao>
          </div>
        )}
      </div>
    </Painel>
  )
}
