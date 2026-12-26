// Leitura e gravação das preferências com formato próprio. Valor ausente ou estranho vira o padrão.
import { ATRIBUTOS } from '../contrato/arquivoSave'
import { PERFIS } from '../dominio/perfis'
import {
  LIMITES_PADRAO, MOEDA_PADRAO, MOEDAS, novoRegistro, type Funcao, type LimitesFilosofia, type Moeda, type PesosPorFuncao,
} from './modelos'
import { repos } from './repositorios'

export async function obterMoeda(): Promise<Moeda> {
  const valor = (await repos.preferencias.obter('moeda'))?.valor
  return MOEDAS.find((m) => m === valor) ?? MOEDA_PADRAO
}

/** Os pesos do usuário; função sem peso válido usa os iniciais. */
export async function obterPesos(): Promise<PesosPorFuncao> {
  const guardado = (await repos.preferencias.obter('pesos'))?.valor as Partial<Record<Funcao, unknown>> | null | undefined
  const pesos = { ...PERFIS }
  for (const funcao of Object.keys(PERFIS) as Funcao[]) {
    const daFuncao = guardado?.[funcao] as Record<string, unknown> | undefined
    if (!daFuncao || typeof daFuncao !== 'object') continue
    const validos = ATRIBUTOS.flatMap((a) => {
      const peso = daFuncao[a]
      return typeof peso === 'number' && Number.isFinite(peso) && peso > 0 ? [[a, peso] as const] : []
    })
    if (validos.length > 0) pesos[funcao] = Object.fromEntries(validos)
  }
  return pesos
}

export function salvarPesos(pesos: PesosPorFuncao): Promise<void> {
  return repos.preferencias.salvar({ ...novoRegistro('jogo', 'manual'), id: 'pesos', valor: pesos })
}

/** Os limites da filosofia; o que faltar ou estiver estranho vale o padrão. */
export async function obterFilosofia(): Promise<LimitesFilosofia> {
  const valor = (await repos.preferencias.obter('filosofia'))?.valor as Partial<Record<keyof LimitesFilosofia, unknown>> | undefined
  const numero = (v: unknown, padrao: number) => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : padrao)
  const { protegidos, exigirSaldoNaoNegativo } = valor ?? {}
  return {
    maximoEmprestados: numero(valor?.maximoEmprestados, LIMITES_PADRAO.maximoEmprestados),
    maximoReforcos30: numero(valor?.maximoReforcos30, LIMITES_PADRAO.maximoReforcos30),
    exigirSaldoNaoNegativo:
      typeof exigirSaldoNaoNegativo === 'boolean' ? exigirSaldoNaoNegativo : LIMITES_PADRAO.exigirSaldoNaoNegativo,
    protegidos:
      Array.isArray(protegidos) && protegidos.every(Number.isInteger) ? (protegidos as number[]) : LIMITES_PADRAO.protegidos,
  }
}

export function salvarFilosofia(valor: LimitesFilosofia): Promise<void> {
  return repos.preferencias.salvar({ ...novoRegistro('jogo', 'manual'), id: 'filosofia', valor })
}
