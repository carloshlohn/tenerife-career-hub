// O que a página História mostra, lido dos registros guardados.
import type { Acontecimento, Alerta, Jogador, Moeda, Partida, Temporada, Texto } from '../../dados/modelos'
import { obterMoeda } from '../../dados/preferencias'
import { emTransacao, repos } from '../../dados/repositorios'
import { jogosEncerrados, jogosSemPlacar, ultimaTabela, type Jogado } from '../../dominio/mar'
import { emOrdem, escreverPendentes, estaDesatualizado, gerarTexto, type Contexto } from '../../dominio/narrativa'
import { temporadaMostrada } from '../../dominio/temporada'

export interface Entrada {
  acontecimento: Acontecimento
  texto: Texto
  desatualizado: boolean
}

export interface DadosDaHistoria {
  /** A mais recente primeiro. */
  cronica: Entrada[]
  /** Há acontecimento sem texto ainda. */
  faltaEscrever: boolean
  /** Os jogos da liga da temporada atual, para a linha do mar. */
  liga: Jogado[]
  /** Jogos da liga que a tabela conta e não têm placar aqui. */
  semPlacar: number
  partidas: Partida[]
  temporadas: Temporada[]
  alertas: Alerta[]
  /** Nome por `jogadorChave`. */
  nomes: Map<string, string>
  moeda: Moeda
}

const nomeGuardado = (j: Jogador) => j.nomeCorrigido ?? j.jogador.nome

/** Quem marcou num jogo: do save, pelas atuações; no registrado à mão, pela lista de gols. */
export function golsPorJogador(p: Partida): Map<string, { id: number; gols: number }> {
  const porChave = new Map<string, { id: number; gols: number }>()
  const somar = (chave: string | undefined, id: number, gols: number) => {
    if (gols <= 0) return
    const c = chave ?? `${id}:manual`
    porChave.set(c, { id, gols: (porChave.get(c)?.gols ?? 0) + gols })
  }
  if (p.atuacoes.length > 0) for (const a of p.atuacoes) somar(a.jogadorChave, a.jogadorId, a.gols)
  else for (const g of p.gols) somar(g.jogadorChave, g.jogadorId, 1)
  return porChave
}

async function ler() {
  const [acontecimentos, textos, partidas, temporadas, jogadores, alertas, treinador, moeda] = await Promise.all([
    repos.acontecimentos.listar(),
    repos.textos.listar(),
    repos.partidas.listar(),
    repos.temporadas.listar(),
    repos.jogadores.listar({ arquivados: true }),
    repos.alertas.listar(),
    repos.preferencias.obter('treinador'),
    obterMoeda(),
  ])
  const nomes = new Map(jogadores.flatMap((j) => {
    const nome = nomeGuardado(j)
    return nome ? [[j.id, nome] as const] : []
  }))
  const porId = new Map(partidas.map((p) => [p.id, p]))
  const contextoDe = (a: Acontecimento): Contexto => {
    const comum = {
      treinador: typeof treinador?.valor === 'string' ? treinador.valor : null,
      moeda,
      parcial: a.tipo === 'fimDeTemporada' &&
        temporadas.some((t) => t.id === a.temporadaId && (t.fimNaoImportado || t.resumo?.parcial)),
    }
    const partida = a.tipo === 'resultado' ? porId.get(a.refId) : undefined
    if (!partida) return comum
    // Autor sem nome conhecido não entra no texto.
    const autores = [...golsPorJogador(partida)].flatMap(([chave, { gols }]) => {
      const nome = nomes.get(chave)
      return nome ? [{ nome, gols }] : []
    })
    return { ...comum, autores: autores.sort((a, b) => b.gols - a.gols || a.nome.localeCompare(b.nome)) }
  }
  // Resultado de um jogo que já não existe não tem o que contar.
  const vivos = acontecimentos.filter((a) => a.tipo !== 'resultado' || porId.has(a.refId))
  return { vivos, textos, partidas, temporadas, alertas, nomes, moeda, contextoDe }
}

export async function carregarHistoria(): Promise<DadosDaHistoria> {
  const [{ vivos, textos, partidas, temporadas, alertas, nomes, moeda, contextoDe }, classificacoes] = await Promise.all([
    ler(), repos.classificacoes.listar(),
  ])
  const porAcontecimento = new Map(textos.map((t) => [t.acontecimentoId, t]))
  const cronica = [...vivos].sort(emOrdem).reverse().flatMap((acontecimento) => {
    const texto = porAcontecimento.get(acontecimento.id)
    if (!texto) return []
    return [{ acontecimento, texto, desatualizado: estaDesatualizado(texto, acontecimento, contextoDe(acontecimento)) }]
  })
  const atual = temporadaMostrada(temporadas)
  const liga = atual ? jogosEncerrados(partidas, atual.id).filter((p) => p.tipo === 'liga') : []
  return {
    cronica,
    faltaEscrever: escreverPendentes(vivos, textos, contextoDe).length > 0,
    liga,
    semPlacar: atual ? jogosSemPlacar(liga, ultimaTabela(classificacoes, atual.id)) : 0,
    partidas,
    temporadas,
    alertas,
    nomes,
    moeda,
  }
}

/** Cria e guarda os textos que faltam. Relê dentro da transação: chamar duas vezes não duplica. */
export function escreverCronica(): Promise<void> {
  return emTransacao(async () => {
    const { vivos, textos, contextoDe } = await ler()
    await repos.textos.salvar(escreverPendentes(vivos, textos, contextoDe))
  })
}

/** Troca o texto de um acontecimento por outro, escrito com o registro como está agora. */
export function reescrever(acontecimentoId: string): Promise<void> {
  return emTransacao(async () => {
    const { vivos, textos, contextoDe } = await ler()
    const a = vivos.find((v) => v.id === acontecimentoId)
    if (!a) return
    const ultimos = [...textos].sort((x, y) => x.criadoEm.localeCompare(y.criadoEm)).map((t) => t.modeloId)
    const novo = gerarTexto(a, ultimos, contextoDe(a))
    if (novo) await repos.textos.salvar(novo)
  })
}
