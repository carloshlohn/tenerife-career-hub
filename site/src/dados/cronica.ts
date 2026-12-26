// Os acontecimentos guardados com o que a crônica precisa saber para contar cada um.
import type { Contexto } from '../dominio/narrativa'
import type { Acontecimento, Jogador, Partida } from './modelos'
import { obterMoeda } from './preferencias'
import { repos } from './repositorios'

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

export async function lerCronica() {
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
