// O que as telas do Mercado leem e gravam, sempre por `repos`.
import { useMemo } from 'react'
import type { JogadorSave } from '../../contrato/arquivoSave'
import {
  chaveJogador, novoRegistro, type DadosJogador, type Jogador, type Moeda, type Observado, type PesosPorFuncao, type Tatica,
} from '../../dados/modelos'
import { obterMoeda, obterPesos } from '../../dados/preferencias'
import { emTransacao, repos } from '../../dados/repositorios'
import { lerFontesDaVerba } from '../../dados/transferencias'
import { useRepo } from '../../dados/useRepo'
import { estaLivre, nomeDe, procurarPorNome, type Contexto } from '../../dominio/busca'
import { preencherVagas } from '../../dominio/escalacao'
import { explicarVerba, verbaDaTemporada, type VerbaDaTemporada } from '../../dominio/financas'
import { FORMACOES, POSICAO, type PosicaoNoCampo } from '../../dominio/formacoes'
import { temporadaMostrada } from '../../dominio/temporada'
import { FONTES, type ResultadoDeBusca } from '../../estrutura/fontesDeBusca'

const INICIO_DA_CARREIRA = '2026-07-01'

export const chaveDe = (j: DadosJogador) => chaveJogador(j.id, j.nascimento)

// A base tem uns 22 mil jogadores e só muda ao importar: descompactar uma vez basta.
let baseLida: { importacao: string; jogadores: JogadorSave[] } | null = null

async function lerBase(importacao: string | undefined): Promise<JogadorSave[]> {
  if (importacao && baseLida?.importacao === importacao) return baseLida.jogadores
  const jogadores = (await repos.base.obter('base'))?.jogadores ?? []
  baseLida = importacao && jogadores.length > 0 ? { importacao, jogadores } : null
  return jogadores
}

interface Guardado {
  base: JogadorSave[]
  jogadores: Jogador[]
  observados: Observado[]
  tatica: Tatica | null
  pesos: PesosPorFuncao
  moeda: Moeda
  hoje: string
  /** Null: o save não a trouxe. Ausente: o save foi importado antes de o site guardá-la. */
  verbaSalarial: number | null | undefined
  verba: VerbaDaTemporada | null
}

const porCriacao = (a: { criadoEm: string }, b: { criadoEm: string }) => a.criadoEm.localeCompare(b.criadoEm)

async function carregar(): Promise<Guardado> {
  const [jogadores, observados, taticas, importacoes, temporadas, pesos, moeda, fontes] = await Promise.all([
    repos.jogadores.listar(), repos.observados.listar(), repos.taticas.listar(), repos.importacoes.listar(),
    repos.temporadas.listar(), obterPesos(), obterMoeda(), lerFontesDaVerba(),
  ])
  const ultima = importacoes.sort(porCriacao).at(-1)
  const temporada = temporadaMostrada(temporadas)
  return {
    base: await lerBase(ultima?.id),
    jogadores, observados, pesos, moeda,
    tatica: taticas.find((t) => t.ativa) ?? null,
    hoje: ultima?.dataCarreira ?? INICIO_DA_CARREIRA,
    verba: temporada && verbaDaTemporada(temporada, fontes),
    verbaSalarial: ultima ? ultima.verbaSalarial : null,
  }
}

export interface DadosDoMercado {
  /** Com os nomes corrigidos. */
  base: DadosJogador[]
  porId: Map<number, DadosJogador>
  elenco: DadosJogador[]
  /** Pela chave do jogador. */
  observados: Map<string, Observado>
  /** Os dados de cada observado, da base ou, se saiu do jogo, os últimos guardados. */
  jogadorObservado: (o: Observado) => DadosJogador | null
  vagas: PosicaoNoCampo[]
  titulares: Tatica['titulares']
  /** Falso quando o time foi montado aqui, por falta de tática guardada. */
  timeEscolhido: boolean
  ctx: Contexto
  moeda: Moeda
  /** O que resta dela, com o que foi registrado depois do save. */
  verba: number | null
  /** Por que `verba` é uma estimativa; null quando é o número do save. */
  verbaEstimada: string | null
  /** Por semana, como veio na última importação. */
  verbaSalarial: number | null
  /** O save foi importado antes de o site guardar a verba de salários. */
  faltaReimportar: boolean
}

export function useMercado(): { dados: DadosDoMercado | undefined; erro: Error | undefined } {
  const { dados: guardado, erro } = useRepo(carregar)
  // Só uma correção de nome nova refaz a lista: gravar um observado não pode recalcular a busca inteira.
  const correcoes = JSON.stringify(
    guardado?.jogadores.flatMap((j) => (j.nomeCorrigido === null ? [] : [[j.id, j.nomeCorrigido]])) ?? [],
  )
  const original = guardado?.base
  const { base, porId } = useMemo(() => {
    const nomes = new Map(JSON.parse(correcoes) as [string, string][])
    const lista: DadosJogador[] =
      nomes.size === 0 || !original
        ? (original ?? [])
        : original.map((j) => {
            const nome = nomes.get(chaveDe(j))
            return nome === undefined ? j : { ...j, nome }
          })
    return { base: lista, porId: new Map(lista.map((j) => [j.id, j])) }
  }, [original, correcoes])

  // O mesmo para o que define a conta: compara pelo conteúdo, não pela leitura.
  const assinatura = JSON.stringify(
    guardado && [
      guardado.jogadores.filter((j) => j.noElenco), guardado.tatica, guardado.hoje, guardado.pesos,
    ],
  )
  const time = useMemo(() => {
    if (!assinatura) return null
    const [doElenco, tatica, hoje, pesos] = JSON.parse(assinatura) as [Jogador[], Tatica | null, string, PesosPorFuncao]
    const elenco = doElenco.map((j) => (j.nomeCorrigido === null ? j.jogador : { ...j.jogador, nome: j.nomeCorrigido }))
    const vagas = FORMACOES[tatica?.formacao ?? '4-4-2']
    const timeEscolhido = tatica !== null && Object.values(tatica.titulares).some((id) => id !== null)
    return {
      elenco, vagas, timeEscolhido,
      titulares: timeEscolhido ? tatica.titulares : preencherVagas(vagas, {}, elenco, pesos),
      ctx: { hoje, pesos, elencoIds: new Set(elenco.map((j) => j.id)) },
    }
  }, [assinatura])

  const dados = useMemo(() => {
    if (!guardado || !time) return undefined
    const { jogadores, moeda, verba, verbaSalarial } = guardado
    return {
      ...time, base, porId, moeda,
      verba: verba?.restante ?? null, verbaEstimada: verba && explicarVerba(verba),
      verbaSalarial: verbaSalarial ?? null, faltaReimportar: verbaSalarial === undefined,
      observados: new Map(guardado.observados.map((o) => [o.jogadorChave, o])),
      jogadorObservado: (o: Observado) => {
        const naBase = porId.get(o.jogadorId)
        if (naBase && chaveDe(naBase) === o.jogadorChave) return naBase
        const antigo = jogadores.find((j) => j.id === o.jogadorChave)
        return antigo ? { ...antigo.jogador, nome: antigo.nomeCorrigido ?? antigo.jogador.nome } : null
      },
    }
  }, [guardado, time, base, porId])
  return { dados, erro }
}

export type CamposDoObservado = Pick<Observado, 'prioridade' | 'preco' | 'precoMaximo' | 'anotacao'>
export const OBSERVADO_NOVO: CamposDoObservado = { prioridade: 'media', preco: null, precoMaximo: null, anotacao: null }

/** Guarda o jogador, sem perder a correção de nome que já houver. Só chama `repos`: vale dentro de `emTransacao`. */
async function guardarJogador(j: DadosJogador, mudanca: Partial<Jogador> = {}): Promise<string> {
  const id = chaveDe(j)
  const antes = await repos.jogadores.obter(id)
  // Na base, o nome pode ser o corrigido; o registro guarda o do jogo.
  const original = baseLida?.jogadores.find((b) => b.id === j.id && chaveDe(b) === id) ?? j
  await repos.jogadores.salvar({
    ...(antes ?? {
      ...novoRegistro('jogo', 'importada'), id, jogadorId: j.id, jogador: original, noElenco: false, numero: null, nomeCorrigido: null,
    }),
    ...mudanca,
    arquivado: false,
  })
  return id
}

export function observar(j: DadosJogador, campos: CamposDoObservado): Promise<void> {
  return emTransacao(async () => {
    const jogadorChave = await guardarJogador(j)
    const id = `observado:${jogadorChave}`
    const antes = await repos.observados.obter(id)
    await repos.observados.salvar({
      ...(antes ?? novoRegistro('jogo', 'manual')), id, jogadorId: j.id, jogadorChave, ...campos, arquivado: false,
    })
  })
}

export const deixarDeObservar = (o: Observado) => repos.observados.remover(o.id)

/** Nome vazio volta ao do save. */
export function corrigirNome(j: DadosJogador, nome: string): Promise<void> {
  return emTransacao(async () => {
    await guardarJogador(j, { nomeCorrigido: nome.trim() || null })
  })
}

/** Para a busca geral (Ctrl+K): elenco, observados e base, pelo nome, sem acento. */
export async function acharJogadores(termo: string): Promise<ResultadoDeBusca[]> {
  const [base, guardados] = await Promise.all([
    repos.importacoes.listar().then((lista) => lerBase(lista.sort(porCriacao).at(-1)?.id)), repos.jogadores.listar(),
  ])
  const porChave = new Map(guardados.map((j) => [j.id, j]))
  const corrigido = (j: DadosJogador) => {
    const nome = porChave.get(chaveDe(j))?.nomeCorrigido
    return nome ? { ...j, nome } : j
  }
  const daBase = base.filter((j) => j.genero !== 'F' && !j.aposentado && !porChave.has(chaveDe(j)))
  return procurarPorNome([...guardados.map((j) => corrigido(j.jogador)), ...daBase], termo).map((j) => ({
    chave: `jogador:${chaveDe(j)}`,
    nome: nomeDe(j),
    detalhe: [j.posicoes[0] && POSICAO[j.posicoes[0]].nome, `overall ${j.overall}`, estaLivre(j) ? 'Livre' : j.clube].filter(Boolean).join(', '),
    href: porChave.get(chaveDe(j))?.noElenco ? `#/elenco/${chaveDe(j)}` : `#/mercado/jogador/${j.id}`,
  }))
}

// Uma vez só, mesmo que o módulo recarregue durante o desenvolvimento.
if (!FONTES.some((f) => f.nome === 'Jogadores')) FONTES.push({ nome: 'Jogadores', buscar: acharJogadores })
