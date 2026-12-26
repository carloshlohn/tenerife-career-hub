// O que as telas de Temporada leem, sempre por `repos`.
import type {
  Classificacao, Importacao, Jogador, Meta, Partida, PesosPorFuncao, Tatica, Temporada, VersaoSliders,
} from '../../dados/modelos'
import { obterPesos } from '../../dados/preferencias'
import { repos } from '../../dados/repositorios'
import { temporadaAtual } from '../../dominio/temporada'
import { dadosDe, nomeDe } from '../elenco/dadosElenco'

export interface DadosDaTemporada {
  partidas: Partida[]
  /** Da mais antiga à mais nova; inclui a atual, mesmo que ainda não esteja guardada. */
  temporadas: Temporada[]
  atual: Temporada
  jogadores: Jogador[]
  taticas: Tatica[]
  classificacoes: Classificacao[]
  /** Inclui as arquivadas. */
  metas: Meta[]
  importacoes: Importacao[]
  sliders: VersaoSliders[]
  pesos: PesosPorFuncao
  /** Nome por `jogadorChave`. */
  nomes: Map<string, string>
}

export async function carregarTemporada(): Promise<DadosDaTemporada> {
  const [partidas, temporadas, jogadores, taticas, classificacoes, metas, importacoes, sliders, pesos] = await Promise.all([
    repos.partidas.listar(), repos.temporadas.listar(), repos.jogadores.listar(), repos.taticas.listar(),
    repos.classificacoes.listar(), repos.metas.listar({ arquivados: true }), repos.importacoes.listar(),
    repos.sliders.listar(), obterPesos(),
  ])
  const atual = temporadaAtual(temporadas)
  if (!temporadas.some((t) => t.id === atual.id)) temporadas.push(atual)
  temporadas.sort((a, b) => a.inicio.localeCompare(b.inicio))
  return {
    partidas, temporadas, atual, jogadores, taticas, classificacoes, metas, importacoes, sliders, pesos,
    nomes: new Map(jogadores.map((j) => [j.id, nomeDe(dadosDe(j))])),
  }
}
