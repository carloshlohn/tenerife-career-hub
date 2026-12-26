// Pedaços pequenos usados em mais de uma tela do Mercado.
import { useId, type ReactNode } from 'react'
import type { Posicao } from '../../contrato/arquivoSave'
import type { DadosJogador, Moeda } from '../../dados/modelos'
import { contratoNoFim, estaLivre, umaCasa, type Escondidos } from '../../dominio/busca'
import { rotuloPotencial } from '../../dominio/encaixe'
import { POSICAO } from '../../dominio/formacoes'
import { formatarDinheiro } from '../../ui/dinheiro'

/** Uma de cada: as laterais das posições centrais (LCB, RS…) já estão no mesmo grupo. */
export const POSICOES_DE_BUSCA: Posicao[] = ['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'RM', 'LM', 'CAM', 'RW', 'LW', 'ST']

export const siglas = (j: DadosJogador) => [...new Set(j.posicoes.map((p) => POSICAO[p].sigla))].join(', ')
export const inteiro = new Intl.NumberFormat('pt-BR')

export function descreverEscondidos({ salario, nivel, emprestado }: Escondidos): string {
  const partes = [
    salario > 0 && `${inteiro.format(salario)} pelo salário`,
    nivel > 0 && `${inteiro.format(nivel)} pelo nível`,
    emprestado > 0 && `${inteiro.format(emprestado)} por empréstimo em curso`,
  ].filter(Boolean)
  return partes.length > 0 ? `Fora do alcance: ${partes.join(', ')}.` : ''
}

/** O clube, com o aviso de quem está nele por empréstimo. */
export const descreverClube = (j: DadosJogador) =>
  `${clubeDe(j) ?? 'clube não informado'}${j.donoId === null ? '' : ' (emprestado)'}`
export const clubeDe = (j: DadosJogador) => (estaLivre(j) ? 'Livre' : j.clube)
/** "1,4 acima do titular". `quem` traz a preposição. */
export function contraQuem(diferenca: number, quem: string): string {
  const valor = umaCasa(Math.abs(diferenca))
  return valor === '0,0' ? `no nível ${quem}` : `${valor} ${diferenca > 0 ? 'acima' : 'abaixo'} ${quem}`
}
export const porSemana = (valor: number | null, moeda: Moeda) =>
  valor === null ? 'salário não informado' : `${formatarDinheiro(valor, moeda)} por semana`

export function descreverContrato(j: DadosJogador, hoje: string): string {
  if (estaLivre(j)) return 'sem clube'
  if (j.contratoAte === null) return 'contrato não informado'
  return contratoNoFim(j, hoje) ? `contrato acaba em ${j.contratoAte}` : `contrato até ${j.contratoAte}`
}

export function descreverPotencial(j: DadosJogador, hoje: string): string {
  if (j.potencial === null) return 'potencial não informado'
  return rotuloPotencial(j, hoje) === 'margem' ? `pode chegar a ${j.potencial}` : `pico ${j.potencial}`
}

/** O rótulo fica sempre visível, acima do controle. */
export function Controle({ rotulo, dica, children }: { rotulo: string; dica?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return (
    <div className="mercado-controle">
      <label htmlFor={id}>{rotulo}</label>
      {children(id)}
      {dica && <small>{dica}</small>}
    </div>
  )
}

interface Numero {
  rotulo: string
  valor: number | null
  aoMudar: (valor: number | null) => void
  /** Mostra os pontos de milhar. */
  dinheiro?: boolean
  dica?: string
}

/** Só aceita algarismos, então nunca há valor inválido; vazio é `null`. */
export function CampoNumero({ rotulo, valor, aoMudar, dinheiro, dica }: Numero) {
  return (
    <Controle rotulo={rotulo} dica={dica}>
      {(id) => (
        <input
          id={id}
          className="controle numeros"
          inputMode="numeric"
          autoComplete="off"
          value={valor === null ? '' : dinheiro ? inteiro.format(valor) : valor}
          onChange={(e) => {
            const algarismos = e.target.value.replace(/\D/g, '').slice(0, dinheiro ? 12 : 4)
            aoMudar(algarismos === '' ? null : Number(algarismos))
          }}
        />
      )}
    </Controle>
  )
}
