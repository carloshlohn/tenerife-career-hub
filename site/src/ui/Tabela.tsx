import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual'
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react'
import { Valor } from './Valor'
import './Tabela.css'

export interface Coluna<L> {
  chave: string
  titulo: string
  /** Valor usado para ordenar e, sem `celula`, para mostrar. `null` aparece como "não informado". */
  valor: (linha: L) => string | number | null
  /** Desenho próprio da célula; não é chamado quando o valor é `null`. */
  celula?: (linha: L) => ReactNode
  /** O que mostrar quando o valor é `null`, no lugar de "não informado". */
  ausente?: (linha: L) => ReactNode
  /** Em px. Padrão: 168 na primeira coluna e 96 nas demais, onde cabe "não informado". */
  largura?: number
  /** Alinha à direita e começa a ordenar do maior para o menor. */
  numerica?: boolean
  /** Número em letra de placar e azul. Use em uma coluna só, a que decide (o overall). */
  destaque?: boolean
}

export interface Ordem {
  chave: string
  sentido: 'crescente' | 'decrescente'
}

interface Propriedades<L> {
  /** Nome da tabela para leitores de tela. */
  legenda: string
  /**
   * A primeira coluna é o nome: fica fixa à esquerda e abre a linha.
   * Mantenha as colunas estáveis (constante do módulo ou `useMemo`): a tabela se reordena quando a função
   * `valor` da coluna ordenada muda, e criá-la a cada desenho ordena tudo de novo.
   */
  colunas: Coluna<L>[]
  linhas: L[]
  idLinha: (linha: L) => string | number
  /** Ordem inicial. Sem ela, vale a ordem de `linhas` até o usuário escolher uma coluna. */
  ordem?: Ordem
  /** Linhas que ficam no fim em qualquer ordem. Mantenha a função estável, como as colunas. */
  porUltimo?: (linha: L) => boolean
  aoAbrir?: (linha: L) => void
  /** `idLinha` da linha aberta ao lado. */
  selecionada?: string | number | null
  /** O que mostrar, dentro da moldura, quando não há linhas. */
  vazio?: ReactNode
}

const ALTURA_CABECALHO = 40
/** Quanto a tabela pode crescer além da soma das colunas antes de os números se afastarem do nome. */
const FOLGA = 1.5
const classeDe = <L,>(c: Coluna<L>) =>
  [c.numerica && 'tabela-numero', c.destaque && 'tabela-destaque'].filter(Boolean).join(' ') || undefined

const comparador = new Intl.Collator('pt-BR', { numeric: true })

/** Altura das linhas, em px: serve para o mouse e para o dedo. */
const ALTURA_LINHA = 44

function ordenar<L>(linhas: L[], valorDe: Coluna<L>['valor'] | undefined, sentido: Ordem['sentido'] | undefined, porUltimo?: (linha: L) => boolean): L[] {
  if (!valorDe) return linhas
  const sinal = sentido === 'decrescente' ? -1 : 1
  return linhas
    .map((linha) => ({ linha, valor: valorDe(linha) }))
    .sort((a, b) => {
      const noFim = porUltimo ? Number(porUltimo(a.linha)) - Number(porUltimo(b.linha)) : 0
      if (noFim !== 0) return noFim
      // Ausente fica no fim nos dois sentidos.
      if (a.valor === null || b.valor === null) return Number(a.valor === null) - Number(b.valor === null)
      if (typeof a.valor === 'number' && typeof b.valor === 'number') return sinal * (a.valor - b.valor)
      return sinal * comparador.compare(String(a.valor), String(b.valor))
    })
    .map(({ linha }) => linha)
}

export function Tabela<L>({ legenda, colunas, linhas, idLinha, ordem: inicial, porUltimo, aoAbrir, selecionada, vazio }: Propriedades<L>) {
  const rolagem = useRef<HTMLDivElement>(null)
  const [ordem, setOrdem] = useState(inicial)
  const [ativa, setAtiva] = useState(0)
  const focarAtiva = useRef(false)

  const valorDaOrdem = colunas.find((c) => c.chave === ordem?.chave)?.valor
  const ordenadas = useMemo(
    () => ordenar(linhas, valorDaOrdem, ordem?.sentido, porUltimo),
    [linhas, valorDaOrdem, ordem?.sentido, porUltimo],
  )
  const total = ordenadas.length
  const linhaAtiva = Math.min(ativa, Math.max(total - 1, 0))

  const virtual = useVirtualizer({
    count: total,
    getScrollElement: () => rolagem.current,
    estimateSize: () => ALTURA_LINHA,
    overscan: 8,
    useFlushSync: false,
    // O cabeçalho fixo cobre a primeira faixa da área visível.
    scrollPaddingEnd: ALTURA_CABECALHO,
    // A linha ativa nunca sai da tela de verdade: é nela que o Tab entra e o foco fica.
    rangeExtractor: useCallback(
      (faixa: Range) => [...new Set([...defaultRangeExtractor(faixa), linhaAtiva])].filter((i) => i < faixa.count).sort((a, b) => a - b),
      [linhaAtiva],
    ),
  })

  useEffect(() => {
    if (!focarAtiva.current) return
    focarAtiva.current = false
    rolagem.current?.querySelector<HTMLElement>('.tabela-nome[tabindex="0"]')?.focus({ preventScroll: true })
  }, [linhaAtiva])

  function ordenarPor(coluna: Coluna<L>) {
    const primeiro = coluna.numerica ? 'decrescente' : 'crescente'
    const outro = coluna.numerica ? 'crescente' : 'decrescente'
    setOrdem({ chave: coluna.chave, sentido: ordem?.chave === coluna.chave && ordem.sentido === primeiro ? outro : primeiro })
    setAtiva(0)
    rolagem.current?.scrollTo({ top: 0 })
  }

  function navegar(evento: KeyboardEvent) {
    if (!(evento.target as HTMLElement).classList.contains('tabela-nome')) return
    const pagina = Math.max(1, Math.floor((rolagem.current!.clientHeight - ALTURA_CABECALHO) / ALTURA_LINHA) - 1)
    const destino = {
      ArrowDown: linhaAtiva + 1,
      ArrowUp: linhaAtiva - 1,
      PageDown: linhaAtiva + pagina,
      PageUp: linhaAtiva - pagina,
      Home: 0,
      End: total - 1,
    }[evento.key]
    if (destino === undefined) return
    evento.preventDefault()
    const proxima = Math.max(0, Math.min(total - 1, destino))
    if (proxima === linhaAtiva) return
    focarAtiva.current = true
    setAtiva(proxima)
    virtual.scrollToIndex(proxima)
  }

  function abrir(evento: MouseEvent, linha: L, indice: number) {
    // Botões e campos dentro da linha cuidam do próprio clique.
    const controle = (evento.target as HTMLElement).closest('button, a, input, select, label')
    if (controle && !controle.classList.contains('tabela-nome')) return
    setAtiva(indice)
    aoAbrir?.(linha)
  }

  const larguras = colunas.map((c, i) => c.largura ?? (i === 0 ? 168 : 96))
  const soma = larguras.reduce((a, b) => a + b, 0)
  const visiveis = virtual.getVirtualItems()
  const fimDasVisiveis = visiveis.at(-1)?.end ?? 0
  const espaco = (px: number) =>
    px > 0 && (
      <tr aria-hidden="true" className="tabela-espaco">
        <td colSpan={colunas.length} style={{ height: px }} />
      </tr>
    )

  return (
    <div className="tabela-moldura" style={{ maxWidth: soma * FOLGA }}>
      <div className="tabela-rolagem" ref={rolagem}>
        <table
          className="tabela"
          aria-label={legenda}
          aria-rowcount={total + 1}
          style={{ minWidth: soma }}
        >
          <colgroup>
            {colunas.map((c, i) => <col key={c.chave} style={{ width: larguras[i] }} />)}
          </colgroup>
          <thead>
            <tr aria-rowindex={1}>
              {colunas.map((c) => {
                const sentido = c.chave === ordem?.chave ? ordem.sentido : null
                return (
                  <th
                    key={c.chave}
                    scope="col"
                    className={c.numerica ? 'tabela-numero' : undefined}
                    aria-sort={sentido ? (sentido === 'crescente' ? 'ascending' : 'descending') : undefined}
                  >
                    <button type="button" onClick={() => ordenarPor(c)}>
                      {c.titulo}
                      {sentido && <span className="tabela-seta" aria-hidden="true">{sentido === 'crescente' ? '↑' : '↓'}</span>}
                    </button>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody onKeyDown={navegar}>
            {visiveis.map((item, posicao) => {
              const linha = ordenadas[item.index]!
              const id = idLinha(linha)
              return (
                <Fragment key={id}>
                  {espaco(item.start - (visiveis[posicao - 1]?.end ?? 0))}
                  <tr
                    aria-rowindex={item.index + 2}
                    aria-current={id === selecionada || undefined}
                    className={aoAbrir && 'tabela-abre'}
                    style={{ height: ALTURA_LINHA }}
                    onClick={aoAbrir && ((e) => abrir(e, linha, item.index))}
                  >
                    {colunas.map((c, i) => {
                      const valor = c.valor(linha)
                      const conteudo = <Valor>{valor === null ? c.ausente?.(linha) : (c.celula?.(linha) ?? valor)}</Valor>
                      if (i > 0) {
                        return <td key={c.chave} className={classeDe(c)}>{conteudo}</td>
                      }
                      return (
                        <th key={c.chave} scope="row">
                          {aoAbrir ? (
                            <button type="button" className="tabela-nome" tabIndex={item.index === linhaAtiva ? 0 : -1}>
                              {conteudo}
                            </button>
                          ) : conteudo}
                        </th>
                      )
                    })}
                  </tr>
                </Fragment>
              )
            })}
            {espaco(virtual.getTotalSize() - fimDasVisiveis)}
          </tbody>
        </table>
      </div>
      {total === 0 && vazio && <div className="tabela-vazio">{vazio}</div>}
    </div>
  )
}
