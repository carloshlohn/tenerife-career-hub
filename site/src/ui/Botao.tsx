import type { ComponentProps } from 'react'
import './Botao.css'

interface Aparencia {
  /** Um só botão principal por tela ou painel. */
  tipo?: 'principal' | 'comum' | 'discreto'
}

const classes = (tipo: string, extra?: string) => ['botao', `botao-${tipo}`, extra].filter(Boolean).join(' ')

interface Espera {
  /** Não responde por enquanto, mas guarda o foco: `disabled` o deixaria perdido no meio da ação. */
  ocupado?: boolean
}

/** O texto começa com um verbo. */
export function Botao({ tipo = 'comum', className, ocupado, onClick, ...resto }: ComponentProps<'button'> & Aparencia & Espera) {
  return (
    <button
      type="button"
      className={classes(tipo, className)}
      {...resto}
      aria-disabled={ocupado || resto['aria-disabled']}
      onClick={ocupado ? (e) => e.preventDefault() : onClick}
    />
  )
}

/** Um endereço com aparência de botão. */
export function BotaoLink({ tipo = 'comum', className, ...resto }: ComponentProps<'a'> & Aparencia) {
  return <a className={classes(tipo, className)} {...resto} />
}
