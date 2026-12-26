// Quem pode jogar hoje: as lesões que o save traz e o que muda na escalação, nas observações e nas contratações.
import type { AreaDoSave, Lesao } from '../contrato/arquivoSave'
import type { DadosJogador, Importacao, PesosPorFuncao, Tatica, Titulares } from '../dados/modelos'
import { diasEntre, fimDaJanela } from './calendario'
import { atuaNaPosicao, observar, type Observacao, type Vaga } from './diretor'
import { encaixe } from './encaixe'
import { preencherVagas } from './escalacao'
import { funcaoDe } from './perfis'

/** Por `jogadorId`. */
export type Lesionados = ReadonlyMap<number, Lesao>

const DIAS_DE_AUSENCIA_LONGA = 60

/** O save mais novo que trouxe a área. */
export function ultimaCom(importacoes: Importacao[], area: AreaDoSave): Importacao | null {
  return importacoes.filter((i) => i[area] != null)
    .sort((a, b) => a.dataCarreira.localeCompare(b.dataCarreira) || a.criadoEm.localeCompare(b.criadoEm))
    .at(-1) ?? null
}

/** O que ele trouxe. Null: nenhum trouxe. */
export const ultimoConhecido = <A extends AreaDoSave>(importacoes: Importacao[], area: A): NonNullable<Importacao[A]> | null =>
  ultimaCom(importacoes, area)?.[area] ?? null

/** Quem ainda não voltou. No dia do retorno, já está à disposição. */
export const lesionadosEm = (importacoes: Importacao[], hoje: string): Lesionados =>
  new Map((ultimoConhecido(importacoes, 'lesoes') ?? []).filter((l) => l.retorno > hoje).map((l) => [l.id, l]))

/** Dá para contratar alguém e ele ainda jogar bastante: a volta é depois da janela aberta ou em mais de dois meses. */
export function ausenciaLonga({ retorno }: Lesao, hoje: string): boolean {
  const fim = fimDaJanela(hoje)
  return (fim !== null && retorno > fim) || diasEntre(hoje, retorno) > DIAS_DE_AUSENCIA_LONGA
}

export const disponiveis = (elenco: DadosJogador[], lesionados: Lesionados) => elenco.filter((j) => !lesionados.has(j.id))

/** O time de hoje: no lugar do lesionado e de quem saiu, o melhor disponível. O resto fica como foi escolhido. */
export function titularesDisponiveis(
  vagas: Vaga[], titulares: Titulares, elenco: DadosJogador[], lesionados: Lesionados, pesos: PesosPorFuncao,
): Titulares {
  const podem = disponiveis(elenco, lesionados)
  const ids = new Set(podem.map((j) => j.id))
  const fora = vagas.filter(({ chave }) => titulares[chave] != null && !ids.has(titulares[chave]))
  const ocupados = new Set(vagas.filter((v) => !fora.includes(v)).map(({ chave }) => titulares[chave]))
  return { ...titulares, ...preencherVagas(fora, {}, podem.filter((j) => !ocupados.has(j.id)), pesos) }
}

/** As observações do diretor com quem está disponível. Contrato vale para todos, também para o lesionado. */
export function observarDisponiveis(
  elenco: DadosJogador[], tatica: Tatica, hoje: string, vagas: Vaga[], pesos: PesosPorFuncao, lesionados: Lesionados,
): Observacao[] {
  const titulares = titularesDisponiveis(vagas, tatica.titulares, elenco, lesionados, pesos)
  return [
    ...observar(disponiveis(elenco, lesionados), { ...tatica, titulares }, hoje, vagas, pesos).filter((o) => o.tipo !== 'contrato'),
    ...observar(elenco, tatica, hoje, vagas, pesos).filter((o) => o.tipo === 'contrato'),
  ]
}

export interface Ausencia {
  jogador: DadosJogador
  lesao: Lesao
  vaga: Vaga
}

/**
 * Os titulares que ficam fora por muito tempo. Conta também quem já deu o lugar a outro na escalação, mas voltaria a
 * ser titular por ter encaixe maior que o de quem joga ali.
 */
export function ausenciasLongas(
  elenco: DadosJogador[], titulares: Titulares, vagas: Vaga[], lesionados: Lesionados, hoje: string, pesos: PesosPorFuncao,
): Ausencia[] {
  const porId = new Map(elenco.map((j) => [j.id, j]))
  const notaNa = (j: DadosJogador, { posicao }: Vaga) => encaixe(j, funcaoDe(posicao), pesos).nota ?? -1
  return elenco.flatMap((jogador): Ausencia[] => {
    const lesao = lesionados.get(jogador.id)
    if (!lesao || !ausenciaLonga(lesao, hoje)) return []
    const propria = vagas.find((v) => titulares[v.chave] === jogador.id)
    const ganharia = vagas
      .flatMap((vaga) => {
        const dono = porId.get(titulares[vaga.chave] ?? NaN)
        if (!dono || !atuaNaPosicao(jogador, vaga.posicao)) return []
        const vantagem = notaNa(jogador, vaga) - notaNa(dono, vaga)
        return vantagem > 0 ? [{ vaga, vantagem }] : []
      })
      .sort((a, b) => b.vantagem - a.vantagem)[0]?.vaga
    const vaga = propria ?? ganharia
    return vaga ? [{ jogador, lesao, vaga }] : []
  })
}
