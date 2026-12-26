// Quem ocupa cada lugar do campo: trocar, preencher vagas e passar o time de uma formação para outra.
import type { DadosJogador, Formacao, Tatica, Titulares } from '../dados/modelos'
import { atuaNaPosicao } from './diretor'
import { encaixe } from './encaixe'
import { FORMACOES, POSICAO, type PosicaoNoCampo } from './formacoes'
import { funcaoDe, PERFIS } from './perfis'

/** Põe o jogador no lugar. Se ele já estava em campo, os dois trocam. */
export function escalar(titulares: Titulares, chave: string, jogadorId: number): Titulares {
  const novo = { ...titulares }
  const anterior = Object.keys(novo).find((c) => novo[c] === jogadorId)
  if (anterior !== undefined) novo[anterior] = titulares[chave] ?? null
  novo[chave] = jogadorId
  return novo
}

const ehGoleiro = (j: DadosJogador) => j.posicoes.includes('GK')

/**
 * Preenche só as vagas, com quem tem o maior encaixe entre os que atuam na posição. Começa pela vaga com
 * menos candidatos. Com `improvisar`, quem sobra ocupa o que sobrou, menos no gol.
 */
export function preencherVagas(
  vagas: PosicaoNoCampo[],
  titulares: Titulares,
  candidatos: DadosJogador[],
  pesos = PERFIS,
  improvisar = false,
): Titulares {
  const novo: Titulares = {}
  for (const { chave } of vagas) novo[chave] = titulares[chave] ?? null
  const usados = new Set(Object.values(novo))
  const etapa = (serve: (j: DadosJogador, vaga: PosicaoNoCampo) => boolean) => {
    const abertas = vagas
      .filter((v) => novo[v.chave] === null)
      .map((vaga) => ({ vaga, quantos: candidatos.filter((j) => serve(j, vaga)).length }))
      .sort((a, b) => a.quantos - b.quantos)
    for (const { vaga } of abertas) {
      const melhor = candidatos
        .filter((j) => !usados.has(j.id) && serve(j, vaga))
        .map((j) => ({ j, nota: encaixe(j, funcaoDe(vaga.posicao), pesos).nota ?? -1 }))
        .sort((a, b) => b.nota - a.nota)[0]
      if (!melhor) continue
      novo[vaga.chave] = melhor.j.id
      usados.add(melhor.j.id)
    }
  }
  etapa((j, vaga) => atuaNaPosicao(j, vaga.posicao))
  if (improvisar) etapa((j, vaga) => (vaga.posicao === 'GK') === ehGoleiro(j))
  return novo
}

/**
 * Os titulares numa formação: os da tática guardada para ela ou, sem uma, o mesmo time da tática atual
 * redistribuído. Lugar em comum mantém o dono.
 */
export function titularesNa(
  formacao: Formacao,
  atual: Tatica,
  guardadas: Tatica[],
  elenco: DadosJogador[],
  pesos = PERFIS,
): Titulares {
  if (formacao === atual.formacao) return atual.titulares
  const guardada = guardadas.find((t) => t.formacao === formacao)
  if (guardada && Object.values(guardada.titulares).some((id) => id !== null)) return guardada.titulares
  const emCampo = new Set(FORMACOES[atual.formacao].map((v) => atual.titulares[v.chave]))
  return preencherVagas(FORMACOES[formacao], atual.titulares, elenco.filter((j) => emCampo.has(j.id)), pesos, true)
}

export interface LugarOcupado {
  vaga: PosicaoNoCampo
  /** `null` na vaga e quando o titular saiu do elenco. */
  titular: DadosJogador | null
  nota: number | null
  confianca: number
  foraDePosicao: boolean
}

export function lugares(formacao: Formacao, titulares: Titulares, elenco: DadosJogador[], pesos = PERFIS): LugarOcupado[] {
  return FORMACOES[formacao].map((vaga) => {
    const titular = elenco.find((j) => j.id === titulares[vaga.chave]) ?? null
    if (!titular) return { vaga, titular, nota: null, confianca: 0, foraDePosicao: false }
    const conta = encaixe(titular, funcaoDe(vaga.posicao), pesos)
    return { vaga, titular, ...conta, foraDePosicao: !atuaNaPosicao(titular, vaga.posicao) }
  })
}

/** Média dos titulares com encaixe conhecido, e quantos são. */
export function encaixeMedio(ocupados: LugarOcupado[]): { media: number | null; conhecidos: number } {
  const notas = ocupados.flatMap((l) => (l.nota === null ? [] : [l.nota]))
  return {
    media: notas.length > 0 ? notas.reduce((a, b) => a + b, 0) / notas.length : null,
    conhecidos: notas.length,
  }
}

/** "Zagueiro (esquerda)": distingue lugares com a mesma posição. */
export function nomeDaVaga({ chave, posicao }: PosicaoNoCampo): string {
  const lado = chave.endsWith('-e') ? ' (esquerda)' : chave.endsWith('-d') ? ' (direita)' : ''
  return `${POSICAO[posicao].nome}${lado}`
}
