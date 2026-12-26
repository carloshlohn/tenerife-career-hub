import type { Registro } from '../../dados/modelos'
import { Rotulo } from '../../ui/Rotulo'

/** De onde vêm os registros de um número calculado: um rótulo para cada origem diferente. */
export function Origens({ registros }: { registros: Registro[] }) {
  const unicas = new Map(registros.map((r) => [`${r.natureza}:${r.entrada === 'manual'}`, r]))
  return (
    <span className="origens">
      {[...unicas].map(([chave, r]) => <Rotulo key={chave} natureza={r.natureza} entrada={r.entrada} />)}
    </span>
  )
}
