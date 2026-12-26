import type { Observacao } from '../../dominio/diretor'
import { nomeDaVaga, type LugarOcupado } from '../../dominio/escalacao'
import { POSICAO } from '../../dominio/formacoes'

/** O lugar do campo de que a observação fala: o do titular citado ou o primeiro com aquele nome. */
export function lugarDa(observacao: Observacao, ocupados: LugarOcupado[]): LugarOcupado | undefined {
  const doTitular = ocupados.find((l) => l.titular !== null && l.titular.id === observacao.jogadorIds[0])
  if (observacao.tipo === 'contrato') return doTitular
  const { posicao } = observacao.dados
  const mesmaPosicao = (l: LugarOcupado) => POSICAO[l.vaga.posicao].nome.toLowerCase() === posicao
  return doTitular && mesmaPosicao(doTitular) ? doTitular : ocupados.find(mesmaPosicao)
}

/** A que pede contratação: sucessão primeiro, depois falta de opções. As outras duas não vão para o topo. */
export function maisUrgente(observacoes: Observacao[], ocupados: LugarOcupado[]) {
  const observacao = observacoes.find((o) => o.tipo === 'sucessao') ?? observacoes.find((o) => o.tipo === 'profundidade')
  const lugar = observacao && lugarDa(observacao, ocupados)
  return observacao && lugar ? { observacao, lugar } : null
}

interface Propriedades {
  observacoes: Observacao[]
  ocupados: LugarOcupado[]
  chaveDe: (jogadorId: number | undefined) => string | undefined
  aoVerPosicao: (chave: string) => void
}

export function Observacoes({ observacoes, ocupados, chaveDe, aoVerPosicao }: Propriedades) {
  if (observacoes.length === 0) return <p>Nada a apontar com os dados de hoje.</p>
  return (
    <ul className="observacoes">
      {observacoes.map((o) => {
        const lugar = lugarDa(o, ocupados)
        const jogador = chaveDe(o.jogadorIds[0])
        return (
          <li key={`${o.tipo}:${o.mensagem}`}>
            <span>{o.mensagem}</span>
            {lugar ? (
              <button type="button" className="ligacao" onClick={() => aoVerPosicao(lugar.vaga.chave)}>
                Ver {nomeDaVaga(lugar.vaga).toLowerCase()}
              </button>
            ) : jogador && <a className="ligacao" href={`#/elenco/${jogador}`}>Ver jogador</a>}
          </li>
        )
      })}
    </ul>
  )
}
