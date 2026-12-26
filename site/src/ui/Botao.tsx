import type { ComponentProps } from 'react'
import './Botao.css'

interface Aparencia {
  /** Um só botão principal por tela ou painel. */
  tipo?: 'principal' | 'comum' | 'discreto'
}

const classes = (tipo: string, extra?: string) => ['botao', `botao-${tipo}`, extra].filter(Boolean).join(' ')

/** O texto começa com um verbo. */
export function Botao({ tipo = 'comum', className, ...resto }: ComponentProps<'button'> & Aparencia) {
  return <button type="button" className={classes(tipo, className)} {...resto} />
}

/** Um endereço com aparência de botão. */
export function BotaoLink({ tipo = 'comum', className, ...resto }: ComponentProps<'a'> & Aparencia) {
  return <a className={classes(tipo, className)} {...resto} />
}
