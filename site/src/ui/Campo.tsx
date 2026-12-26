import type { ReactNode } from 'react'
import type { Formacao } from '../dados/modelos'
import { FORMACOES, POSICAO, type PosicaoNoCampo } from '../dominio/formacoes'
import './Campo.css'

interface Propriedades {
  formacao: Formacao
  /** O que mostrar em cada posição: nome do titular, encaixe, opções. */
  conteudo: (posicao: PosicaoNoCampo) => ReactNode
  /** Texto completo ao passar o mouse, para quando o conteúdo for cortado. */
  titulo?: (posicao: PosicaoNoCampo) => string | undefined
  /** Número curto ao lado da sigla, como o encaixe: "ATA 66,9". */
  detalhe?: (posicao: PosicaoNoCampo) => ReactNode
  /** Número da camisa. Sem ela, valem os de 1 a 11 da escalação clássica. */
  numero?: (posicao: PosicaoNoCampo) => number | null
  /** Camisa cor de areia: o lugar pede atenção. Diga o motivo também em texto. */
  atencao?: (posicao: PosicaoNoCampo) => boolean
  /** `chave` da posição aberta. */
  selecionada?: string | null
  /** Sem ela, o campo é só leitura. */
  aoEscolher?: (posicao: PosicaoNoCampo) => void
}

/** Números da escalação clássica, de 1 a 11, na ordem de FORMACOES: valem quando não se sabe o da camisa. */
export const NUMEROS: Record<Formacao, number[]> = {
  '4-4-2': [1, 3, 5, 4, 2, 11, 6, 8, 7, 10, 9],
  '4-2-3-1': [1, 3, 5, 4, 2, 6, 8, 11, 10, 7, 9],
  '4-3-3': [1, 3, 5, 4, 2, 8, 6, 10, 11, 9, 7],
  '4-1-4-1': [1, 3, 5, 4, 2, 6, 11, 8, 10, 7, 9],
  '3-5-2': [1, 3, 5, 4, 11, 6, 8, 2, 10, 7, 9],
  '5-3-2': [1, 3, 5, 6, 4, 2, 11, 8, 7, 10, 9],
}

/** Campo vertical, com o Tenerife atacando para cima. */
export function Campo({ formacao, conteudo, titulo, detalhe, numero, atencao, selecionada, aoEscolher }: Propriedades) {
  return (
    <div className="campo">
      <svg className="campo-linhas" viewBox="0 0 68 88" aria-hidden="true">
        <path d="M1 1H67V87H1Z M1 44H67" />
        <circle cx="34" cy="44" r="8" />
        <path d="M14 1V14H54V1 M25 1V6H43V1 M28 14A7 7 0 0 0 40 14" />
        <path d="M14 87V74H54V87 M25 87V82H43V87 M28 74A7 7 0 0 1 40 74" />
      </svg>
      <ol aria-label={`Formação ${formacao}`}>
        {FORMACOES[formacao].map((posicao, i) => {
          const { sigla, nome } = POSICAO[posicao.posicao]
          const miolo = (
            <>
              <svg className={atencao?.(posicao) ? 'camisa camisa-atencao' : 'camisa'} viewBox="0 0 64 58" aria-hidden="true">
                <path d="M20 3 4 11 1 27 12 30 13 56H51L52 30 63 27 60 11 44 3C40 10 24 10 20 3Z" />
                <text x="32" y="42">{numero?.(posicao) ?? NUMEROS[formacao][i]}</text>
              </svg>
              <span className="so-leitor">{nome}: </span>
              <span className="campo-conteudo" title={titulo?.(posicao)}>{conteudo(posicao)}</span>
              <span className="campo-sigla">
                <span aria-hidden="true">{sigla}</span>
                {detalhe && <> {detalhe(posicao)}</>}
              </span>
            </>
          )
          return (
            <li key={posicao.chave} style={{ left: `${posicao.x}%`, top: `${posicao.y}%` }}>
              {aoEscolher ? (
                <button
                  type="button"
                  className="campo-lugar"
                  aria-pressed={posicao.chave === selecionada}
                  onClick={() => aoEscolher(posicao)}
                >
                  {miolo}
                </button>
              ) : (
                <div className="campo-lugar">{miolo}</div>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
