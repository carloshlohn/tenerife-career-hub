import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { diaEMes } from '../dominio/datas'
import { ALTURA_DO_MAR, desenharMar, LINHA_DAGUA, NOME_DO_RESULTADO, resultadoDe, RODADAS, type Jogado } from '../dominio/mar'
import './LinhaDoMar.css'

interface Propriedades {
  /** Os jogos da liga, em ordem. */
  jogos: Jogado[]
  aoAbrir: (jogo: Jogado) => void
}

const onde = (jogo: Jogado) => `${jogo.mando === 'casa' ? 'em casa' : 'fora'}${jogo.data ? `, ${diaEMes(jogo.data)}` : ''}`
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** O mesmo que o desenho mostra, em uma frase. */
function resumo(jogos: Jogado[]): string {
  const total = Math.max(RODADAS, jogos.length)
  if (jogos.length === 0) return `Nenhum jogo da liga ainda. Faltam ${total} rodadas.`
  const quantos = (r: string) => jogos.filter((j) => resultadoDe(j) === r).length
  return (
    `${jogos.length} de ${plural(total, 'jogo', 'jogos')} da liga: ${plural(quantos('V'), 'vitória', 'vitórias')}, ` +
    `${plural(quantos('E'), 'empate', 'empates')} e ${plural(quantos('D'), 'derrota', 'derrotas')}. ` +
    'No desenho, casa é crista e fora é vale. Use as setas para ir de um jogo a outro.'
  )
}

/**
 * A borda entre o azul do topo e a página: a temporada da liga, jogo a jogo. Fica logo abaixo de um bloco azul.
 * Um Tab entra na linha; as setas, Home e End andam pelos jogos; Enter abre.
 */
export function LinhaDoMar({ jogos, aoAbrir }: Propriedades) {
  const moldura = useRef<HTMLDivElement>(null)
  const rolagem = useRef<HTMLDivElement>(null)
  const [janela, setJanela] = useState(() => document.documentElement.clientWidth)
  const [ativo, setAtivo] = useState<number | null>(null)
  const [dica, setDica] = useState<{ indice: number; x: number } | null>(null)
  const mar = useMemo(() => desenharMar(jogos, janela), [jogos, janela])
  const ultimo = jogos.length - 1
  const atual = Math.min(ativo ?? ultimo, ultimo)

  useLayoutEffect(() => {
    const medir = () => setJanela(moldura.current!.clientWidth)
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(medir)
    observador.observe(moldura.current!)
    return () => observador.disconnect()
  }, [])

  // Em janela estreita, começa no último jogo, com as próximas rodadas à vista.
  useEffect(() => {
    const x = mar.pontos.at(-1)?.x
    if (rolagem.current) rolagem.current.scrollLeft = x === undefined ? 0 : x + 4 * mar.passo - janela
  }, [mar, janela])

  function mostrar(indice: number) {
    setDica({ indice, x: mar.pontos[indice]!.x - rolagem.current!.scrollLeft })
  }

  function navegar(evento: KeyboardEvent) {
    if (evento.key === 'Escape' && dica) return setDica(null)
    const destino = { ArrowRight: atual + 1, ArrowLeft: atual - 1, Home: 0, End: ultimo }[evento.key]
    if (destino === undefined) return
    evento.preventDefault()
    const proximo = Math.max(0, Math.min(ultimo, destino))
    setAtivo(proximo)
    rolagem.current?.querySelectorAll('button')[proximo]?.focus()
  }

  const daDica = dica && jogos[dica.indice]
  return (
    <div className="mar" ref={moldura} role="group" aria-label="Linha do mar: a temporada na liga">
      <p className="so-leitor">{resumo(jogos)}</p>
      <div className="mar-rolagem" ref={rolagem} onScroll={() => setDica(null)}>
        <div className="mar-desenho" style={{ width: mar.largura, height: ALTURA_DO_MAR }}>
          <svg width={mar.largura} height={ALTURA_DO_MAR} aria-hidden="true">
            <path className="mar-azul" d={mar.azul} />
            {mar.faltam.map(({ x, indice }) => (
              <path
                key={indice}
                className={indice % 2 ? 'mar-traco mar-traco-baixo' : 'mar-traco'}
                d={`M${x},${LINHA_DAGUA}v${indice % 2 ? 14 : -14}`}
              />
            ))}
          </svg>
          {jogos.length > 0 && (
            <ol onKeyDown={navegar}>
              {jogos.map((jogo, i) => {
                const resultado = resultadoDe(jogo)
                const { x, y } = mar.pontos[i]!
                return (
                  <li key={jogo.id} style={{ left: x, top: y, width: Math.min(mar.passo, 34) }}>
                    <button
                      type="button"
                      className={`mar-jogo mar-${resultado}`}
                      tabIndex={i === atual ? 0 : -1}
                      aria-label={
                        `Jogo ${i + 1}: ${NOME_DO_RESULTADO[resultado]}, Tenerife ${jogo.golsPro}, ` +
                        `${jogo.adversario} ${jogo.golsContra}, ${onde(jogo)}`
                      }
                      onClick={() => { setAtivo(i); setDica(null); aoAbrir(jogo) }}
                      onFocus={() => mostrar(i)}
                      onBlur={() => setDica(null)}
                      onMouseEnter={() => mostrar(i)}
                      onMouseLeave={() => setDica(null)}
                    >
                      <span aria-hidden="true">{resultado}</span>
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </div>
      {daDica && (
        <p
          className={`mar-dica ${daDica.mando === 'casa' ? 'mar-dica-acima' : 'mar-dica-abaixo'}`}
          aria-hidden="true"
          style={{ left: `clamp(110px, ${dica.x}px, calc(100% - 110px))`, top: mar.pontos[dica.indice]!.y }}
        >
          <strong>Tenerife {daDica.golsPro} x {daDica.golsContra} {daDica.adversario}</strong>
          <span>{onde(daDica)}</span>
        </p>
      )}
    </div>
  )
}
