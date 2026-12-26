// Pedaços usados pelas duas abas.
import type { ReactNode } from 'react'
import { nomePor, type Dados } from './dadosEstatisticas'

/** O valor e, quando ele pode crescer com o que o save não trouxe, a marca "parcial". */
export function Parcial({ se, children }: { se: boolean; children: ReactNode }) {
  return <>{children}{se && <> <span className="parcial">parcial</span></>}</>
}

/** O nome, com ligação para a ficha e a marca de quem não está mais no clube. */
export function NomeDoJogador({ dados, chave, jogadorId }: { dados: Dados; chave: string; jogadorId: number }) {
  const noElenco = dados.jogadores.some((j) => j.id === chave && j.noElenco)
  return (
    <>
      <a href={`#/elenco/${chave}`}>{nomePor(dados, chave, jogadorId)}</a>
      {!noElenco && <> <span className="parcial">saiu</span></>}
    </>
  )
}
