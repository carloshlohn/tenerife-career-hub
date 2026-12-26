// O que a tela de Negociações e o formulário de transferência leem, sempre por `repos`.
import type { Alerta, DadosJogador, LimitesFilosofia, Moeda, Temporada, Transferencia } from '../../dados/modelos'
import { obterFilosofia, obterMoeda, obterPesos } from '../../dados/preferencias'
import { repos } from '../../dados/repositorios'
import { lesionadosEm, ultimoConhecido } from '../../dominio/disponiveis'
import { preencherVagas } from '../../dominio/escalacao'
import { FORMACOES } from '../../dominio/formacoes'
import { baseDaVerba, type BaseDaVerba } from '../../dominio/negocios'
import { lerPropostas, type PropostaLida } from '../../dominio/propostas'
import { PRIMEIRA_TEMPORADA } from '../../dominio/temporada'
import { dadosDe } from '../elenco/dadosElenco'
import { elencoDeAgora } from './dadosMercado'

export const TIPOS_DE_NEGOCIO = { compra: 'Compra', venda: 'Venda', emprestimo: 'Empréstimo', livre: 'Sem custo' } as const

export interface DadosDasNegociacoes {
  transferencias: Transferencia[]
  alertas: Alerta[]
  temporadas: Temporada[]
  elenco: DadosJogador[]
  /** A base do save e os jogadores guardados, sem os do elenco: quem pode chegar. */
  deFora: DadosJogador[]
  verba: BaseDaVerba
  /** Data da carreira na última importação, ou o começo da carreira. */
  hoje: string
  moeda: Moeda
  filosofia: LimitesFilosofia
  /** Null: nenhum save trouxe as propostas. */
  propostas: PropostaLida[] | null
}

export async function carregarNegociacoes(): Promise<DadosDasNegociacoes> {
  const [transferencias, alertas, temporadas, jogadores, importacoes, moeda, filosofia, base, taticas, pesos] = await Promise.all([
    repos.transferencias.listar(), repos.alertas.listar(), repos.temporadas.listar(), repos.jogadores.listar(),
    repos.importacoes.listar(), obterMoeda(), obterFilosofia(), repos.base.obter('base'), repos.taticas.listar(), obterPesos(),
  ])
  const guardados = new Map(jogadores.map((j) => [j.id, j]))
  const chave = (j: DadosJogador) => `${j.id}:${j.nascimento}`
  const doElenco = jogadores.filter((j) => j.noElenco)
  const noElenco = new Set(doElenco.map((j) => j.id))
  const daBase = (base?.jogadores ?? []).filter(
    (j) => j.genero !== 'F' && !j.aposentado && !guardados.has(chave(j)),
  )
  const hoje = importacoes.map((i) => i.dataCarreira).sort().at(-1) ?? PRIMEIRA_TEMPORADA
  const verba = baseDaVerba(importacoes, jogadores, base?.jogadores ?? [], transferencias, base?.nomesAntigos)
  const recebidas = ultimoConhecido(importacoes, 'propostas')
  const atual = elencoDeAgora(jogadores, { transferencias, base: verba })
  const tatica = taticas.find((t) => t.ativa)
  const vagas = FORMACOES[tatica?.formacao ?? '4-4-2']
  return {
    transferencias, alertas, temporadas, moeda, filosofia, verba, hoje,
    propostas: recebidas && lerPropostas(recebidas, {
      elenco: atual, vagas, pesos, hoje, moeda, lesionados: lesionadosEm(importacoes, hoje),
      titulares: tatica?.titulares ?? preencherVagas(vagas, {}, atual, pesos),
    }),
    elenco: doElenco.map(dadosDe).sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')),
    deFora: [...jogadores.filter((j) => !noElenco.has(j.id)).map(dadosDe), ...daBase],
  }
}
