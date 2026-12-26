import type { CSSProperties } from 'react'
import type { Jogado } from '../../dominio/mar'

/**
 * O placar em letra de camisa: o Tenerife em peso 900, o adversário em 300. Sempre o Tenerife em cima.
 * Nome comprido encolhe sozinho, conforme o número de letras; os gols não.
 */
export function Placar({ jogo }: { jogo: Jogado }) {
  const letras = { '--letras': jogo.adversario.length } as CSSProperties
  return (
    <div className="placar">
      <p><span>Tenerife</span> <b>{jogo.golsPro}</b></p>
      <p className="placar-outro"><span style={letras}>{jogo.adversario}</span> <b>{jogo.golsContra}</b></p>
    </div>
  )
}
