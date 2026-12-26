// Jogadores inventados para os testes do domínio.
import { ATRIBUTOS, type Atributo, type Atributos } from '../contrato/arquivoSave'
import type { DadosJogador } from '../dados/modelos'

export function atributos(valor: number | null, outros: Partial<Atributos> = {}): Atributos {
  const todos = Object.fromEntries(ATRIBUTOS.map((a: Atributo) => [a, valor])) as Atributos
  return { ...todos, ...outros }
}

export function jogador(id: number, dados: Partial<DadosJogador> = {}): DadosJogador {
  return {
    id, nome: `Inventado ${id}`, nascimento: '2000-01-01', genero: 'M', aposentado: false, nacionalidadeId: null,
    posicoes: ['CDM'], overall: 65, potencial: 70, atributos: atributos(70), playstyles: [], playstylesPlus: [],
    pe: null, altura: null, salario: null, clausula: null, contratoAte: null, clubeId: 260, clube: null,
    liga: null, donoId: null, ...dados,
  }
}
