// Encaixe de um jogador numa função, a explicação contra o titular e a leitura de idade e potencial.
import type { Atributo } from '../contrato/arquivoSave'
import type { DadosJogador, Funcao, PesosPorFuncao } from '../dados/modelos'
import { NOMES_ATRIBUTOS } from './nomesAtributos'
import { PERFIS } from './perfis'

/** Até esta idade o potencial ainda conta como margem de crescimento. */
const IDADE_MAXIMA_MARGEM = 24

/** Só os atributos com peso na função. */
function pesosDe(f: Funcao, pesos: PesosPorFuncao): [Atributo, number][] {
  return (Object.entries(pesos[f]) as [Atributo, number][]).filter(([, peso]) => peso > 0)
}

/**
 * Média ponderada dos atributos, de 0 a 100. `confianca` é a parte do peso (%) que tem dado.
 * Sem dado nenhum, a nota é null: o overall não a substitui.
 */
export function encaixe(j: DadosJogador, f: Funcao, pesos = PERFIS): { nota: number | null; confianca: number } {
  let total = 0
  let comDado = 0
  let soma = 0
  for (const [atributo, peso] of pesosDe(f, pesos)) {
    total += peso
    const valor = j.atributos[atributo]
    if (valor === null) continue
    comDado += peso
    soma += valor * peso
  }
  if (comDado === 0) return { nota: null, confianca: 0 }
  return { nota: soma / comDado, confianca: (comDado * 100) / total }
}

export interface Diferenca {
  atributo: Atributo
  nome: string
  alvo: number
  titular: number
  /** `alvo - titular`. */
  diferenca: number
}

function descrever({ atributo, nome, diferenca }: Diferenca): string {
  const { ganho, perda } = NOMES_ATRIBUTOS[atributo]
  return diferenca > 0 ? `Ganha em ${nome} (+${diferenca}): ${ganho}.` : `Perde em ${nome} (−${-diferenca}): ${perda}.`
}

/** As duas maiores vantagens do alvo e a maior perda, pesadas pela função. */
export function explicar(
  alvo: DadosJogador,
  titular: DadosJogador,
  f: Funcao,
  pesos = PERFIS,
): { vantagens: Diferenca[]; perda: Diferenca | null; frase: string } {
  const comparados: (Diferenca & { impacto: number })[] = []
  for (const [atributo, peso] of pesosDe(f, pesos)) {
    const a = alvo.atributos[atributo]
    const t = titular.atributos[atributo]
    if (a === null || t === null) continue
    const { nome } = NOMES_ATRIBUTOS[atributo]
    comparados.push({ atributo, nome, alvo: a, titular: t, diferenca: a - t, impacto: (a - t) * peso })
  }

  // Maior impacto primeiro, nos dois sentidos; no empate, ordem alfabética.
  comparados.sort((x, y) => Math.abs(y.impacto) - Math.abs(x.impacto) || x.nome.localeCompare(y.nome, 'pt-BR'))
  const diferencas = comparados.map(({ impacto: _, ...diferenca }) => diferenca)
  const vantagens = diferencas.filter((d) => d.diferenca > 0).slice(0, 2)
  const perda = diferencas.find((d) => d.diferenca < 0) ?? null

  const destaques = perda ? [...vantagens, perda] : vantagens
  const frase =
    comparados.length === 0
      ? 'Sem atributos para comparar com o titular.'
      : destaques.length === 0
        ? 'Sem diferença para o titular nesta função.'
        : destaques.map(descrever).join(' ')

  return { vantagens, perda, frase }
}

/** Idade na data da carreira (AAAA-MM-DD). Sem nascimento, vale a digitada no cadastro. */
export function idade(j: DadosJogador, hoje: string): number | null {
  if (j.nascimento === null) return j.idadeInformada ?? null
  const anos = Number(hoje.slice(0, 4)) - Number(j.nascimento.slice(0, 4))
  return hoje.slice(5) < j.nascimento.slice(5) ? anos - 1 : anos
}

/** O potencial só é margem de crescimento até os 24; depois disso é um pico. */
export function rotuloPotencial(j: DadosJogador, hoje: string): 'margem' | 'pico' | null {
  const anos = idade(j, hoje)
  if (j.potencial === null || anos === null) return null
  return anos <= IDADE_MAXIMA_MARGEM ? 'margem' : 'pico'
}
