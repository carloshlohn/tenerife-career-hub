// As contas do clube no save, somadas por categoria. Não são a verba de transferências, e não entram nela.
import type { CATEGORIAS, Contas } from '../contrato/arquivoSave'

type Categoria = (typeof CATEGORIAS)[number]
const NOMES: Record<Categoria, string> = {
  vendaDeJogadores: 'Venda de jogadores', bilheteria: 'Bilheteria', carnes: 'Carnês de ingressos', premios: 'Prêmios de competições',
  salarios: 'Salários', jogoEmCasa: 'Jogos em casa',
}
const SEM_NOME_NO_SAVE = 'Outros, sem nome no save'
export const nomeDaCategoria = (categoria: Categoria | null) => (categoria === null ? SEM_NOME_NO_SAVE : NOMES[categoria])

export interface LinhaDeConta { nome: string; valor: number }
export interface ResumoDasContas {
  receitas: LinhaDeConta[]
  despesas: LinhaDeConta[]
  /** O que o save soma sem dizer se entrou ou saiu. */
  semTipo: number
}

/** Da maior à menor, com as sem nome somadas no fim. Null quando os totais não puderam ser lidos. */
export function resumirContas({ totais }: Contas): ResumoDasContas | null {
  if (!totais) return null
  const lado = (tipo: 'receita' | 'despesa'): LinhaDeConta[] => {
    const soma = new Map<string, number>()
    for (const t of totais) {
      if (t.tipo === tipo) soma.set(nomeDaCategoria(t.categoria), (soma.get(nomeDaCategoria(t.categoria)) ?? 0) + t.valor)
    }
    return [...soma].map(([nome, valor]) => ({ nome, valor }))
      .sort((a, b) => Number(a.nome === SEM_NOME_NO_SAVE) - Number(b.nome === SEM_NOME_NO_SAVE) || b.valor - a.valor)
  }
  return {
    receitas: lado('receita'), despesas: lado('despesa'),
    semTipo: totais.filter((t) => t.tipo === null).reduce((soma, t) => soma + t.valor, 0),
  }
}
