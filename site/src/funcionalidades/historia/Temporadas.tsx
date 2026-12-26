import type { Partida, Temporada } from '../../dados/modelos'
import { nomeDaTemporadaEm } from '../../dominio/calendario'
import { jogosEncerrados } from '../../dominio/mar'
import { Origens } from './Origens'

export function Temporadas({ temporadas, partidas }: { temporadas: Temporada[]; partidas: Partida[] }) {
  const encerradas = temporadas.filter((t) => t.encerrada).sort((a, b) => b.inicio.localeCompare(a.inicio))
  if (encerradas.length === 0) {
    return <p className="historia-nota">Nenhuma temporada encerrada ainda. O resumo de cada uma fica aqui.</p>
  }
  return (
    <ul className="temporadas">
      {encerradas.map((t) => {
        const r = t.resumo
        const jogos = jogosEncerrados(partidas, t.id).filter((j) => j.tipo !== 'amistoso')
        return (
          <li key={t.id}>
            <h3 className="placar-numero">{nomeDaTemporadaEm(t.inicio)}</h3>
            {(t.fimNaoImportado || r?.parcial) && (
              <p className="temporadas-parcial">
                Resumo parcial: {t.fimNaoImportado
                  ? 'falta o save do fim da temporada.'
                  : 'faltavam jogos ou estatísticas que o save não trouxe.'}
              </p>
            )}
            {r ? (
              <dl>
                <div><dt>Posição</dt><dd>{r.posicao === null ? 'não informado' : `${r.posicao}º`}</dd></div>
                <div><dt>Jogos</dt><dd>{r.jogos}</dd></div>
                <div><dt>Vitórias</dt><dd>{r.vitorias}</dd></div>
                <div><dt>Empates</dt><dd>{r.empates}</dd></div>
                <div><dt>Derrotas</dt><dd>{r.derrotas}</dd></div>
                <div><dt>Gols</dt><dd>{r.golsPro} a {r.golsContra}</dd></div>
              </dl>
            ) : (
              <p className="historia-nota">Resumo não informado.</p>
            )}
            {/* Sem jogos guardados, a origem é a do próprio registro da temporada. */}
            <Origens registros={jogos.length > 0 ? jogos : [t]} />
          </li>
        )
      })}
    </ul>
  )
}
