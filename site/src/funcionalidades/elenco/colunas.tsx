// As linhas da lista do elenco e as colunas de cada modo: ficha, temporada e opções para uma posição.
import type { Moeda } from '../../dados/modelos'
import { formatarDinheiro } from '../../ui/dinheiro'
import type { Coluna } from '../../ui/Tabela'
import { comSinal, umaCasa } from './dadosElenco'

export interface Linha {
  chave: string
  id: number
  nome: string
  overall: number
  mudanca: number | null
  posicoes: string | null
  idade: number | null
  potencial: number | null
  /** Até 24 anos o potencial é margem de crescimento; depois, um pico. */
  cresce: boolean
  salario: number | null
  contrato: number | null
  /** `null` quando não há jogos do save, ou quando ele pode faltar em todos. */
  jogos: number | null
  gols: number | null
  assistencias: number | null
  nota: number | null
  parcial: boolean
  /** Na posição aberta; `null` fora dela ou sem atributos. */
  encaixe: number | null
  diferenca: number | null
  poucosDados: boolean
  titular: boolean
}

const comParcial = (valor: number | string, parcial: boolean) =>
  parcial ? <>{valor} <span className="parcial">parcial</span></> : valor

const NOME: Coluna<Linha> = { chave: 'nome', titulo: 'Jogador', valor: (l) => l.nome, largura: 154 }
const POSICOES: Coluna<Linha> = { chave: 'posicao', titulo: 'Posição', valor: (l) => l.posicoes, largura: 84 }
const IDADE: Coluna<Linha> = { chave: 'idade', titulo: 'Idade', valor: (l) => l.idade, numerica: true, largura: 62 }
const OVERALL: Coluna<Linha> = {
  chave: 'overall', titulo: 'Overall', valor: (l) => l.overall, numerica: true, destaque: true, largura: 88,
}
const EVOLUCAO: Coluna<Linha> = {
  chave: 'evolucao', titulo: 'Evolução', valor: (l) => l.mudanca, celula: (l) => comSinal(l.mudanca!), numerica: true, largura: 82,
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

/** A nota é a única que pode faltar, e "não informado" pede mais espaço. */
const numerosDaTemporada = (largura: number, daNota: number): Coluna<Linha>[] => [
  { chave: 'jogos', titulo: 'Jogos', valor: (l) => l.jogos, celula: (l) => comParcial(l.jogos!, l.parcial), numerica: true, largura },
  { chave: 'gols', titulo: 'Gols', valor: (l) => l.gols, celula: (l) => comParcial(l.gols!, l.parcial), numerica: true, largura },
  {
    chave: 'assistencias', titulo: 'Assist.', valor: (l) => l.assistencias, celula: (l) => comParcial(l.assistencias!, l.parcial),
    numerica: true, largura,
  },
  { chave: 'nota', titulo: 'Nota', valor: (l) => l.nota, celula: (l) => comParcial(umaCasa(l.nota!), l.parcial), numerica: true, largura: daNota },
]

export const COLUNAS_DA_TEMPORADA: Coluna<Linha>[] = [NOME, POSICOES, OVERALL, EVOLUCAO, ...numerosDaTemporada(60, 84)]
/** Sem posição, overall e evolução, que estão na ficha, no campo e em altas e quedas: os números cabem sem rolar. */
export const COLUNAS_DA_TEMPORADA_ESTREITAS: Coluna<Linha>[] = [
  { ...NOME, largura: 100 }, ...numerosDaTemporada(56, 74),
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
