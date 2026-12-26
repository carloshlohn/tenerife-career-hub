// Gols e nota do time em cada jogo: duas escalas, dois desenhos, a mesma linha do tempo. A tabela vem junto.
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { notaDoJogo } from '../../dominio/estatisticasDoTime'
import type { Jogado } from '../../dominio/mar'
import { dataCurta, umaCasa } from '../elenco/dadosElenco'
import { Parcial } from './partes'

const ESQUERDA = 26
const DIREITA = 8
const PASSO_MAXIMO = 190
const LARGURA_MINIMA = 260
const GOLS = { topo: 8, altura: 130 }
const NOTAS = { topo: GOLS.topo + GOLS.altura + 38, altura: 92 }
const ALTURA = NOTAS.topo + NOTAS.altura + 26

const comCor = (cor: number) => ({ '--serie': `var(--serie-${cor})` }) as CSSProperties
const quando = (j: Jogado) => (j.data ? dataCurta(j.data) : 'Sem data')
const onde = (j: Jogado) => `${j.adversario} ${j.mando === 'casa' ? 'em casa' : 'fora'}`

/** Coluna que nasce no zero, com a ponta arredondada. `sinal` 1 sobe; -1 desce. */
function coluna(x: number, zero: number, largura: number, altura: number, sinal: 1 | -1): string {
  const r = Math.min(4, altura, largura / 2)
  const ponta = zero - sinal * altura
  return `M${x},${zero}V${ponta + sinal * r}Q${x},${ponta} ${x + r},${ponta}H${x + largura - r}Q${x + largura},${ponta} ${x + largura},${ponta + sinal * r}V${zero}Z`
}

export function GraficoJogos({ jogos }: { jogos: Jogado[] }) {
  const caixa = useRef<HTMLDivElement>(null)
  const [disponivel, setDisponivel] = useState(600)
  const [ativo, setAtivo] = useState<number | null>(null)
  useLayoutEffect(() => {
    const elemento = caixa.current!
    const medir = () => setDisponivel(Math.max(LARGURA_MINIMA, elemento.clientWidth))
    medir()
    if (typeof ResizeObserver === 'undefined') return
    const observador = new ResizeObserver(medir)
    observador.observe(elemento)
    return () => observador.disconnect()
  }, [])

  const largura = Math.min(disponivel, Math.max(LARGURA_MINIMA, ESQUERDA + DIREITA + jogos.length * PASSO_MAXIMO))
  const passo = (largura - ESQUERDA - DIREITA) / jogos.length
  const centro = (i: number) => ESQUERDA + (i + 0.5) * passo
  const barra = Math.max(2, Math.min(24, passo - 2))
  const fim = jogos.length - 1
  const indice = Math.min(ativo ?? fim, fim)

  const maisFeitos = Math.max(1, ...jogos.map((j) => j.golsPro))
  const maisSofridos = Math.max(1, ...jogos.map((j) => j.golsContra))
  const porGol = GOLS.altura / (maisFeitos + maisSofridos)
  const zero = GOLS.topo + maisFeitos * porGol
  const passoDosGols = Math.ceil((maisFeitos + maisSofridos) / 6)
  const marcasDosGols = [...new Set([
    ...Array.from({ length: Math.floor(maisFeitos / passoDosGols) + 1 }, (_, i) => i * passoDosGols),
    ...Array.from({ length: Math.floor(maisSofridos / passoDosGols) + 1 }, (_, i) => -i * passoDosGols),
  ])].map((n) => n || 0)

  const notas = jogos.map(notaDoJogo)
  const conhecidas = notas.filter((n) => n !== null)
  const menor = Math.max(0, Math.min(6, Math.floor(Math.min(...conhecidas))))
  const maior = Math.min(10, Math.max(8, Math.ceil(Math.max(...conhecidas))))
  const y = (nota: number) => NOTAS.topo + ((maior - nota) / (maior - menor)) * NOTAS.altura
  const trechos: { i: number; nota: number }[][] = [[]]
  notas.forEach((nota, i) => (nota === null ? trechos.push([]) : trechos.at(-1)!.push({ i, nota })))

  // Só as datas que cabem, sem encostar uma na outra.
  const cadaData = Math.ceil(64 / passo)
  const incompleto = (j: Jogado) => !j.atuacoesCompletas && j.atuacoes.length > 0
  const lido = (i: number) => {
    const j = jogos[i]!
    return `${quando(j)}, ${onde(j)}: Tenerife ${j.golsPro}, adversário ${j.golsContra}, nota ${notas[i] === null ? 'não informada' : umaCasa(notas[i]!)}${notas[i] !== null && incompleto(j) ? ', parcial' : ''}`
  }

  function apontar(evento: PointerEvent<SVGSVGElement>) {
    const x = evento.clientX - evento.currentTarget.getBoundingClientRect().left
    setAtivo(Math.max(0, Math.min(fim, Math.floor((x - ESQUERDA) / passo))))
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
    <>
      <p className="grafico-legenda">
        <span style={comCor(1)}><i /> Gols do Tenerife</span>
        <span style={comCor(2)}><i /> Gols sofridos</span>
        <span style={comCor(1)}><i className="traco" /> Nota média do time</span>
      </p>
      <div
        ref={caixa}
        className="grafico"
        role="slider"
        tabIndex={0}
        aria-label="Gols e nota em cada jogo: use as setas para ler um por um"
        aria-valuemin={0}
        aria-valuemax={fim}
        aria-valuenow={indice}
        aria-valuetext={lido(indice)}
        onKeyDown={teclar}
        onFocus={() => setAtivo((atual) => atual ?? fim)}
        onBlur={() => setAtivo(null)}
      >
        <svg
          width={largura} height={ALTURA} aria-hidden="true"
          onPointerMove={apontar} onPointerDown={apontar} onPointerLeave={() => setAtivo(null)}
        >
          <rect width={largura} height={ALTURA} fill="transparent" />
          {ativo !== null && <rect className="grafico-faixa" x={centro(indice) - passo / 2} width={passo} y={0} height={ALTURA - 22} rx={4} />}
          {marcasDosGols.map((n) => (
            <g key={n}>
              <line className={n === 0 ? 'grafico-mira' : 'grafico-grade'} x1={ESQUERDA} x2={largura - DIREITA} y1={zero - n * porGol} y2={zero - n * porGol} />
              <text x={ESQUERDA - 8} y={zero - n * porGol + 4} textAnchor="end">{Math.abs(n)}</text>
            </g>
          ))}
          {jogos.map((j, i) => (
            <g key={j.id}>
              {j.golsPro > 0 && <path className="grafico-coluna" style={comCor(1)} d={coluna(centro(i) - barra / 2, zero - 1, barra, j.golsPro * porGol - 1, 1)} />}
              {j.golsContra > 0 && <path className="grafico-coluna" style={comCor(2)} d={coluna(centro(i) - barra / 2, zero + 1, barra, j.golsContra * porGol - 1, -1)} />}
            </g>
          ))}
          {conhecidas.length === 0 ? <text x={ESQUERDA} y={NOTAS.topo + 40}>O save não trouxe as notas destes jogos.</text> : (
            <>
              {Array.from({ length: maior - menor + 1 }, (_, i) => menor + i).map((n) => (
                <g key={n}>
                  <line className="grafico-grade" x1={ESQUERDA} x2={largura - DIREITA} y1={y(n)} y2={y(n)} />
                  <text x={ESQUERDA - 8} y={y(n) + 4} textAnchor="end">{n}</text>
                </g>
              ))}
              <g style={comCor(1)}>
                {trechos.filter((t) => t.length > 1).map((t) => (
                  <polyline key={t[0]!.i} className="grafico-linha" points={t.map((p) => `${centro(p.i)},${y(p.nota)}`).join(' ')} />
                ))}
                {trechos.flat().map((p) => (passo >= 12 || p.i === ativo) && (
                  <circle key={p.i} className="grafico-ponto" cx={centro(p.i)} cy={y(p.nota)} r={p.i === ativo ? 6 : 4} />
                ))}
              </g>
            </>
          )}
          {jogos.map((j, i) => (fim - i) % cadaData === 0 && (
            <text key={j.id} x={centro(i)} y={ALTURA - 6} textAnchor="middle">{j.data ? dataCurta(j.data).slice(0, 5) : '–'}</text>
          ))}
        </svg>
        {ativo !== null && (
          <div
            className="grafico-dica numeros" aria-hidden="true"
            style={centro(indice) > disponivel / 2 ? { right: disponivel - centro(indice) + passo / 2 + 4 } : { left: centro(indice) + passo / 2 + 4 }}
          >
            <span>{quando(jogos[indice]!)}</span>
            <span>{onde(jogos[indice]!)}</span>
            <span style={comCor(1)}><i /><strong>{jogos[indice]!.golsPro}</strong> Tenerife</span>
            <span style={comCor(2)}><i /><strong>{jogos[indice]!.golsContra}</strong> adversário</span>
            <span>nota <strong>{notas[indice] === null ? 'não informada' : umaCasa(notas[indice]!)}</strong>{notas[indice] !== null && incompleto(jogos[indice]!) && ' parcial'}</span>
          </div>
        )}
      </div>
      <details className="grafico-em-tabela">
        <summary>Ver em tabela</summary>
        <table className="quadro" aria-label="Gols e nota em cada jogo">
          <thead><tr><th scope="col">Adversário</th><th scope="col">Data</th><th scope="col">Placar</th><th scope="col">Nota</th></tr></thead>
          <tbody>
            {jogos.map((j, i) => (
              <tr key={j.id}>
                <th scope="row"><a href={`#/temporada/jogo/${j.id}`}>{j.adversario}</a></th>
                <td>{quando(j)}</td><td>{j.golsPro}–{j.golsContra}</td><td>{notas[i] === null ? <span className="ausente">não informada</span> : <Parcial se={incompleto(j)}>{umaCasa(notas[i]!)}</Parcial>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  )
}
