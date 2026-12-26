// O que a página História mostra, lido dos registros guardados.
import { lerCronica } from '../../dados/cronica'
import type { Acontecimento, Alerta, Moeda, Partida, Temporada, Texto } from '../../dados/modelos'
import { emTransacao, repos } from '../../dados/repositorios'
import { jogosEncerrados, jogosSemPlacar, ultimaTabela, type Jogado } from '../../dominio/mar'
import { emOrdem, escreverPendentes, estaDesatualizado, gerarTexto } from '../../dominio/narrativa'
import { dataDosJogos, proximosJogos, type Marcado } from '../../dominio/proximos'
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
  /** Os da liga que o save marca. */
  proximos: Marcado[]
  partidas: Partida[]
  temporadas: Temporada[]
  alertas: Alerta[]
  /** Nome por `jogadorChave`. */
  nomes: Map<string, string>
  moeda: Moeda
}

export async function carregarHistoria(): Promise<DadosDaHistoria> {
  const [{ vivos, textos, partidas, temporadas, alertas, nomes, moeda, contextoDe }, classificacoes, importacoes] = await Promise.all([
    lerCronica(), repos.classificacoes.listar(), repos.importacoes.listar(),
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
    proximos: atual ? proximosJogos(importacoes, partidas, atual, dataDosJogos(importacoes, partidas)).filter((j) => j.tipo === 'liga') : [],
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
    const { vivos, textos, contextoDe } = await lerCronica()
    await repos.textos.salvar(escreverPendentes(vivos, textos, contextoDe))
  })
}

/** Troca o texto de um acontecimento por outro, escrito com o registro como está agora. */
export function reescrever(acontecimentoId: string): Promise<void> {
  return emTransacao(async () => {
    const { vivos, textos, contextoDe } = await lerCronica()
    const a = vivos.find((v) => v.id === acontecimentoId)
    if (!a) return
    const ultimos = [...textos].sort((x, y) => x.criadoEm.localeCompare(y.criadoEm)).map((t) => t.modeloId)
    const novo = gerarTexto(a, ultimos, contextoDe(a))
    if (novo) await repos.textos.salvar(novo)
  })
}
