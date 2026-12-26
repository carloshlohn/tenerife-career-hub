import { useState } from 'react'
import { diaCurto, diaEMes } from '../../dominio/datas'
import {
  jogosEncerrados, jogosSemPlacar, NOME_DO_RESULTADO, resultadoDe, ultimaTabela, type Jogado,
} from '../../dominio/mar'
import { dataDosJogos, proximosJogos, type Marcado } from '../../dominio/proximos'
import { rodadas, semPlacar } from '../../dominio/temporada'
import { BotaoImportar } from '../../estrutura/importacao'
import { Botao } from '../../ui/Botao'
import { Vazio } from '../../estrutura/Pagina'
import type { DadosDaTemporada } from './dadosTemporada'

const QUANTOS = 10
const PROXIMOS = 5

/** "Rodada 12" na liga, ou nada quando não se sabe o número; o nome da competição nas outras. */
export const nomeDoJogo = (jogo: Pick<Jogado, 'id' | 'tipo' | 'competicao'>, numeros: Map<string, number>) =>
  jogo.tipo === 'liga' ? (numeros.has(jogo.id) ? `Rodada ${numeros.get(jogo.id)}` : null) : jogo.tipo === 'amistoso' ? 'Amistoso' : jogo.competicao

export function numerosDasRodadas({ partidas, classificacoes }: DadosDaTemporada, temporadaId: string) {
  const liga = jogosEncerrados(partidas, temporadaId).filter((j) => j.tipo === 'liga')
  return rodadas(liga, jogosSemPlacar(liga, ultimaTabela(classificacoes, temporadaId)) > 0)
}

/** Os jogos da temporada, do mais novo ao mais antigo; os sem placar vêm antes. */
export function Jogos({ dados, temporadaId, encerrada }: { dados: DadosDaTemporada; temporadaId: string; encerrada: boolean }) {
  const [todos, setTodos] = useState(false)
  const encerrados = jogosEncerrados(dados.partidas, temporadaId)
  const numeros = numerosDasRodadas(dados, temporadaId)
  const hoje = dataDosJogos(dados.importacoes, dados.partidas)
  const temporada = dados.temporadas.find((t) => t.id === temporadaId)
  const daqui = temporada && !encerrada ? proximosJogos(dados.importacoes, dados.partidas, temporada, hoje) : []
  // O que foi marcado à mão e o save não conhece continua na lista de sem placar.
  const proximos = daqui.filter((j) => j.partidaId !== j.chave)
  const noCalendario = new Set(proximos.map((j) => j.partidaId))
  const marcados = semPlacar(dados.partidas, temporadaId).filter((p) => !noCalendario.has(p.id))
  const visiveis = [...encerrados].reverse().slice(0, todos ? undefined : QUANTOS)

  if (encerrados.length === 0 && marcados.length === 0 && proximos.length === 0) {
    return encerrada ? <p className="ausente">Nenhum jogo registrado nesta temporada.</p> : (
      <Vazio titulo="Nenhum jogo ainda" acao={<BotaoImportar />}>
        Os jogos, com os números de cada jogador, e o calendário entram com o próximo save que você importar.
      </Vazio>
    )
  }
  return (
    <>
      {proximos.length > 0 && <Proximos jogos={proximos} />}
      {marcados.length > 0 && (
        <ul className="jogos jogos-marcados" aria-label="Jogos sem placar">
          {marcados.map((p) => (
            <li key={p.id}>
              <a href={`#/temporada/jogo/${p.id}`}>
                <span className="jogo-quando">{p.data ? diaCurto(p.data) : 'sem data'}</span>
                <span className="jogo-nome">
                  <b>{p.adversario}</b>
                  <small>{p.mando === 'casa' ? 'em casa' : 'fora'}, {p.competicao}</small>
                </span>
                <span className="jogo-falta">Falta o placar</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {visiveis.length > 0 && proximos.length > 0 && <h3 className="jogos-titulo">Resultados</h3>}
      {visiveis.length > 0 && (
        <ul className="jogos" id="jogos-encerrados">
          {visiveis.map((jogo) => {
            const resultado = resultadoDe(jogo)
            return (
              <li key={jogo.id}>
                <a href={`#/temporada/jogo/${jogo.id}`}>
                  <span className="jogo-quando" title={jogo.data ? diaEMes(jogo.data) : undefined}>{jogo.data ? diaCurto(jogo.data) : 'sem data'}</span>
                  <span className="jogo-nome">
                    <b>{jogo.adversario}</b>
                    <small>{[jogo.mando === 'casa' ? 'em casa' : 'fora', nomeDoJogo(jogo, numeros)].filter(Boolean).join(', ')}</small>
                  </span>
                  <span className="jogo-placar"><b>{jogo.golsPro}</b> <span aria-hidden="true">–</span> <span className="so-leitor">a</span> <span>{jogo.golsContra}</span></span>
                  <span className={`selo selo-${resultado}`}>
                    <span aria-hidden="true">{resultado}</span><span className="so-leitor">{NOME_DO_RESULTADO[resultado]}</span>
                  </span>
                </a>
              </li>
            )
          })}
        </ul>
      )}
      {encerrados.length > QUANTOS && (
        <Botao onClick={() => setTodos(!todos)} aria-expanded={todos} aria-controls="jogos-encerrados">
          {todos ? 'Mostrar só os últimos' : `Mostrar os ${encerrados.length} jogos`}
        </Botao>
      )}
    </>
  )
}

/** O calendário do save, do mais próximo ao mais distante. */
function Proximos({ jogos }: { jogos: Marcado[] }) {
  const [todos, setTodos] = useState(false)
  const visiveis = todos ? jogos : jogos.slice(0, PROXIMOS)
  return (
    <>
      <h3 className="jogos-titulo" id="titulo-proximos">Próximos jogos</h3>
      <ul className="jogos jogos-proximos" id="jogos-proximos" aria-labelledby="titulo-proximos">
        {visiveis.map((j) => {
          const linha = (
            <>
              <span className="jogo-quando">{j.data && diaCurto(j.data)}</span>
              <span className="jogo-nome">
                <b>{j.adversario}</b>
                <small>{j.mando === 'casa' ? 'em casa' : 'fora'}, {j.competicao}</small>
              </span>
            </>
          )
          return <li key={j.chave}>{j.partidaId ? <a href={`#/temporada/jogo/${j.partidaId}`}>{linha}</a> : <div>{linha}</div>}</li>
        })}
      </ul>
      {jogos.length > PROXIMOS && (
        <Botao onClick={() => setTodos(!todos)} aria-expanded={todos} aria-controls="jogos-proximos">
          {todos ? 'Mostrar só os próximos' : `Mostrar os ${jogos.length} jogos marcados`}
        </Botao>
      )}
    </>
  )
}
