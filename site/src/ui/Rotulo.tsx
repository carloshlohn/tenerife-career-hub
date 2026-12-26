import type { Entrada, Natureza } from '../dados/modelos'
import './Rotulo.css'

function origem(natureza: Natureza, entrada: Entrada): [classe: string, texto: string] {
  if (natureza === 'real') return ['real', 'História real']
  if (natureza === 'ficcao') return ['ficcao', 'Ficção']
  return entrada === 'manual' ? ['seu', 'Registrado por você'] : ['jogo', 'Dado do jogo']
}

/** De onde vem uma informação: um dos quatro rótulos da especificação. */
export function Rotulo({ natureza, entrada }: { natureza: Natureza; entrada: Entrada }) {
  const [classe, texto] = origem(natureza, entrada)
  return <span className={`rotulo rotulo-${classe}`}>{texto}</span>
}
