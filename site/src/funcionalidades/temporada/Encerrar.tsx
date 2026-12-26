import { useState } from 'react'
import type { Meta, Temporada } from '../../dados/modelos'
import { encerrarTemporada } from '../../dados/temporadas'
import { nomeDaTemporadaEm } from '../../dominio/calendario'
import { jogosEncerrados } from '../../dominio/mar'
import { metasDa, posicaoNaLiga, resumir, semPlacar, temporadaParcial } from '../../dominio/temporada'
import { Botao } from '../../ui/Botao'
import { Painel } from '../../ui/Painel'
import type { DadosDaTemporada } from './dadosTemporada'
import { NOME_DA_SITUACAO } from './Metas'

const plural = (n: number, um: string, varios = `${um}s`) => `${n} ${n === 1 ? um : varios}`

/** Mostra o que vai ficar gravado e o que ainda falta, antes de fechar a temporada. */
export function Encerrar({ temporada, dados, aoFechar }: { temporada: Temporada; dados: DadosDaTemporada; aoFechar: () => void }) {
  const [decisoes, setDecisoes] = useState<Record<string, Meta['situacao']>>({})
  const [falha, setFalha] = useState<string | null>(null)
  const jogos = jogosEncerrados(dados.partidas, temporada.id)
  const posicao = posicaoNaLiga(dados.classificacoes, temporada)
  const r = resumir(jogos.filter((j) => j.tipo !== 'amistoso'), posicao.valor)
  const faltam = (posicao.linha?.jogos ?? 0) - jogos.filter((j) => j.tipo === 'liga').length
  const parcial = temporadaParcial(temporada, dados)
  const abertos = semPlacar(dados.partidas, temporada.id).length
  const metas = metasDa(temporada, dados.metas).filter((m) => m.situacao === 'aberta')

  async function encerrar() {
    const decididas = Object.fromEntries(
      Object.entries(decisoes).filter((d): d is [string, 'cumprida' | 'naoCumprida'] => d[1] !== 'aberta'),
    )
    try {
      await encerrarTemporada(temporada.id, decididas)
      aoFechar()
    } catch (erro) {
      setFalha(`A temporada não foi encerrada. ${(erro as Error).message}`)
    }
  }
  return (
    <Painel
      titulo={`Encerrar ${nomeDaTemporadaEm(temporada.inicio)}`}
      aoFechar={aoFechar}
      rodape={
        <>
          <Botao tipo="principal" onClick={() => void encerrar()}>Encerrar temporada</Botao>
          <Botao onClick={aoFechar}>Cancelar</Botao>
        </>
      }
    >
      <div className="encerrar">
        <p className="encerrar-posicao">{r.posicao === null ? 'Posição não informada' : `${r.posicao}º lugar`}</p>
        <p>
          {plural(r.jogos, 'jogo oficial', 'jogos oficiais')}: {plural(r.vitorias, 'vitória')}, {plural(r.empates, 'empate')} e{' '}
          {plural(r.derrotas, 'derrota')}, com {plural(r.golsPro, 'gol')} a favor e {r.golsContra} contra.
        </p>
        {parcial && (
          <p className="aviso">
            Faltam jogos ou estatísticas que o save não trouxe. O resumo fica marcado como parcial. Para completar, importe um save
            mais recente desta temporada antes de encerrar.
          </p>
        )}
        {faltam > 0 && (
          <p className="aviso">
            A tabela do save conta {plural(faltam, 'jogo')} da liga a mais do que os guardados aqui. O resumo sai sem {faltam === 1 ? 'ele' : 'eles'}.
          </p>
        )}
        {abertos > 0 && <p className="aviso">{abertos === 1 ? 'Um jogo está' : `${abertos} jogos estão`} sem placar e {abertos === 1 ? 'fica' : 'ficam'} fora do resumo.</p>}
        {metas.map((m) => (
          <fieldset key={m.id} className="mando">
            <legend>{m.descricao}</legend>
            {(Object.keys(NOME_DA_SITUACAO) as Meta['situacao'][]).map((s) => (
              <label key={s}>
                <input type="radio" name={m.id} checked={(decisoes[m.id] ?? 'aberta') === s} onChange={() => setDecisoes({ ...decisoes, [m.id]: s })} />
                <span>{NOME_DA_SITUACAO[s]}</span>
              </label>
            ))}
          </fieldset>
        ))}
        <p className="temporada-nota">Os jogos ficam guardados. Para corrigir algo depois, reabra a temporada.</p>
        {falha && <p className="falha" role="alert">{falha}</p>}
      </div>
    </Painel>
  )
}
