// Gravação de partidas junto com o que depende do resultado.
import { nomeComparavel } from '../dominio/adversario'
import { novoRegistro, type Acontecimento, type Partida } from './modelos'
import { emTransacao, repos } from './repositorios'

const resultadoDe = (p: Partida) => ({
  adversario: p.adversario,
  mando: p.mando,
  competicao: p.competicao,
  tipo: p.tipo,
  golsPro: p.golsPro,
  golsContra: p.golsContra,
})

/**
 * Grava as partidas e o acontecimento de resultado de cada uma que tem placar e data. Se o resultado de uma
 * já contada mudou, o texto dela fica marcado como desatualizado.
 */
export function salvarPartidas(partidas: Partida[]): Promise<void> {
  if (partidas.length === 0) return Promise.resolve()
  return emTransacao(async () => {
    await repos.partidas.salvar(partidas)
    const resultados = new Map<string, Acontecimento>()
    for (const a of await repos.acontecimentos.listar()) if (a.tipo === 'resultado') resultados.set(a.refId, a)

    const gravar: Acontecimento[] = []
    const mudaram = new Set<string>()
    for (const p of partidas) {
      if (p.rascunho || p.data === null || p.golsPro === null || p.golsContra === null) continue
      const antes = resultados.get(p.id)
      const dados = resultadoDe(p)
      if (antes && antes.data === p.data && Object.entries(dados).every(([campo, valor]) => antes.dados[campo] === valor)) {
        continue
      }
      if (antes) mudaram.add(antes.id)
      gravar.push({
        ...(antes ?? { ...novoRegistro('jogo', p.entrada), tipo: 'resultado' as const, refId: p.id }),
        data: p.data,
        temporadaId: p.temporadaId,
        dados: { ...antes?.dados, ...dados },
      })
    }
    await repos.acontecimentos.salvar(gravar)
    if (mudaram.size === 0) return
    const textos = await repos.textos.listar()
    await repos.textos.salvar(
      textos.filter((t) => mudaram.has(t.acontecimentoId)).map((t) => ({ ...t, desatualizado: true })),
    )
  })
}

/**
 * A partida vinda do save naquele dia contra aquele adversário, se já houver. Consulte antes de criar uma
 * digitada com data: a importação não une um jogo digitado depois a um que ela já trouxe.
 */
export async function partidaImportada(jogo: { data: string; adversario: string }): Promise<Partida | undefined> {
  const nome = nomeComparavel(jogo.adversario)
  return (await repos.partidas.listar()).find(
    (p) => p.chaveSave !== null && p.data === jogo.data && nomeComparavel(p.adversario) === nome,
  )
}
