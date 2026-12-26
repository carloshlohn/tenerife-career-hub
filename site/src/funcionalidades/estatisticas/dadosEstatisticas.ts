// O que a área Estatísticas lê, e os números já prontos para as duas abas.
import type { Posicao } from '../../contrato/arquivoSave'
import type { Classificacao, Partida, Temporada } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { idade } from '../../dominio/encaixe'
import {
  faltaAtuacao, FILTROS, filtroPadrao, jogosDoFiltro, type Atleta, type FiltroDeJogos,
} from '../../dominio/estatisticasDoTime'
import type { Jogado } from '../../dominio/mar'
import { funcaoDe } from '../../dominio/perfis'
import { jogosQueFaltam, temporadaMostrada } from '../../dominio/temporada'
import { carregarElenco, dadosDe, nomeDe, type DadosDoElenco } from '../elenco/dadosElenco'

export interface Dados extends DadosDoElenco {
  classificacoes: Classificacao[]
  nomes: Map<string, string>
  atletas: Map<string, Atleta>
}

export async function carregar(): Promise<Dados> {
  const [elenco, classificacoes] = await Promise.all([carregarElenco(), repos.classificacoes.listar()])
  return {
    ...elenco, classificacoes,
    nomes: new Map(elenco.jogadores.map((j) => [j.id, nomeDe(dadosDe(j))])),
    atletas: new Map(elenco.jogadores.map((j) => [
      j.id, { posicao: j.jogador.posicoes[0] ?? null, idadeEm: (data: string) => idade(j.jogador, data) },
    ])),
  }
}

export interface Selecao {
  temporada: Temporada | null
  temporadaId: string
  filtro: FiltroDeJogos
  /** Ninguém escolheu o filtro, e nenhum jogo oficial foi lido. */
  soHaAmistosos: boolean
  jogos: Jogado[]
  /** A temporada tem algum jogo com placar, em qualquer filtro. */
  temJogos: boolean
  /** Os jogos da temporada que o save pode não ter trazido. */
  faltam: { oficiais: boolean; amistosos: boolean }
  /** Podem faltar jogos deste filtro: nenhum total está fechado. */
  parcial: boolean
  /** Podem faltar jogos ou o que alguém fez neles: notas, minutos e autores dos gols não estão fechados. */
  atuacoesParciais: boolean
}

/** A temporada e os jogos que o endereço pede: `?ano=2026&jogos=todos`. */
export function selecionar(dados: Dados, parametros: URLSearchParams): Selecao {
  const ano = parametros.get('ano')
  const temporada = dados.temporadas.find((t) => ano !== null && t.inicio.startsWith(ano)) ?? temporadaMostrada(dados.temporadas)
  const temporadaId = temporada?.id ?? dados.temporadaId
  const pedido = FILTROS.find((f) => f === parametros.get('jogos'))
  const padrao = filtroPadrao(dados.partidas, temporadaId)
  const filtro = pedido ?? padrao
  const faltam = temporada ? jogosQueFaltam(temporada, dados) : { oficiais: false, amistosos: false }
  const jogos = jogosDoFiltro(dados.partidas, temporadaId, filtro)
  const parcial = (filtro !== 'amistosos' && faltam.oficiais) || (filtro !== 'oficiais' && faltam.amistosos)
  return {
    temporada, temporadaId, filtro, jogos, faltam, parcial, soHaAmistosos: pedido === undefined && padrao === 'amistosos',
    temJogos: jogosDoFiltro(dados.partidas, temporadaId, 'todos').length > 0,
    atuacoesParciais: parcial || faltaAtuacao(jogos),
  }
}

export const SETORES = { goleiro: 'Goleiros', defesa: 'Defesa', meio: 'Meio-campo', ataque: 'Ataque' } as const
export type Setor = keyof typeof SETORES

export function setorDe(posicao: Posicao): Setor {
  const funcao = funcaoDe(posicao)
  if (funcao === 'goleiro') return 'goleiro'
  if (funcao === 'zagueiro' || funcao === 'lateral') return 'defesa'
  return funcao === 'atacante' || posicao === 'RW' || posicao === 'LW' ? 'ataque' : 'meio'
}

export const nomePor = (dados: Dados, chave: string, jogadorId: number) => dados.nomes.get(chave) ?? `Jogador ${jogadorId}`
export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

const duasCasasFixas = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const duasCasas = (valor: number) => duasCasasFixas.format(valor)
const inteiroComPonto = new Intl.NumberFormat('pt-BR')
export const comPonto = (valor: number) => inteiroComPonto.format(valor)
export const porcento = (parte: number) => `${Math.round(parte * 100)}%`
export const temAtuacoes = (jogos: Partida[]) => jogos.some((j) => j.atuacoes.length > 0)
