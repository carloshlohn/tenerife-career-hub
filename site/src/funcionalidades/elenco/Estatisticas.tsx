import { useState, type ReactNode } from 'react'
import type { Jogador } from '../../dados/modelos'
import { resumoTemporada, totaisParciais, type Digitados, type Numeros } from '../../dominio/estatisticas'
import { Rotulo } from '../../ui/Rotulo'
import { Valor } from '../../ui/Valor'
import { fontesDosTotais, nomeDaTemporada, umaCasa, type DadosDoElenco } from './dadosElenco'

const MARCA = <> <span className="parcial">parcial</span></>

/** Números de uma temporada: os do save por competição e, à parte, os digitados. */
export function Estatisticas({ registro, dados }: { registro: Jogador; dados: DadosDoElenco }) {
  const ids = [
    ...new Set([...dados.temporadas.map((t) => t.id), ...dados.partidas.map((p) => p.temporadaId), dados.temporadaId]),
  ].filter(Boolean)
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const temporadaId = escolhida ?? dados.temporadaId
  const ref = { jogadorId: registro.jogadorId, jogadorChave: registro.id }
  const { competicoes, total, amistosos, digitados } = resumoTemporada(ref, dados.partidas, temporadaId)
  const parciais = totaisParciais(ref, fontesDosTotais(dados, temporadaId))
  const parcial = parciais.oficiais || parciais.amistosos
  const goleiro = registro.jogador.posicoes[0] === 'GK'
  const doSave = [total, ...(amistosos ? [amistosos] : [])]
  const { playstyles, playstylesPlus } = registro.jogador

  const linha = (chave: string, nome: ReactNode, n: Numeros, incompleta: boolean, classe?: string) => {
    // Zero só quando se sabe que é zero.
    const semDado = n.jogos === 0 && incompleta
    const contagem = (valor: number) => <Valor>{semDado ? null : valor}</Valor>
    return (
      <tr key={chave} className={classe}>
        <th scope="row">{nome}{incompleta && MARCA}</th>
        <td>{contagem(n.jogos)}</td>
        <td><Valor>{semDado ? null : n.minutos}</Valor>{n.minutos !== null && n.faltamMinutos && MARCA}</td>
        {goleiro && <td>{contagem(n.semSofrerGol)}</td>}
        <td>{contagem(n.gols)}</td>
        <td>{contagem(n.assistencias)}</td>
        <td><Valor>{n.nota === null ? null : umaCasa(n.nota)}</Valor></td>
      </tr>
    )
  }

  return (
    <section aria-labelledby="estatisticas">
      <div className="secao-topo">
        <h2 id="estatisticas">Estatísticas</h2>
        {ids.length > 1 ? (
          <label className="ao-fim">
            Temporada{' '}
            <select className="controle" value={temporadaId} onChange={(e) => setEscolhida(e.target.value)}>
              {ids.map((id) => <option key={id} value={id}>{nomeDaTemporada(id, dados.temporadas)}</option>)}
            </select>
          </label>
        ) : temporadaId && <span className="ao-fim ausente">{nomeDaTemporada(temporadaId, dados.temporadas)}</span>}
      </div>
      <Rotulo natureza="jogo" entrada="importada" />
      {total.jogos > 0 || amistosos ? (
        <table className="quadro">
          <thead>
            <tr>
              <th scope="col">Competição</th>
              <th scope="col">Jogos</th>
              <th scope="col"><abbr title="Minutos">Min.</abbr></th>
              {goleiro && <th scope="col">Sem sofrer gol</th>}
              <th scope="col">Gols</th>
              <th scope="col"><abbr title="Assistências">Assist.</abbr></th>
              <th scope="col">Nota</th>
            </tr>
          </thead>
          <tbody>
            {competicoes.map((c) => linha(c.competicao, c.competicao, c.numeros, parciais.oficiais))}
            {linha('total', 'Total oficial', total, parciais.oficiais, 'quadro-total')}
            {amistosos && linha('amistosos', 'Amistosos', amistosos, parciais.amistosos)}
          </tbody>
        </table>
      ) : <p>{parcial ? 'Nenhum jogo dele entre os que foram lidos.' : 'Nenhum jogo dele nos saves desta temporada.'}</p>}
      {parcial && <p className="nota-de-rodape">Parcial: há jogos que o save não mostrou por completo.</p>}
      {doSave.some((n) => n.notaArredondada) && (
        <p className="nota-de-rodape">A média usa a nota arredondada nos jogos mais antigos.</p>
      )}
      {doSave.some((n) => n.faltamMinutos) && <p className="nota-de-rodape">Faltam os minutos de alguns jogos.</p>}
      <div className="digitados">
        <Rotulo natureza="jogo" entrada="manual" />
        {digitados.competicoes.length > 0 || digitados.amistosos ? (
          <table className="quadro">
            <thead>
              <tr>
                <th scope="col">Competição</th>
                <th scope="col">Gols</th>
                <th scope="col"><abbr title="Assistências">Assist.</abbr></th>
                <th scope="col"><abbr title="Cartões amarelos">Amar.</abbr></th>
                <th scope="col"><abbr title="Cartões vermelhos">Verm.</abbr></th>
                <th scope="col">Lesões</th>
              </tr>
            </thead>
            <tbody>
              {digitados.competicoes.map((c) => linhaDigitada(c.competicao, c.numeros))}
              {digitados.competicoes.length > 0 && linhaDigitada('Total oficial', digitados.total, 'quadro-total')}
              {digitados.amistosos && linhaDigitada('Amistosos', digitados.amistosos)}
            </tbody>
          </table>
        ) : <p>Nenhum gol, cartão ou lesão registrado por você.</p>}
        <p className="nota-de-rodape">
          Gols e assistências digitados só contam nos jogos que o save não trouxe, e nunca se somam aos dele.
        </p>
      </div>
      {playstyles.length + playstylesPlus.length > 0 && (
        <p className="estilos">
          <strong>PlayStyles</strong> {[...playstylesPlus.map((p) => `${p}+`), ...playstyles].join(', ')}
        </p>
      )}
    </section>
  )
}

const linhaDigitada = (nome: string, d: Digitados, classe?: string) => (
  <tr key={nome} className={classe}>
    <th scope="row">{nome}</th>
    <td>{d.gols}</td>
    <td>{d.assistencias}</td>
    <td>{d.amarelos}</td>
    <td>{d.vermelhos}</td>
    <td>{d.lesoes}</td>
  </tr>
)
