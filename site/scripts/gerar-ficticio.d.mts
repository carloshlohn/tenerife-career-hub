import type { DadosSave, JogadorSave } from '../src/contrato/arquivoSave'

export interface Rascunho extends Omit<DadosSave, 'colunas' | 'linhas'> {
  jogadores: JogadorSave[]
}

export interface Opcoes {
  dataCarreira?: string
  /** Quantas partidas a temporada já teve. Sem isto, cerca de uma por semana desde julho. */
  partidas?: number
  /** Deixa um jogador sem a atuação da última partida, com o aviso correspondente. */
  incompleta?: boolean
  /** Muda a semente para sortear outros valores. */
  semente?: number
  /** Altera a carreira antes de virar linhas; é o jeito de montar cada cenário de teste. */
  ajustar?: (rascunho: Rascunho) => void
}

export function gerarCarreiraFicticia(opcoes?: Opcoes): DadosSave
export function montarArquivo(dados: unknown, cabecalho?: Record<string, unknown>): Buffer
export function gerarArquivoFicticio(opcoes?: Opcoes): Buffer
