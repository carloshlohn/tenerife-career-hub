import { useState } from 'react'
import { diaEMes } from '../../dominio/datas'
import { BotaoImportar } from '../../estrutura/importacao'
import { Vazio } from '../../estrutura/Pagina'
import { Botao } from '../../ui/Botao'
import { Rotulo } from '../../ui/Rotulo'
import type { Entrada } from './dadosHistoria'

const POR_VEZ = 12

interface Propriedades {
  entradas: Entrada[]
  aoVer: (entrada: Entrada) => void
  aoReescrever: (acontecimentoId: string) => void
}

export function Cronica({ entradas, aoVer, aoReescrever }: Propriedades) {
  const [quantas, setQuantas] = useState(POR_VEZ)
  if (entradas.length === 0) {
    return (
      <Vazio titulo="Nenhuma página escrita" acao={<BotaoImportar />}>
        O primeiro jogo ou a primeira transferência que o save trouxer abre a crônica.
      </Vazio>
    )
  }
  return (
    <>
      <ol className="cronica">
        {entradas.slice(0, quantas).map((e) => {
          const { acontecimento: a, texto } = e
          const quando = `${diaEMes(a.data)} de ${a.data.slice(0, 4)}`
          return (
            <li key={a.id}>
              <p className="cronica-data">{quando}</p>
              <p className="cronica-texto">{texto.texto}</p>
              {e.desatualizado && (
                <div className="cronica-aviso">
                  <p>O registro mudou depois que este texto foi escrito.</p>
                  <Botao onClick={() => aoReescrever(a.id)}>Reescrever texto</Botao>
                </div>
              )}
              <div className="cronica-origem">
                <Rotulo natureza={texto.natureza} entrada={texto.entrada} />
                <span>sobre</span>
                <Rotulo natureza={a.natureza} entrada={a.entrada} />
                <Botao tipo="discreto" onClick={() => aoVer(e)}>
                  Ver o registro<span className="so-leitor"> de {quando}</span>
                </Botao>
              </div>
            </li>
          )
        })}
      </ol>
      {entradas.length > quantas && (
        <Botao onClick={() => setQuantas(quantas + POR_VEZ)}>Mostrar mais antigas</Botao>
      )}
    </>
  )
}
