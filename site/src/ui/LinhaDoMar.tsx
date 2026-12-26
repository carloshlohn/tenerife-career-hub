import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { diaEMes } from '../dominio/datas'
import type { Marcado } from '../dominio/proximos'
import { ALTURA_DO_MAR, desenharMar, LINHA_DAGUA, mesesQueFaltam, NOME_DO_RESULTADO, resultadoDe, RODADAS, rodadasQueFaltam, type Jogado } from '../dominio/mar'
import './LinhaDoMar.css'

interface Propriedades {
  /** Os jogos da liga, em ordem. */
  jogos: Jogado[]
  /** Quantos jogos da liga já foram disputados sem que se saiba o placar (ver `jogosSemPlacar`). */
  semPlacar?: number
  /** Os próximos da liga, em ordem: dão a data e o mando de cada rodada que falta. */
  proximos?: Marcado[]
  aoAbrir: (jogo: Jogado) => void
}

const SEM_PROXIMOS: Marcado[] = []

const onde = (jogo: Pick<Jogado, 'mando' | 'data'>) => `${jogo.mando === 'casa' ? 'em casa' : 'fora'}${jogo.data ? `, ${diaEMes(jogo.data)}` : ''}`
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const avisoSemPlacar = (n: number) => `${plural(n, 'jogo já disputado', 'jogos já disputados')} sem placar conhecido`

/** O mesmo que o desenho mostra, em uma frase. */
function resumo(jogos: Jogado[], semPlacar: number, proximo: Marcado | undefined): string {
  const seguinte = proximo ? ` Próximo: ${proximo.adversario}, ${onde(proximo)}.` : ''
  const total = Math.max(RODADAS, jogos.length)
  const restam = rodadasQueFaltam(jogos.length, semPlacar)
  const faltam = `${restam === 1 ? 'Falta' : 'Faltam'} ${plural(restam, 'rodada', 'rodadas')}.`
  if (jogos.length === 0) {
    return semPlacar === 0 ? `Nenhum jogo da liga ainda. ${faltam}${seguinte}` : `${avisoSemPlacar(semPlacar)}. ${faltam}${seguinte}`
  }
  const quantos = (r: string) => jogos.filter((j) => resultadoDe(j) === r).length
  return (
    (semPlacar === 0
      ? `${jogos.length} de ${plural(total, 'jogo', 'jogos')} da liga: `
      : `${plural(jogos.length, 'jogo', 'jogos')} da liga com placar: `) +
    `${plural(quantos('V'), 'vitória', 'vitórias')}, ` +
    `${plural(quantos('E'), 'empate', 'empates')} e ${plural(quantos('D'), 'derrota', 'derrotas')}. ` +
    (semPlacar === 0
      ? ''
      : `${semPlacar === 1 ? 'Outro 1 já disputado' : `Outros ${semPlacar} já disputados`} sem placar conhecido, no começo da linha, sem ordem conhecida. ${faltam} `) +
    `No desenho, casa é crista e fora é vale. Use as setas para ir de um jogo a outro.${seguinte}`
  )
}

/**
 * A borda entre o azul do topo e a página: a temporada da liga, jogo a jogo. Fica logo abaixo de um bloco azul.
 * Um Tab entra na linha; as setas, Home e End andam pelos jogos; Enter abre.
 */
export function LinhaDoMar({ jogos, semPlacar = 0, proximos = SEM_PROXIMOS, aoAbrir }: Propriedades) {
  const moldura = useRef<HTMLDivElement>(null)
  const rolagem = useRef<HTMLDivElement>(null)
  const [janela, setJanela] = useState(() => document.documentElement.clientWidth)
  const [ativo, setAtivo] = useState<number | null>(null)
  const [dica, setDica] = useState<{ indice: number; x: number } | null>(null)
  const mar = useMemo(() => desenharMar(jogos, janela, semPlacar), [jogos, janela, semPlacar])
  const datados = proximos.filter((p) => p.data !== null)
  const meses = mesesQueFaltam(mar, datados.map((p) => p.data!))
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

  // Em janela estreita, começa no último jogo, com as próximas rodadas à vista. Reler os mesmos jogos não mexe na
  // rolagem de quem já andou pela linha.
  const idDoUltimo = jogos.at(-1)?.id
  useEffect(() => {
    const x = mar.pontos.at(-1)?.x
    if (rolagem.current) rolagem.current.scrollLeft = x === undefined ? 0 : x + 4 * mar.passo - janela
  }, [idDoUltimo, jogos.length, semPlacar, janela])

  function mostrar(indice: number) {
    setDica({ indice, x: mar.pontos[indice]!.x - rolagem.current!.scrollLeft })
  }

  /** Ao rolar, a dica do jogo em foco acompanha o jogo; a do mouse some. */
  function aoRolar() {
    if (!dica) return
    const emFoco = rolagem.current!.querySelectorAll('button')[dica.indice] === document.activeElement
    const x = mar.pontos[dica.indice]!.x - rolagem.current!.scrollLeft
    setDica(emFoco && x >= 0 && x <= janela ? { ...dica, x } : null)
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
      <p className="so-leitor">{resumo(jogos, semPlacar, proximos[0])}</p>
      <div className="mar-rolagem" ref={rolagem} onScroll={aoRolar}>
        <div className="mar-desenho" style={{ width: mar.largura, height: ALTURA_DO_MAR }}>
          <svg width={mar.largura} height={ALTURA_DO_MAR} aria-hidden="true">
            <path className="mar-azul" d={mar.azul} />
            {mar.semPlacar.map((x) => (
              <circle key={x} className="mar-sem-placar" cx={x} cy={LINHA_DAGUA} r={Math.min(5, mar.passo * 0.36)} />
            ))}
            {mar.faltam.map(({ x, indice }, i) => {
              // Sem a data no save, casa e fora se alternam.
              const fora = datados[i] ? datados[i].mando === 'fora' : indice % 2 === 1
              return (
                <path
                  key={indice}
                  className={fora ? 'mar-traco mar-traco-baixo' : 'mar-traco'}
                  d={`M${x},${LINHA_DAGUA}v${fora ? 14 : -14}`}
                />
              )
            })}
            {meses.map(({ x, mes }) => <text key={mes} className="mar-mes" x={x} y={LINHA_DAGUA + 34}>{mes}</text>)}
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
                        `Jogo${semPlacar === 0 ? ` ${i + 1}` : ''}: ${NOME_DO_RESULTADO[resultado]}, Tenerife ${jogo.golsPro}, ` +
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
      {semPlacar > 0 && (
        <p className="mar-legenda" aria-hidden="true">
          <svg width="12" height="12"><circle className="mar-sem-placar" cx="6" cy="6" r="4.5" /></svg>
          <span>{avisoSemPlacar(semPlacar)}</span>
        </p>
      )}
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
