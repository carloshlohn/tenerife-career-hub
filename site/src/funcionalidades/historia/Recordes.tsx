import { useMemo } from 'react'
import type { Partida } from '../../dados/modelos'
import { diaEMes } from '../../dominio/datas'
import type { Jogado } from '../../dominio/mar'
import { Botao } from '../../ui/Botao'
import { Origens } from './Origens'
import { calcularRecordes } from './recordes'

export function Recordes({ partidas, nomes, aoAbrir }: {
  partidas: Partida[]
  nomes: Map<string, string>
  aoAbrir: (jogo: Jogado) => void
}) {
  const r = useMemo(() => calcularRecordes(partidas), [partidas])
  if (r.jogos === 0) {
    return <p className="historia-nota">Os recordes começam no primeiro jogo oficial registrado.</p>
  }
  const v = r.maiorVitoria
  const artilheiros = r.artilheiros.map((a) => nomes.get(a.chave) ?? `Jogador ${a.id}`)
  return (
    <>
      <dl className="recordes">
        <div>
          <dt>Maior vitória</dt>
          {v ? (
            <>
              <dd className="placar-numero">{v.golsPro} a {v.golsContra}</dd>
              <dd>
                {v.adversario}, {v.mando === 'casa' ? 'em casa' : 'fora'}
                {v.data && `, ${diaEMes(v.data)} de ${v.data.slice(0, 4)}`}
              </dd>
              <dd><Origens registros={[v]} /></dd>
              <dd><Botao tipo="discreto" onClick={() => aoAbrir(v)}>Ver o jogo</Botao></dd>
            </>
          ) : <dd>Nenhuma vitória ainda</dd>}
        </div>
        <div>
          <dt>{artilheiros.length > 1 ? 'Artilheiros' : 'Artilheiro'}</dt>
          {artilheiros.length > 0 ? (
            <>
              <dd className="placar-numero">{r.artilheiros[0]!.gols} {r.artilheiros[0]!.gols === 1 ? 'gol' : 'gols'}{artilheiros.length > 1 && ' cada'}</dd>
              <dd>{artilheiros.join(', ')}</dd>
              <dd><Origens registros={r.jogosDosArtilheiros} /></dd>
            </>
          ) : <dd>não informado</dd>}
        </div>
        <div>
          <dt>Maior série de vitórias</dt>
          {r.sequencia > 0 ? (
            <>
              <dd className="placar-numero">{r.sequencia} {r.sequencia === 1 ? 'vitória' : 'vitórias'}</dd>
              <dd><Origens registros={r.jogosDaSequencia} /></dd>
            </>
          ) : <dd>Nenhuma vitória ainda</dd>}
        </div>
      </dl>
      <p className="historia-nota">
        Só jogos oficiais registrados aqui.
        {r.faltamAutores && ' Há gols sem autor conhecido, então a artilharia pode estar incompleta.'}
      </p>
    </>
  )
}
