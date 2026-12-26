// Os jogos que vêm: o calendário do save, menos o que já foi jogado, mais o que foi marcado à mão.
import type { ProximoJogo } from '../contrato/arquivoSave'
import type { Importacao, Partida, Temporada } from '../dados/modelos'
import { nomeComparavel, SEM_NOME } from './adversario'
import { DIAS_DE_REMARCACAO, diasEntre, inicioDaTemporada } from './calendario'
import { ultimoConhecido } from './disponiveis'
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

function ehOMesmo(p: Partida, j: ProximoJogo): boolean {
  // O clube joga uma vez por dia.
  if (p.data === j.data) return true
  if (p.mando !== j.mando || p.tipo !== j.tipo) return false
  const [, competicao, clube] = p.chaveSave?.split(':') ?? []
  const mesmoClube = clube === undefined
    ? j.adversario !== null && nomeComparavel(p.adversario) === nomeComparavel(j.adversario)
    : competicao === j.competicao && clube === String(j.adversarioId)
  // Na liga, cada mando com o mesmo adversário só acontece uma vez.
  return mesmoClube && (p.data === null || p.tipo === 'liga' || diasEntre(p.data, j.data) <= DIAS_DE_REMARCACAO)
}

/** A data mais nova que o site conhece: a do último save ou a do último jogo registrado depois dele. */
export const dataDosJogos = (importacoes: Importacao[], partidas: Partida[]) =>
  [...importacoes.map((i) => i.dataCarreira), ...partidas.filter(jaJogada).flatMap((p) => p.data ?? [])].sort().at(-1) ?? ''

/** Do mais próximo ao mais distante; os marcados à mão sem data, no fim. */
export function proximosJogos(
  importacoes: Importacao[], partidas: Partida[], temporada: Pick<Temporada, 'id' | 'inicio'>, hoje: string,
): Marcado[] {
  const daqui = partidas.filter((p) => p.temporadaId === temporada.id)
  const jogadas = daqui.filter(jaJogada)
  const usados = new Set<string>()
  const doSave = (ultimoConhecido(importacoes, 'proximosJogos') ?? [])
    .filter((j) => j.data >= hoje && inicioDaTemporada(j.data) === inicioDaTemporada(temporada.inicio))
    .filter((j) => !jogadas.some((p) => ehOMesmo(p, j)))
    .map((j): Marcado => {
      const digitado = daqui.find((p) => !jaJogada(p) && !usados.has(p.id) && ehOMesmo(p, j))
      if (digitado) usados.add(digitado.id)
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
