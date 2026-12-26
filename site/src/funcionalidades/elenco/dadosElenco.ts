// O que as telas de Elenco leem e gravam, sempre por `repos`.
import {
  chaveJogador, novoRegistro, type DadosJogador, type Formacao, type Jogador, type PesosPorFuncao, type Moeda,
  type Foto, type Importacao, type Partida, type Tatica, type Temporada, type Titulares,
} from '../../dados/modelos'
import { obterMoeda, obterPesos } from '../../dados/preferencias'
import { emTransacao, repos } from '../../dados/repositorios'
import { lesionadosEm, type Lesionados } from '../../dominio/disponiveis'
import { temporadaMostrada } from '../../dominio/temporada'

const INICIO_DA_CARREIRA = '2026-07-01'
const TENERIFE = 260

export interface DadosDoElenco {
  jogadores: Jogador[]
  fotos: Foto[]
  partidas: Partida[]
  importacoes: Importacao[]
  temporadas: Temporada[]
  taticas: Tatica[]
  pesos: PesosPorFuncao
  moeda: Moeda
  /** Data da carreira na última importação. */
  hoje: string
  temporadaId: string
  /** Jogos do Tenerife na última tabela de cada temporada. */
  jogosNaTabela: Record<string, number>
  /** Quem o último save dá como machucado, por `jogadorId`. */
  lesionados: Lesionados
}

const porCriacao = (a: { criadoEm: string }, b: { criadoEm: string }) => a.criadoEm.localeCompare(b.criadoEm)

export async function carregarElenco(): Promise<DadosDoElenco> {
  const [jogadores, fotos, partidas, importacoes, temporadas, taticas, classificacoes, pesos, moeda] = await Promise.all([
    repos.jogadores.listar(), repos.fotos.listar(), repos.partidas.listar(), repos.importacoes.listar(),
    repos.temporadas.listar(), repos.taticas.listar(), repos.classificacoes.listar(), obterPesos(), obterMoeda(),
  ])
  importacoes.sort(porCriacao)
  temporadas.sort((a, b) => a.inicio.localeCompare(b.inicio))
  const ultima = importacoes.at(-1)
  const jogosNaTabela: Record<string, number> = {}
  for (const tabela of classificacoes.sort(porCriacao)) {
    const linha = tabela.linhas.find((l) => l.clubeId === TENERIFE)
    if (linha) jogosNaTabela[tabela.temporadaId] = linha.jogos
  }
  const hoje = ultima?.dataCarreira ?? INICIO_DA_CARREIRA
  return {
    jogadores, fotos, partidas, importacoes, temporadas, taticas, pesos, moeda, jogosNaTabela, hoje,
    lesionados: lesionadosEm(importacoes, hoje),
    temporadaId: temporadaMostrada(temporadas)?.id ?? ultima?.temporadaId ?? partidas.at(-1)?.temporadaId ?? '',
  }
}

/** Os dados com o nome corrigido pelo usuário. */
export const dadosDe = ({ jogador, nomeCorrigido }: Jogador): DadosJogador =>
  nomeCorrigido === null ? jogador : { ...jogador, nome: nomeCorrigido }

export const nomeDe = (j: DadosJogador) => j.nome ?? `Jogador ${j.id}`

/** O que cabe na placa do campo: o último nome, com o anterior quando ele é curto ("Silva Jr."). */
export function nomeCurto(j: DadosJogador): string {
  if (j.nome === null) return nomeDe(j)
  const partes = j.nome.trim().split(/\s+/)
  return partes.slice((partes.at(-1)?.length ?? 0) <= 3 ? -2 : -1).join(' ')
}

/**
 * Nomes curtos por `jogadorId`. Quem repete ganha a inicial ("T. Brumal"), depois o nome inteiro e, se ainda
 * assim for igual, um número.
 */
export function nomesCurtos(elenco: DadosJogador[]): Map<number, string> {
  let nomes = elenco.map(nomeCurto)
  const repetido = (nome: string) => nomes.indexOf(nome) !== nomes.lastIndexOf(nome)
  const desfazer = (outro: (j: DadosJogador, nome: string) => string) => {
    nomes = nomes.map((nome, i) => (repetido(nome) ? outro(elenco[i]!, nome) : nome))
  }
  desfazer((j, curto) => (j.nome !== null && j.nome.trim() !== curto ? `${j.nome.trim()[0]}. ${curto}` : curto))
  desfazer((j, nome) => j.nome?.trim() ?? nome)
  const iguais = nomes.filter(repetido)
  const vistos: string[] = []
  return new Map(elenco.map((j, i) => {
    const nome = nomes[i]!
    if (!iguais.includes(nome)) return [j.id, nome]
    vistos.push(nome)
    return [j.id, `${nome} ${vistos.filter((v) => v === nome).length}`]
  }))
}

const umaCasaFixa = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const umaCasa = (valor: number) => umaCasaFixa.format(valor)
export const comSinal = (valor: number) => (valor > 0 ? `+${valor}` : valor < 0 ? `−${-valor}` : '0')
export const dataCurta = (data: string) => data.split('-').reverse().join('/')

/** O que decide se os totais de uma temporada estão completos. */
export const fontesDosTotais = (dados: DadosDoElenco, temporadaId: string) => ({
  partidas: dados.partidas,
  importacoes: dados.importacoes,
  temporadaId,
  jogosNaTabela: dados.jogosNaTabela[temporadaId] ?? null,
  fimNaoImportado: dados.temporadas.find((t) => t.id === temporadaId)?.fimNaoImportado,
})

export function nomeDaTemporada(id: string, temporadas: Temporada[]): string {
  const inicio = temporadas.find((t) => t.id === id)?.inicio
  if (!inicio) return id
  const ano = Number(inicio.slice(0, 4))
  return `${ano}/${String(ano + 1).slice(2)}`
}

export const taticaVazia = (formacao: Formacao = '4-4-2'): Tatica => ({
  ...novoRegistro('jogo', 'manual'), id: `tatica:${formacao}`, nome: formacao, formacao, titulares: {}, ativa: true,
})

/** Grava os titulares da formação e a torna a tática em uso. Há uma tática por formação. */
export function usarTatica(formacao: Formacao, titulares: Titulares): Promise<void> {
  return emTransacao(async () => {
    const todas = await repos.taticas.listar()
    const desta = todas.find((t) => t.formacao === formacao) ?? taticaVazia(formacao)
    await repos.taticas.salvar([
      ...todas.filter((t) => t.ativa && t.id !== desta.id).map((t) => ({ ...t, ativa: false })),
      { ...desta, titulares, ativa: true },
    ])
  })
}

/** Cadastra à mão, com um ID negativo só dele, ou substitui os dados de quem já foi cadastrado assim. */
export function salvarJogadorManual(dados: Omit<DadosJogador, 'id'>, existente?: Jogador): Promise<void> {
  if (existente) return repos.jogadores.salvar({ ...existente, jogador: { ...dados, id: existente.jogadorId } })
  return emTransacao(async () => {
    const todos = await repos.jogadores.listar({ arquivados: true })
    const id = Math.min(0, ...todos.map((j) => j.jogadorId)) - 1
    await repos.jogadores.salvar({
      ...novoRegistro('jogo', 'manual'),
      id: chaveJogador(id, dados.nascimento),
      jogadorId: id,
      jogador: { ...dados, id },
      noElenco: true, numero: null,
      nomeCorrigido: null,
    })
  })
}
