// Os números dos jogadores e do time numa temporada, só com o que o save traz.
import { useEffect, useRef, type ReactNode } from 'react'
import { useRepo } from '../../dados/useRepo'
import { FILTROS, type FiltroDeJogos } from '../../dominio/estatisticasDoTime'
import { Pagina, Vazio } from '../../estrutura/Pagina'
import { useRota } from '../../estrutura/rotas'
import { BotaoLink } from '../../ui/Botao'
import { nomeDaTemporada } from '../elenco/dadosElenco'
import '../elenco/elenco.css'
import '../temporada/temporada.css'
import { carregar, selecionar, temAtuacoes, type Dados, type Selecao } from './dadosEstatisticas'
import { DestaquesDoElenco, Jogadores } from './Jogadores'
import { DestaquesDoTime, Time } from './Time'
import './estatisticas.css'

const NOME_DO_FILTRO: Record<FiltroDeJogos, string> = { oficiais: 'Oficiais', amistosos: 'Amistosos', todos: 'Todos' }
const importar = <BotaoLink tipo="principal" href="#/hoje">Importar o save</BotaoLink>

export function Estatisticas() {
  const { resto, parametros } = useRota()
  const { dados, erro } = useRepo(carregar)
  const aba = resto[0] === 'time' ? 'time' : 'jogadores'

  const anterior = useRef(aba)
  useEffect(() => {
    if (anterior.current === aba) return
    anterior.current = aba
    window.scrollTo(0, 0)
  }, [aba])

  if (erro) {
    return (
      <Pagina titulo="Estatísticas" resumo="Os números dos jogadores e do time.">
        <Vazio acao={<BotaoLink href="#/hoje">Ver seus dados</BotaoLink>}>Não foi possível ler as estatísticas: {erro.message}</Vazio>
      </Pagina>
    )
  }
  return <Conteudo aba={aba} dados={dados} selecao={dados && selecionar(dados, parametros)} parametros={parametros} />
}

function Conteudo({ aba, dados, selecao, parametros }: {
  aba: 'jogadores' | 'time'; dados: Dados | undefined; selecao: Selecao | undefined; parametros: URLSearchParams
}) {
  const endereco = (destino: string, mudanca: Record<string, string> = {}) => {
    const novos = new URLSearchParams(parametros)
    for (const [nome, valor] of Object.entries(mudanca)) novos.set(nome, valor)
    const consulta = novos.toString()
    return `#/estatisticas${destino === 'time' ? '/time' : ''}${consulta && `?${consulta}`}`
  }
  const mudar = (mudanca: Record<string, string>) => { window.location.hash = endereco(aba, mudanca) }
  const comJogos = dados && selecao && selecao.jogos.length > 0 ? { dados, selecao } : null

  return (
    <>
      <header className="estatisticas-topo sobre-azul">
        <div className="estatisticas-titulo">
          <h1 tabIndex={-1}>Estatísticas</h1>
          {selecao && (
            <div className="estatisticas-filtros">
              {dados!.temporadas.length > 1 && (
                <select
                  className="controle"
                  aria-label="Temporada"
                  value={selecao.temporada?.inicio.slice(0, 4)}
                  onChange={(e) => mudar({ ano: e.target.value })}
                >
                  {[...dados!.temporadas].reverse().map((t) => (
                    <option key={t.id} value={t.inicio.slice(0, 4)}>{nomeDaTemporada(t.id, dados!.temporadas)}</option>
                  ))}
                </select>
              )}
              <div className="estatisticas-jogos" role="group" aria-label="Quais jogos">
                {FILTROS.map((f) => (
                  <button key={f} type="button" aria-pressed={f === selecao.filtro} onClick={() => mudar({ jogos: f })}>
                    {NOME_DO_FILTRO[f]}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <nav className="estatisticas-abas" aria-label="Estatísticas">
          <a href={endereco('jogadores')} aria-current={aba === 'jogadores' ? 'page' : undefined}>Jogadores</a>
          <a href={endereco('time')} aria-current={aba === 'time' ? 'page' : undefined}>Time</a>
        </nav>
        {selecao?.soHaAmistosos && (
          <p>
            {selecao.faltam.oficiais
              ? 'Pode haver jogo oficial que o save não trouxe: estes são os amistosos. Importe um save novo para completar.'
              : 'Ainda não há jogo oficial nesta temporada: estes são os amistosos. Com o primeiro, só os oficiais contam aqui.'}
          </p>
        )}
        {comJogos && (aba === 'time' ? <DestaquesDoTime {...comJogos} /> : temAtuacoes(comJogos.selecao.jogos) && <DestaquesDoElenco {...comJogos} />)}
        {selecao?.parcial && <p>Parcial: faltam jogos ou estatísticas que o save não trouxe.</p>}
        {comJogos && !comJogos.selecao.parcial && comJogos.selecao.atuacoesParciais && (
          <p>Parcial: em algum destes jogos, o save pode não ter trazido o que todos fizeram.</p>
        )}
      </header>
      <div className="estatisticas-corpo">
        {comJogos ? <Aba aba={aba} {...comJogos} /> : selecao && <SemJogos selecao={selecao} />}
      </div>
    </>
  )
}

function SemJogos({ selecao: { temJogos, filtro, parcial, faltam } }: { selecao: Selecao }) {
  // Com jogos em outro filtro, o que falta é só os deste.
  const quais = !temJogos ? '' : filtro === 'amistosos' ? ' amistoso' : ' oficial'
  const podeFaltar = temJogos ? parcial : faltam.oficiais || faltam.amistosos
  return (
    <Vazio titulo={`Nenhum jogo${quais}${podeFaltar ? ' lido' : ''} nesta temporada`} acao={importar}>
      {podeFaltar
        ? 'Pode haver jogos que o save não trouxe. Importe um save novo para completar.'
        : 'Os números entram sozinhos ao importar um save novo, feito depois das partidas.'}
    </Vazio>
  )
}

function Aba({ aba, dados, selecao }: { aba: 'jogadores' | 'time'; dados: Dados; selecao: Selecao }): ReactNode {
  if (aba === 'time') return <Time dados={dados} selecao={selecao} />
  if (temAtuacoes(selecao.jogos)) return <Jogadores dados={dados} selecao={selecao} />
  return (
    <Vazio titulo="Só há os placares destes jogos" acao={importar}>
      O que cada jogador fez vem do save. Importe um save novo para completar.
    </Vazio>
  )
}
