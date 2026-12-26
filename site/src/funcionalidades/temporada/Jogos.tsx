import { useState } from 'react'
import { diaEMes } from '../../dominio/datas'
import {
  jogosEncerrados, jogosSemPlacar, NOME_DO_RESULTADO, resultadoDe, ultimaTabela, type Jogado,
} from '../../dominio/mar'
import { rodadas, semPlacar } from '../../dominio/temporada'
import { Botao } from '../../ui/Botao'
import { Vazio } from '../../estrutura/Pagina'
import type { DadosDaTemporada } from './dadosTemporada'

const QUANTOS = 10
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const diaCurto = (data: string) => `${Number(data.slice(8, 10))} ${MESES[Number(data.slice(5, 7)) - 1]}`

/** "Rodada 12" na liga, ou nada quando não se sabe o número; o nome da competição nas outras. */
export const nomeDoJogo = (jogo: Pick<Jogado, 'id' | 'tipo' | 'competicao'>, numeros: Map<string, number>) =>
  jogo.tipo === 'liga' ? (numeros.has(jogo.id) ? `Rodada ${numeros.get(jogo.id)}` : null) : jogo.tipo === 'amistoso' ? 'Amistoso' : jogo.competicao

export function numerosDasRodadas({ partidas, classificacoes }: DadosDaTemporada, temporadaId: string) {
  const liga = jogosEncerrados(partidas, temporadaId).filter((j) => j.tipo === 'liga')
  return rodadas(liga, jogosSemPlacar(liga, ultimaTabela(classificacoes, temporadaId)) > 0)
}

/** Os jogos da temporada, do mais novo ao mais antigo; os sem placar vêm antes. */
export function Jogos({ dados, temporadaId, encerrada, registrar }: {
  dados: DadosDaTemporada; temporadaId: string; encerrada: boolean; registrar: () => void
}) {
  const [todos, setTodos] = useState(false)
  const encerrados = jogosEncerrados(dados.partidas, temporadaId)
  const numeros = numerosDasRodadas(dados, temporadaId)
  const marcados = semPlacar(dados.partidas, temporadaId)
  const visiveis = [...encerrados].reverse().slice(0, todos ? undefined : QUANTOS)

  if (encerrados.length === 0 && marcados.length === 0) {
    return encerrada ? <p className="ausente">Nenhum jogo registrado nesta temporada.</p> : (
      <Vazio titulo="Nenhum jogo registrado" acao={<Botao tipo="principal" onClick={registrar}>Registrar jogo</Botao>}>
        Depois da partida, só o placar é obrigatório. Se você importar o save, os jogos entram sozinhos.
      </Vazio>
    )
  }
  return (
    <>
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
