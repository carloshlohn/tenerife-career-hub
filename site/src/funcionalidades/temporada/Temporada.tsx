import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { reabrirTemporada } from '../../dados/temporadas'
import { useRepo } from '../../dados/useRepo'
import { nomeDaTemporadaEm } from '../../dominio/calendario'
import { diaEMes } from '../../dominio/datas'
import { jogosEncerrados } from '../../dominio/mar'
import { pontosDe, posicaoNaLiga, PRIMEIRA_TEMPORADA, resumir, temporadaParcial } from '../../dominio/temporada'
import { Assunto, Pagina, Vazio } from '../../estrutura/Pagina'
import { SLIDERS_LIGADOS } from '../../estrutura/recursos'
import { useRota } from '../../estrutura/rotas'
import { Botao, BotaoLink } from '../../ui/Botao'
import { Classificacao } from './Classificacao'
import { carregarTemporada, type DadosDaTemporada } from './dadosTemporada'
import { Encerrar } from './Encerrar'
import { Financas } from './Financas'
import { Jogo, JogoNaoEncontrado } from './Jogo'
import { Jogos } from './Jogos'
import { Metas } from './Metas'
import { ResumoSliders, Sliders } from './Sliders'
import './temporada.css'

/** Subpágina: a área não muda, então o topo e o foco são acertados aqui. */
function PaginaSliders() {
  useEffect(() => {
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('main h1')?.focus()
  }, [])
  return (
    <Pagina
      titulo="Sliders"
      resumo="Digite os valores nas opções do jogo e toque em cada um para marcar como conferido. O site não muda o jogo."
    >
      <p>
        <a href="#/temporada">Voltar à Temporada</a>
      </p>
      <Sliders />
    </Pagina>
  )
}

export function Temporada({ registrar }: { registrar: () => void }) {
  const { resto, parametros } = useRota()
  const { dados, erro } = useRepo(carregarTemporada)
  const jogoAberto = resto[0] === 'jogo' ? resto[1] : undefined

  const paginaDeSliders = resto[0] === 'sliders'
  useEffect(() => {
    if (paginaDeSliders && !SLIDERS_LIGADOS) window.location.replace('#/temporada')
  }, [paginaDeSliders])

  // Dentro da área, o topo e o foco são acertados aqui.
  const anterior = useRef(jogoAberto)
  useEffect(() => {
    if (anterior.current === jogoAberto) return
    anterior.current = jogoAberto
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
  }, [jogoAberto])

  if (paginaDeSliders && SLIDERS_LIGADOS) return <PaginaSliders />
  if (erro) {
    return (
      <Pagina titulo={`Temporada ${nomeDaTemporadaEm(PRIMEIRA_TEMPORADA)}`} resumo="Jogos, tabela e metas.">
        <Vazio acao={<BotaoLink href="#/hoje">Ver seus dados</BotaoLink>}>Não foi possível ler a temporada: {erro.message}</Vazio>
      </Pagina>
    )
  }
  if (jogoAberto !== undefined && dados) {
    const jogo = dados.partidas.find((p) => p.id === jogoAberto)
    return jogo ? <Jogo key={jogo.id} jogo={jogo} dados={dados} /> : <JogoNaoEncontrado />
  }
  return <Geral dados={dados} ano={parametros.get('ano')} registrar={registrar} />
}

function Geral({ dados, ano, registrar }: { dados: DadosDaTemporada | undefined; ano: string | null; registrar: () => void }) {
  const [encerrando, setEncerrando] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  const fechar = useCallback(() => setEncerrando(false), [])
  const temporada = dados && (dados.temporadas.find((t) => t.inicio.startsWith(ano ?? '-')) ?? dados.mostrada)
  const inicio = temporada?.inicio ?? PRIMEIRA_TEMPORADA
  const encerrados = temporada ? jogosEncerrados(dados.partidas, temporada.id) : []
  const temJogos = dados?.partidas.some((p) => p.temporadaId === temporada?.id) ?? false
  const posicao = temporada && posicaoNaLiga(dados.classificacoes, temporada)
  const daLiga = resumir(encerrados.filter((j) => j.tipo === 'liga'))
  // Numa temporada reaberta por uma versão anterior, o resumo gravado pode ter ficado: ele só vale encerrada.
  const gravado = temporada?.encerrada ? temporada.resumo : null
  const oficiais = gravado ?? resumir(encerrados.filter((j) => j.tipo !== 'amistoso'), posicao?.valor)
  const pontos = posicao?.linha?.pontos ?? (daLiga.jogos > 0 ? pontosDe(daLiga) : null)

  const parcial = temporada !== undefined && dados !== undefined && (gravado?.parcial === true || temporadaParcial(temporada, dados))
  const marca = parcial && <small className="temporada-parcial">parcial</small>
  const pontosDosJogos = posicao?.linha == null && pontos !== null

  const numeros: [string, ReactNode][] = [
    ['Posição', oficiais.posicao === null ? null : `${oficiais.posicao}º`],
    [pontosDosJogos ? 'Pontos nos jogos registrados' : 'Pontos', pontos === null ? null : <>{pontos}{pontosDosJogos && marca}</>],
    ['Vitórias, empates e derrotas', <>{oficiais.vitorias}–{oficiais.empates}–{oficiais.derrotas}{marca}</>],
    ['Gols pró e contra', <>{oficiais.golsPro}–{oficiais.golsContra}{marca}</>],
  ]
  return (
    <>
      <header className="temporada-topo sobre-azul">
        <div>
          <h1 tabIndex={-1}>Temporada {nomeDaTemporadaEm(inicio)}</h1>
          <p>
            {temporada?.encerrada
              ? `Encerrada em ${diaEMes(temporada.fim ?? inicio)}. O resumo está gravado.`
              : `Início em ${diaEMes(inicio)} de ${inicio.slice(0, 4)}`}
          </p>
          <div className="acoes">
            {temJogos && !temporada?.encerrada && <Botao tipo="principal" onClick={registrar}>Registrar jogo</Botao>}
            {temJogos && !temporada?.encerrada && <Botao onClick={() => setEncerrando(true)}>Encerrar temporada</Botao>}
            {temporada?.encerrada && (
              <Botao
                onClick={() => {
                  setFalha(null)
                  reabrirTemporada(temporada.id).catch((erro: Error) => setFalha(`A temporada não foi reaberta. ${erro.message}`))
                }}
              >
                Reabrir temporada
              </Botao>
            )}
            {temporada && dados.temporadas.length > 1 && (
              <select
                className="controle"
                aria-label="Ver outra temporada"
                value={temporada.inicio.slice(0, 4)}
                onChange={(e) => (window.location.hash = `#/temporada?ano=${e.target.value}`)}
              >
                {[...dados.temporadas].reverse().map((t) => (
                  <option key={t.id} value={t.inicio.slice(0, 4)}>{nomeDaTemporadaEm(t.inicio)}{t.encerrada ? ', encerrada' : ''}</option>
                ))}
              </select>
            )}
          </div>
          {falha && <p role="alert">{falha}</p>}
        </div>
        {encerrados.length > 0 && (
          <dl>
            {numeros.map(([nome, valor]) => (
              <div key={nome}><dt>{nome}</dt><dd>{valor ?? <span className="temporada-falta">não informado</span>}</dd></div>
            ))}
          </dl>
        )}
        {encerrados.length > 0 && parcial && <p className="temporada-porque">Parcial: faltam jogos ou estatísticas que o save não trouxe.</p>}
      </header>
      {temporada && posicao && (
        <div className="temporada-corpo">
          <div>
            <Assunto titulo="Jogos">
              <Jogos key={temporada.id} dados={dados} temporadaId={temporada.id} encerrada={temporada.encerrada} registrar={registrar} />
            </Assunto>
          </div>
          <div>
            <Assunto titulo="Classificação">
              <Classificacao posicao={posicao} temporada={temporada} jogosDaLiga={daLiga.jogos} />
            </Assunto>
            <Assunto titulo="Metas">
              <Metas key={temporada.id} temporada={temporada} guardadas={dados.metas} />
            </Assunto>
            {SLIDERS_LIGADOS && (
              <Assunto titulo="Sliders">
                <ResumoSliders />
              </Assunto>
            )}
            <Assunto titulo="Finanças">
              <Financas key={temporada.id} temporada={temporada} atual={temporada.id === dados.mostrada.id} />
            </Assunto>
          </div>
        </div>
      )}
      {encerrando && temporada && dados && <Encerrar temporada={temporada} dados={dados} aoFechar={fechar} />}
    </>
  )
}
