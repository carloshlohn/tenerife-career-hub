import type { Mudanca } from '../../dominio/estatisticas'
import { comSinal } from './dadosElenco'

/** Quem mais subiu e quem mais caiu de overall na temporada. `nomes` traz só quem está no elenco. */
export function Mudancas({ mudancas, nomes }: { mudancas: Mudanca[]; nomes: Map<string, string> }) {
  const doElenco = mudancas.filter((m) => nomes.has(m.jogadorChave))
  if (doElenco.length === 0) return <p>Importe outro save desta temporada para ver quem subiu e quem caiu.</p>
  const lista = (titulo: string, itens: Mudanca[], nenhum: string) => (
    <div>
      <h3>{titulo}</h3>
      {itens.length === 0 ? <p className="ausente">{nenhum}</p> : (
        <ul>
          {itens.map((m) => (
            <li key={m.jogadorChave}>
              <a className="ligacao" href={`#/elenco/${m.jogadorChave}`}>{nomes.get(m.jogadorChave)}</a>
              <span className="numeros ausente">de {m.antes} para</span>
              <span className="overall">{m.depois}</span>
              <span className="numeros">{comSinal(m.diferenca)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
  return (
    <div className="mudancas">
      {lista('Maiores altas', doElenco.filter((m) => m.diferenca > 0).slice(0, 5), 'Ninguém subiu de overall.')}
      {lista('Maiores quedas', doElenco.filter((m) => m.diferenca < 0).reverse().slice(0, 5), 'Ninguém caiu de overall.')}
    </div>
  )
}
