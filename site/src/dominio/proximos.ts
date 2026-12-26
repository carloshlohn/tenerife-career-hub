// Os jogos que vêm: o calendário do save, menos o que já foi jogado, mais o que foi marcado à mão.
import type { ProximoJogo } from '../contrato/arquivoSave'
import type { Importacao, Partida, Temporada } from '../dados/modelos'
import { nomeComparavel, SEM_NOME } from './adversario'
import { DIAS_DE_REMARCACAO, diasEntre, inicioDaTemporada } from './calendario'
import { ultimaCom } from './disponiveis'
import { jaJogada } from './mar'

const NOME_DO_TIPO = { liga: 'Liga', copa: 'Copa', amistoso: 'Amistoso' }

/** Sem o nome no save, o código distingue uma copa da outra. */
export const nomeDaCompeticao = (p: Pick<ProximoJogo, 'competicao' | 'competicaoNome' | 'tipo'>) =>
  p.competicaoNome ?? (p.tipo === 'copa' ? `Copa ${p.competicao}` : NOME_DO_TIPO[p.tipo])

export interface Marcado extends Pick<Partida, 'data' | 'adversario' | 'mando' | 'competicao' | 'tipo' | 'rodada'> {
  chave: string
  /** O registro feito à mão para este jogo, se houver. */
  partidaId: string | null
}

/** Quantos dias separam o registro e o jogo do save, se os dois podem ser o mesmo; null se não. Sem data, o último a valer. */
function distancia(p: Partida, j: ProximoJogo): number | null {
  // O clube joga uma vez por dia.
  if (p.data === j.data) return 0
  if (p.mando !== j.mando || p.tipo !== j.tipo) return null
  const [, competicao, clube] = p.chaveSave?.split(':') ?? []
  const mesmoClube = clube === undefined
    ? j.adversario !== null && nomeComparavel(p.adversario) === nomeComparavel(j.adversario)
    : competicao === j.competicao && clube === String(j.adversarioId)
  if (!mesmoClube) return null
  if (p.data === null) return Infinity
  const dias = diasEntre(p.data, j.data)
  // Na liga, cada mando com o mesmo adversário só acontece uma vez.
  return p.tipo === 'liga' || dias <= DIAS_DE_REMARCACAO ? dias : null
}

/** Liga cada registro ao jogo do save mais próximo dele, um para um. */
function parear(partidas: Partida[], jogos: ProximoJogo[]): Map<ProximoJogo, Partida> {
  const possiveis = partidas.flatMap((p) => jogos.flatMap((j) => {
    const dias = distancia(p, j)
    return dias === null ? [] : [{ p, j, dias }]
  })).sort((a, b) => (a.dias === b.dias ? 0 : a.dias - b.dias))
  const pares = new Map<ProximoJogo, Partida>()
  const usadas = new Set<Partida>()
  for (const { p, j } of possiveis) {
    if (pares.has(j) || usadas.has(p)) continue
    pares.set(j, p)
    usadas.add(p)
  }
  return pares
}

/** A data mais nova que o site conhece: a do último save ou a do último jogo registrado depois dele. */
export const dataDosJogos = (importacoes: Importacao[], partidas: Partida[]) =>
  [...importacoes.map((i) => i.dataCarreira), ...partidas.filter(jaJogada).flatMap((p) => p.data ?? [])].sort().at(-1) ?? ''

/** Do mais próximo ao mais distante; os marcados à mão sem data, no fim. */
export function proximosJogos(
  importacoes: Importacao[], partidas: Partida[], temporada: Pick<Temporada, 'id' | 'inicio'>, hoje: string,
): Marcado[] {
  const daqui = partidas.filter((p) => p.temporadaId === temporada.id)
  const save = ultimaCom(importacoes, 'proximosJogos')
  const doCalendario = (save?.proximosJogos ?? []).filter((j) => inicioDaTemporada(j.data) === inicioDaTemporada(temporada.inicio))
  // O que o save já contava como jogado não é nenhum dos que ele marca; no dia dele, só o jogo daquele dia.
  const depoisDoSave = (p: Partida) => save !== null &&
    (p.data === null ? p.criadoEm > save.criadoEm : p.data > save.dataCarreira || doCalendario.some((j) => j.data === p.data))
  const jogados = parear(daqui.filter((p) => jaJogada(p) && depoisDoSave(p)), doCalendario)
  const porJogar = doCalendario.filter((j) => !jogados.has(j) && j.data >= hoje)
  const marcados = parear(daqui.filter((p) => !jaJogada(p)), porJogar)
  const usados = new Set([...marcados.values()].map((p) => p.id))
  const doSave = porJogar.map((j): Marcado => {
    const digitado = marcados.get(j)
    return {
      chave: `${j.data}:${j.competicao}:${j.adversarioId}`, data: j.data, adversario: j.adversario ?? digitado?.adversario ?? SEM_NOME,
      mando: j.mando, competicao: nomeDaCompeticao(j), tipo: j.tipo, rodada: j.rodada, partidaId: digitado?.id ?? null,
    }
  })
  const digitados = daqui.filter((p) => !jaJogada(p) && !usados.has(p.id)).map((p): Marcado => ({
    chave: p.id, data: p.data, adversario: p.adversario, mando: p.mando, competicao: p.competicao, tipo: p.tipo, rodada: p.rodada, partidaId: p.id,
  }))
  return [...doSave, ...digitados].sort((a, b) => (a.data ?? '9999').localeCompare(b.data ?? '9999'))
}
