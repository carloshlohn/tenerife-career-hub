// O pedido de importar um save, que pode vir de qualquer tela: quem o atende é a seção Importar, em Hoje.
import { useEffect, useRef } from 'react'
import { Botao } from '../ui/Botao'

/** `undefined`: escolher o arquivo. Um arquivo: o que o site achou na pasta. */
type Pedido = { arquivo?: File }
let pendente: Pedido | null = null
let atender: ((pedido: Pedido) => void) | null = null

export function pedirImportacao(arquivo?: File) {
  if (atender) return atender({ arquivo })
  pendente = { arquivo }
  window.location.hash = '#/hoje'
}

/** Só a seção Importar usa. O pedido feito antes de ela aparecer é atendido quando ela aparece. */
export function useAtenderImportacao(acao: (arquivo?: File) => void) {
  const atual = useRef(acao)
  useEffect(() => { atual.current = acao })
  useEffect(() => {
    const meu = ({ arquivo }: Pedido) => atual.current(arquivo)
    atender = meu
    if (pendente) {
      const pedido = pendente
      pendente = null
      meu(pedido)
    }
    return () => { if (atender === meu) atender = null }
  }, [])
}

/** A saída de toda tela sem dados: o próximo save. */
export const BotaoImportar = ({ tipo = 'principal' }: { tipo?: 'principal' | 'comum' }) => (
  <Botao tipo={tipo} onClick={() => pedirImportacao()}>Importar save</Botao>
)
