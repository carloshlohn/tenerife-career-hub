// Regras da temporada: números, posição, metas, sequências e marcos da carreira. Sem banco nem tela.
import type { LinhaTabela } from '../contrato/arquivoSave'
import {
  novoRegistro, type Classificacao, type Escalacao, type Importacao, type Meta, type Partida, type ResumoTemporada, type Tatica,
  type Temporada,
} from '../dados/modelos'
import { ehClassico, nomeComparavel } from './adversario'
import { inicioDaTemporada } from './calendario'
import { totaisParciais } from './estatisticas'
import { emOrdemDeJogo, jaJogada, porData, resultadoDe, type Jogado } from './mar'

export const TENERIFE = 260
export const PRIMEIRA_TEMPORADA = '2026-07-01'

/** Uma por temporada, na ordem. Editáveis quando a temporada chega. */
export const METAS_INICIAIS = [
  'Ficar entre os 12 primeiros e vencer um clássico contra o Las Palmas',
  'Chegar aos playoffs',
  'Subir',
  'Permanecer na La Liga',
] as const

const ano = (inicio: string) => Number(inicio.slice(0, 4))
const ordemDa = (inicio: string) => ano(inicio) - ano(PRIMEIRA_TEMPORADA)

/** Temporada ainda não guardada. O `id` sai do início: criá-la duas vezes dá a mesma. */
export function temporadaNova(inicio: string): Temporada {
  return {
    ...novoRegistro('jogo', 'manual'), id: `temporada:${inicio}`, inicio, fim: null, encerrada: false, resumo: null,
    posicaoDigitada: null, verbaTransferencias: null,
  }
}

/** A que está sendo jogada: a aberta mais nova ou, com todas encerradas, a seguinte à última. */
export function temporadaAtual(temporadas: Temporada[]): Temporada {
  const emOrdem = [...temporadas].sort((a, b) => a.inicio.localeCompare(b.inicio))
  const aberta = emOrdem.filter((t) => !t.encerrada).at(-1)
  if (aberta) return aberta
  const ultima = emOrdem.at(-1)
  return temporadaNova(ultima ? `${ano(inicioDaTemporada(ultima.inicio)) + 1}-07-01` : PRIMEIRA_TEMPORADA)
}

/**
 * A que as telas mostram: a aberta mais nova ou, com todas encerradas, a última, até haver jogo ou save da
 * seguinte. Um registro novo, sem data, vai para `temporadaAtual`.
 */
export function temporadaMostrada(temporadas: Temporada[]): Temporada | null {
  const emOrdem = [...temporadas].sort((a, b) => a.inicio.localeCompare(b.inicio))
  return emOrdem.filter((t) => !t.encerrada).at(-1) ?? emOrdem.at(-1) ?? null
}

/** As metas da temporada. A inicial aparece mesmo antes de ser guardada; `guardadas` inclui as arquivadas. */
export function metasDa(temporada: Temporada, guardadas: Meta[]): Meta[] {
  const id = `meta-inicial:${temporada.id}`
  const descricao = METAS_INICIAIS[ordemDa(temporada.inicio)]
  const visiveis = guardadas
    .filter((m) => m.temporadaId === temporada.id && !m.arquivado)
    .sort((a, b) => Number(b.id === id) - Number(a.id === id) || a.criadoEm.localeCompare(b.criadoEm))
  if (!descricao || guardadas.some((m) => m.id === id)) return visiveis
  return [{ ...novoRegistro('jogo', 'gerada'), id, temporadaId: temporada.id, descricao, situacao: 'aberta' }, ...visiveis]
}

/** As metas previstas para as temporadas depois desta. */
export const metasSeguintes = (temporada: Temporada) =>
  METAS_INICIAIS.map((descricao, i) => ({ inicio: `${ano(PRIMEIRA_TEMPORADA) + i}-07-01`, descricao }))
    .filter((m) => m.inicio > temporada.inicio)

export function resumir(jogos: Jogado[], posicao: number | null = null): ResumoTemporada {
  const r: ResumoTemporada = { jogos: jogos.length, vitorias: 0, empates: 0, derrotas: 0, golsPro: 0, golsContra: 0, posicao }
  for (const jogo of jogos) {
    r[({ V: 'vitorias', E: 'empates', D: 'derrotas' } as const)[resultadoDe(jogo)]]++
    r.golsPro += jogo.golsPro
    r.golsContra += jogo.golsContra
  }
  return r
}

export const pontosDe = (r: ResumoTemporada) => 3 * r.vitorias + r.empates

export interface Posicao {
  valor: number | null
  origem: 'save' | 'digitada'
  /** A linha do Tenerife na tabela do save. */
  linha: LinhaTabela | null
  tabela: Classificacao | null
}

/** A tabela mais nova do save vence a posição digitada. */
export function posicaoNaLiga(classificacoes: Classificacao[], temporada: Temporada): Posicao {
  const tabela = classificacoes
    .filter((c) => c.temporadaId === temporada.id && c.linhas.length > 0)
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm))
    .at(-1) ?? null
  // Antes do primeiro jogo, a tabela é só uma lista: não diz posição nem pontos.
  const linha = tabela?.linhas.find((l) => l.clubeId === TENERIFE && l.jogos > 0) ?? null
  return linha
    ? { valor: linha.posicao, origem: 'save', linha, tabela }
    : { valor: temporada.posicaoDigitada, origem: 'digitada', linha, tabela }
}

/** Ninguém do elenco: só interessa o que falta à temporada inteira. */
const NINGUEM = { jogadorId: 0, jogadorChave: '' }

interface FontesDaTemporada { partidas: Partida[]; importacoes: Importacao[]; classificacoes: Classificacao[] }

/** Se faltam jogos à temporada, oficiais e amistosos. Jogo digitado conta como guardado: o placar dele basta. */
export function jogosQueFaltam(
  temporada: Temporada, { partidas, importacoes, classificacoes }: FontesDaTemporada,
): { oficiais: boolean; amistosos: boolean } {
  return totaisParciais(NINGUEM, {
    partidas: partidas.filter(jaJogada).map((p) => ({ ...p, chaveSave: p.chaveSave ?? p.id })),
    importacoes,
    temporadaId: temporada.id,
    jogosNaTabela: posicaoNaLiga(classificacoes, temporada).linha?.jogos ?? null,
    fimNaoImportado: temporada.fimNaoImportado,
  })
}

/** Se a soma dos jogos oficiais pode estar incompleta. */
export const temporadaParcial = (temporada: Temporada, fontes: FontesDaTemporada): boolean => jogosQueFaltam(temporada, fontes).oficiais

/**
 * O número da rodada de cada jogo da liga encerrado: o digitado ou o seguinte ao do jogo anterior. `ligaEmOrdem`: uma
 * temporada só. `faltamJogos`: a tabela conta jogos que não estão na lista, e então só vale o número digitado.
 */
export function rodadas(ligaEmOrdem: Jogado[], faltamJogos = false): Map<string, number> {
  const numeros = new Map<string, number>()
  let anterior = 0
  for (const jogo of ligaEmOrdem) {
    anterior = jogo.rodada ?? anterior + 1
    if (jogo.rodada !== null || !faltamJogos) numeros.set(jogo.id, anterior)
  }
  return numeros
}

const JOGOS_DA_SEQUENCIA = 3
/** Cada série de vitórias ou derrotas que chegou a três, com o jogo em que chegou. Amistoso não conta nem interrompe. */
export function sequencias(emOrdem: Jogado[]): { resultado: 'V' | 'D'; jogos: number; jogo: Jogado }[] {
  const achadas: ReturnType<typeof sequencias> = []
  let anterior: string | null = null
  let seguidos = 0
  for (const jogo of emOrdem) {
    if (jogo.tipo === 'amistoso') continue
    const resultado = resultadoDe(jogo)
    seguidos = resultado === anterior ? seguidos + 1 : 1
    anterior = resultado
    if (resultado !== 'E' && seguidos === JOGOS_DA_SEQUENCIA) achadas.push({ resultado, jogos: seguidos, jogo })
  }
  return achadas
}

const JOGOS_REDONDOS = 50
/** Marcos da carreira nos jogos oficiais. `todos`: de todas as temporadas, em ordem. */
export function marcosDaCarreira(todos: Jogado[], comecaNaPrimeira: boolean): { chave: string; descricao: string; jogo: Jogado }[] {
  // Sem a primeira temporada, não dá para dizer que algo foi o primeiro.
  if (!comecaNaPrimeira) return []
  const oficiais = todos.filter((j) => j.tipo !== 'amistoso')
  const vitorias = oficiais.filter((j) => resultadoDe(j) === 'V')
  const primeiros = [
    { chave: 'primeira-vitoria', descricao: 'primeira vitória em jogo oficial', jogo: vitorias[0] },
    {
      chave: 'classico', descricao: 'primeira vitória sobre o Las Palmas',
      jogo: vitorias.find((j) => ehClassico(j.adversario)),
    },
  ].flatMap(({ jogo, ...m }) => (jogo ? [{ ...m, jogo }] : []))
  const redondos = oficiais.flatMap((jogo, i) =>
    (i + 1) % JOGOS_REDONDOS === 0
      ? [{ chave: `jogos-${i + 1}`, descricao: `${i + 1} jogos oficiais registrados`, jogo }]
      : [],
  )
  return [...primeiros, ...redondos]
}

/** Os jogos marcados que ainda não têm placar, do mais próximo ao mais distante. */
export const semPlacar = (partidas: Partida[], temporadaId: string) =>
  partidas.filter((p) => p.temporadaId === temporadaId && !jaJogada(p)).sort(porData)

/** O ponto de partida da escalação: a do último jogo ou, sem uma, a tática em uso. Só fica quem está no elenco. */
export function ultimaEscalacao(partidas: Partida[], taticas: Tatica[], elencoIds: Set<number>): Escalacao | null {
  const origem = emOrdemDeJogo(partidas.filter(jaJogada)).findLast((p) => p.escalacao !== null)?.escalacao
    ?? taticas.find((t) => t.ativa)
  if (!origem) return null
  const titulares = Object.fromEntries(
    Object.entries(origem.titulares).map(([vaga, id]) => [vaga, id !== null && elencoIds.has(id) ? id : null]),
  )
  return Object.values(titulares).some((id) => id !== null) ? { formacao: origem.formacao, titulares } : null
}

/**
 * O jogo já guardado que `novo` repetiria: o do mesmo dia (o clube joga uma vez por dia) ou, se um dos dois
 * não tem data, o de mesmo adversário, mando e tipo na temporada. Entre dois jogos digitados e já com placar,
 * só o dia decide. `partidas` sem as arquivadas.
 */
export function jogoRepetido(
  novo: Pick<Partida, 'id' | 'data' | 'adversario' | 'mando' | 'tipo' | 'temporadaId'>,
  partidas: Partida[],
): Partida | null {
  const outras = partidas.filter((p) => p.id !== novo.id)
  const mesmoDia = novo.data === null ? undefined : outras.find((p) => p.data === novo.data)
  if (mesmoDia) return mesmoDia
  if (novo.adversario.trim() === '') return null
  return outras.find((p) =>
    p.temporadaId === novo.temporadaId && p.mando === novo.mando && p.tipo === novo.tipo &&
    (novo.data === null || p.data === null) &&
    (p.chaveSave !== null || !jaJogada(p)) && nomeComparavel(p.adversario) === nomeComparavel(novo.adversario),
  ) ?? null
}
