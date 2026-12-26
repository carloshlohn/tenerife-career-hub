// Linhas de evolução, um ponto por importação, num só eixo. A tabela equivalente fica em quem usa.
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import type { Ponto } from '../../dominio/estatisticas'
import { dataCurta } from './dadosElenco'

export interface Serie {
  chave: string
  nome: string
  /** Cor da série, de 1 a 4; não muda enquanto ela estiver no gráfico. */
  cor: number
  /** As mesmas datas, na mesma ordem, em todas as séries. */
  pontos: Ponto[]
}

const ALTURA = 190
const TOPO = 12
const FUNDO = ALTURA - 26
const ESQUERDA = 30
const ESPACO_ROTULO = 17
const LARGURA_MINIMA = 280

/** Faixa em múltiplos de 5, com pelo menos 10 pontos: uma mudança de 1 não parece um salto. */
function faixa(valores: number[]): [number, number] {
  const menor = Math.max(0, Math.floor((Math.min(...valores) - 1) / 5) * 5)
  const maior = Math.min(100, Math.ceil((Math.max(...valores) + 1) / 5) * 5)
  return maior - menor >= 10 ? [menor, maior] : menor >= 90 ? [90, 100] : [menor, menor + 10]
}

/** Trechos contínuos: um valor ausente separa um do outro. */
function trechos(pontos: Ponto[]): { indice: number; valor: number }[][] {
  const partes: { indice: number; valor: number }[][] = [[]]
  pontos.forEach(({ valor }, indice) => {
    if (valor === null) partes.push([])
    else partes.at(-1)!.push({ indice, valor })
  })
  return partes.filter((parte) => parte.length > 0)
}

/** Afasta os rótulos que se encostam, sem sair da área. */
function separar(alturas: number[]): number[] {
  const ordem = alturas.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y)
  ordem.forEach((o, k) => { if (k > 0) o.y = Math.max(o.y, ordem[k - 1]!.y + ESPACO_ROTULO) })
  ordem.reverse().forEach((o, k) => { o.y = Math.min(o.y, FUNDO - k * ESPACO_ROTULO) })
  const resultado: number[] = []
  for (const { y, i } of ordem) resultado[i] = y
  return resultado
}

const comCor = (cor: number) => ({ '--serie': `var(--serie-${cor})` }) as CSSProperties

export function GraficoEvolucao({ series }: { series: Serie[] }) {
  const caixa = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(640)
  const [ativo, setAtivo] = useState<number | null>(null)

  useLayoutEffect(() => {
    const elemento = caixa.current!
    const medir = () => setLargura(Math.max(LARGURA_MINIMA, elemento.clientWidth))
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(medir)
    observador.observe(elemento)
    return () => observador.disconnect()
  }, [])

  const datas = series[0]?.pontos.map((p) => p.data) ?? []
  const valores = series.flatMap((s) => s.pontos.flatMap((p) => (p.valor === null ? [] : [p.valor])))
  if (datas.length < 2 || valores.length === 0) {
    return <div ref={caixa} className="grafico-aviso"><p>Sem valores para desenhar nestas datas.</p></div>
  }

  const fim = datas.length - 1
  const limite = largura - (largura < 480 ? 124 : 168)
  const [menor, maior] = faixa(valores)
  const tempos = datas.map((d) => Date.parse(d))
  const x = (i: number) => ESQUERDA + ((tempos[i]! - tempos[0]!) / (tempos[fim]! - tempos[0]!)) * (limite - ESQUERDA)
  const y = (valor: number) => FUNDO - ((valor - menor) / (maior - menor)) * (FUNDO - TOPO)
  const passo = maior - menor > 40 ? 20 : maior - menor > 20 ? 10 : 5
  const marcas: number[] = []
  for (let v = Math.ceil(menor / passo) * passo; v <= maior; v += passo) marcas.push(v)

  const finais = series.flatMap((serie) => {
    const ultimo = trechos(serie.pontos).at(-1)?.at(-1)
    return ultimo ? [{ serie, ...ultimo, atual: ultimo.indice === fim }] : []
  })
  const rotulos = separar(finais.map((f) => y(f.valor)))
  const indice = Math.min(ativo ?? fim, fim)
  const lido = (s: Serie) => s.pontos[indice]!.valor ?? 'não informado'

  function apontar(evento: PointerEvent<SVGSVGElement>) {
    const posicao = evento.clientX - evento.currentTarget.getBoundingClientRect().left
    setAtivo(datas.reduce((perto, _, i) => (Math.abs(x(i) - posicao) < Math.abs(x(perto) - posicao) ? i : perto), 0))
  }

  function teclar(evento: KeyboardEvent) {
    const destino = {
      ArrowLeft: indice - 1, ArrowDown: indice - 1, ArrowRight: indice + 1, ArrowUp: indice + 1, Home: 0, End: fim,
    }[evento.key]
    if (destino === undefined) return
    evento.preventDefault()
    setAtivo(Math.max(0, Math.min(fim, destino)))
  }

  return (
    <div
      ref={caixa}
      className="grafico"
      role="slider"
      tabIndex={0}
      aria-label="Gráfico de evolução: use as setas para ler cada data"
      aria-valuemin={0}
      aria-valuemax={fim}
      aria-valuenow={indice}
      aria-valuetext={`${dataCurta(datas[indice]!)}: ${series.map((s) => `${s.nome} ${lido(s)}`).join(', ')}`}
      onKeyDown={teclar}
      onFocus={() => setAtivo((atual) => atual ?? fim)}
      onBlur={() => setAtivo(null)}
    >
      <svg
        width={largura}
        height={ALTURA}
        aria-hidden="true"
        onPointerMove={apontar}
        onPointerDown={apontar}
        onPointerLeave={() => setAtivo(null)}
      >
        <rect width={largura} height={ALTURA} fill="transparent" />
        {marcas.map((v) => (
          <g key={v}>
            <line className="grafico-grade" x1={ESQUERDA} x2={limite} y1={y(v)} y2={y(v)} />
            <text x={ESQUERDA - 8} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>
        ))}
        <text x={x(0)} y={ALTURA - 6}>{dataCurta(datas[0]!)}</text>
        <text x={x(fim)} y={ALTURA - 6} textAnchor="end">{dataCurta(datas[fim]!)}</text>
        {ativo !== null && <line className="grafico-mira" x1={x(indice)} x2={x(indice)} y1={TOPO} y2={FUNDO} />}
        {series.map((s) => (
          <g key={s.chave} data-serie={s.chave} style={comCor(s.cor)}>
            {trechos(s.pontos).map((t) => (
              <polyline key={t[0]!.indice} className="grafico-linha" points={t.map((p) => `${x(p.indice)},${y(p.valor)}`).join(' ')} />
            ))}
            {s.pontos.map((p, i) => p.valor !== null && (
              <circle key={p.data} className="grafico-ponto" cx={x(i)} cy={y(p.valor)} r={ativo !== null && i === indice ? 6 : 4} />
            ))}
          </g>
        ))}
        {finais.map(({ serie, indice: i, valor, atual }, k) => (
          <g key={serie.chave} style={comCor(serie.cor)}>
            {/* Sem valor na última data, só um traço da cor: nada liga o valor antigo a hoje. */}
            <path
              className="grafico-guia"
              d={atual ? `M${x(i) + 7} ${y(valor)}L${limite + 16} ${rotulos[k]!}` : `M${limite + 8} ${rotulos[k]!}h8`}
            />
            <text className="grafico-rotulo" x={limite + 20} y={rotulos[k]! + 4}>
              {atual && <><tspan className="grafico-valor">{valor}</tspan> </>}{serie.nome}{!atual && ' ?'}
            </text>
          </g>
        ))}
      </svg>
      {ativo !== null && (
        <div
          className="grafico-dica numeros"
          aria-hidden="true"
          style={x(indice) > largura / 2 ? { right: largura - x(indice) + 12 } : { left: x(indice) + 12 }}
        >
          <span>{dataCurta(datas[indice]!)}</span>
          {series.map((s) => <span key={s.chave} style={comCor(s.cor)}><i /><strong>{lido(s)}</strong> {s.nome}</span>)}
        </div>
      )}
    </div>
  )
}
