// As linhas da lista do elenco e as colunas de cada modo: ficha e opções para uma posição.
import type { Moeda } from '../../dados/modelos'
import { formatarDinheiro } from '../../ui/dinheiro'
import type { Coluna } from '../../ui/Tabela'
import { diaComAno, diaCurto } from '../../dominio/datas'
import { umaCasa } from './dadosElenco'

export interface Linha {
  chave: string
  id: number
  nome: string
  overall: number
  posicoes: string | null
  idade: number | null
  potencial: number | null
  /** Até 24 anos o potencial é margem de crescimento; depois, um pico. */
  cresce: boolean
  salario: number | null
  contrato: number | null
  /** Na posição aberta; `null` fora dela ou sem atributos. */
  encaixe: number | null
  diferenca: number | null
  poucosDados: boolean
  titular: boolean
  /** Data de volta de quem está lesionado. */
  retorno: string | null
  hoje: string
}

const NOME: Coluna<Linha> = {
  chave: 'nome', titulo: 'Jogador', valor: (l) => l.nome, largura: 154,
  celula: (l) => l.retorno === null ? l.nome : (
    <>
      {l.nome}{' '}
      <small className="lesionado">
        <span aria-hidden="true">Fora até {diaCurto(l.retorno, l.hoje)}</span>
        <span className="so-leitor">Lesionado até {diaComAno(l.retorno, l.hoje)}</span>
      </small>
    </>
  ),
}
const POSICOES: Coluna<Linha> = { chave: 'posicao', titulo: 'Posição', valor: (l) => l.posicoes, largura: 84 }
const IDADE: Coluna<Linha> = { chave: 'idade', titulo: 'Idade', valor: (l) => l.idade, numerica: true, largura: 62 }
const OVERALL: Coluna<Linha> = {
  chave: 'overall', titulo: 'Overall', valor: (l) => l.overall, numerica: true, destaque: true, largura: 88,
}
const POTENCIAL: Coluna<Linha> = {
  chave: 'potencial', titulo: 'Potencial', valor: (l) => l.potencial, numerica: true, largura: 88,
  celula: (l) => (l.cresce ? <strong className="cresce" title="Margem para crescer">{l.potencial}</strong> : l.potencial),
}
const CONTRATO: Coluna<Linha> = { chave: 'contrato', titulo: 'Até', valor: (l) => l.contrato, numerica: true, largura: 64 }

export const colunasDaFicha = (moeda: Moeda): Coluna<Linha>[] => [
  NOME, POSICOES, OVERALL, IDADE, POTENCIAL,
  {
    chave: 'salario', titulo: 'Salário', valor: (l) => l.salario, numerica: true, largura: 90,
    celula: (l) => formatarDinheiro(l.salario, moeda),
  },
  CONTRATO,
]

export const colunasDaPosicao = (escalar: (jogadorId: number) => void): Coluna<Linha>[] => [
  NOME,
  {
    chave: 'encaixe', titulo: 'Encaixe', valor: (l) => l.encaixe, numerica: true, destaque: true, largura: 100,
    celula: (l) => (
      <>{umaCasa(l.encaixe!)}{l.poucosDados && <span className="parcial"> poucos dados</span>}</>
    ),
  },
  {
    chave: 'diferenca', titulo: 'Contra o titular', valor: (l) => l.diferenca, numerica: true, largura: 122,
    celula: (l) => (l.titular ? '' : `${l.diferenca! > 0 ? '+' : ''}${umaCasa(l.diferenca!).replace('-', '−')}`),
  },
  POSICOES, IDADE, CONTRATO,
  {
    chave: 'escalar', titulo: 'Troca', valor: (l) => (l.titular ? 1 : 0), largura: 78,
    celula: (l) => l.titular ? <span className="ausente">titular</span> : (
      <button type="button" className="ligacao" aria-label={`Escalar ${l.nome}`} onClick={() => escalar(l.id)}>
        Escalar
      </button>
    ),
  },
]
