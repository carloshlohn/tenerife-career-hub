// Junta as partidas do save às guardadas. O save só guarda parte da temporada: o que já se sabia nunca some.
import type { PartidaSave } from '../contrato/arquivoSave'
import { novoRegistro, type Atuacao, type Partida } from '../dados/modelos'
import { nomeComparavel } from '../dominio/adversario'
import { DIAS_DE_REMARCACAO, diasEntre } from '../dominio/calendario'
import { jaJogada } from '../dominio/mar'
import { nomeDaCompeticao } from '../dominio/proximos'

export interface Uniao {
  /** Ainda não existiam no site. */
  novas: Partida[]
  /** Registradas à mão, agora ligadas ao save. `antes` é como estavam. */
  unidas: { antes: Partida; depois: Partida }[]
  /** Já vindas do save, com informação a mais nesta leitura. */
  completadas: Partida[]
  /** Jogadas de novo depois de voltar o save: a de antes é arquivada, e a nova entra no lugar. */
  refeitas: { antes: Partida; depois: Partida }[]
}

function unirAtuacoes(guardadas: Atuacao[], lidas: Atuacao[]): Atuacao[] {
  // Pelo ID, não pela chave: num jogo, o ID é de uma pessoa só, mesmo que depois passe a outra.
  const porId = new Map(lidas.map((a) => [a.jogadorId, a]))
  const unidas = guardadas.map((antes) => {
    const lida = porId.get(antes.jogadorId)
    porId.delete(antes.jogadorId)
    if (!lida) return antes
    const mantemNota = antes.nota !== null && (lida.nota === null || (antes.notaExata && !lida.notaExata))
    return {
      ...antes,
      gols: lida.gols,
      assistencias: lida.assistencias,
      semSofrerGol: lida.semSofrerGol,
      minutos: lida.minutos ?? antes.minutos,
      posicao: lida.posicao ?? antes.posicao,
      nota: mantemNota ? antes.nota : lida.nota,
      notaExata: mantemNota ? antes.notaExata : lida.notaExata,
    }
  })
  return [...unidas, ...porId.values()]
}

/** Um jogo encerrado não muda: placar, mando ou números individuais diferentes só vêm de jogá-lo de novo. */
function foiRefeita(antes: Partida, p: PartidaSave, lidas: Atuacao[]): boolean {
  if (antes.golsPro !== p.golsPro || antes.golsContra !== p.golsContra || antes.mando !== p.mando) return true
  if (antes.atuacoes.length === 0 || lidas.length === 0) return false
  const porId = new Map(lidas.map((a) => [a.jogadorId, a]))
  const comuns = antes.atuacoes.flatMap((a) => {
    const lida = porId.get(a.jogadorId)
    return lida ? [[a, lida] as const] : []
  })
  if (comuns.length === 0) return true
  return comuns.some(
    ([a, b]) =>
      a.gols !== b.gols ||
      a.assistencias !== b.assistencias ||
      (a.minutos !== null && b.minutos !== null && a.minutos !== b.minutos) ||
      (a.notaExata && b.notaExata && a.nota !== null && b.nota !== null && Math.abs(a.nota - b.nota) > 0.051),
  )
}

/**
 * `guardadas` sem as arquivadas. `chaveDe` diz quem é o dono do ID. Partida nova recebe a versão de sliders em uso.
 * `aindaMarcados`: as datas dos próximos jogos deste save.
 */
export function unirPartidas(
  guardadas: Partida[],
  doSave: PartidaSave[],
  temporadaDe: (data: string) => string,
  chaveDe: (jogadorId: number) => string,
  sliderVersaoId: string | null,
  aindaMarcados: ReadonlySet<string> = new Set(),
): Uniao {
  const uniao: Uniao = { novas: [], unidas: [], completadas: [], refeitas: [] }
  const porChave = new Map(guardadas.flatMap((p) => (p.chaveSave === null ? [] : [[p.chaveSave, p]])))
  const semPar = new Set(guardadas.filter((p) => p.chaveSave === null))

  // Os pares são decididos antes de unir, do mais certo ao menos: um jogo não gasta o registro que é de outro.
  const novasDoSave = doSave.filter((p) => !porChave.has(p.chave)).sort((a, b) => a.data.localeCompare(b.data))
  const pares = new Map<PartidaSave, Partida>()
  const parear = (p: PartidaSave, c: Partida | undefined) => {
    if (!c) return
    pares.set(p, c)
    semPar.delete(c)
  }
  const nomeDe = (p: PartidaSave) => (p.adversario === null ? null : nomeComparavel(p.adversario))
  const mesmoJogo = (c: Partida, p: PartidaSave) =>
    c.mando === p.mando && c.tipo === p.tipo && c.temporadaId === temporadaDe(p.data) && nomeComparavel(c.adversario) === nomeDe(p)
  // O clube joga uma vez por dia: sem o nome no save, a data basta.
  for (const p of novasDoSave) {
    parear(p, [...semPar].find((c) => c.data === p.data && (nomeDe(p) === null || nomeComparavel(c.adversario) === nomeDe(p))))
  }
  for (const p of novasDoSave) if (!pares.has(p)) parear(p, [...semPar].find((c) => c.data === null && mesmoJogo(c, p)))
  // Marcado para um dia e jogado em outro: primeiro os mais próximos. O que o calendário ainda marca continua por jogar.
  const remarcados = novasDoSave.flatMap((p) =>
    [...semPar].flatMap((c) => {
      if (pares.has(p) || c.data === null || jaJogada(c) || !mesmoJogo(c, p) || aindaMarcados.has(c.data)) return []
      const dias = diasEntre(c.data, p.data)
      return p.tipo === 'liga' || dias <= DIAS_DE_REMARCACAO ? [{ p, c, dias }] : []
    }),
  ).sort((x, y) => x.dias - y.dias)
  for (const { p, c } of remarcados) if (!pares.has(p) && semPar.has(c)) parear(p, c)

  for (const p of [...doSave].sort((a, b) => a.data.localeCompare(b.data))) {
    // Campo a campo: um campo a mais no save impediria restaurar o backup.
    const atuacoes = p.atuacoes.map((a): Atuacao => ({
      jogadorId: a.id,
      jogadorChave: chaveDe(a.id),
      minutos: a.minutos,
      gols: a.gols,
      assistencias: a.assistencias,
      semSofrerGol: a.semSofrerGol,
      nota: a.nota,
      notaExata: a.notaExata,
      posicao: a.posicao,
    }))
    const doJogo = {
      chaveSave: p.chave,
      temporadaId: temporadaDe(p.data),
      mando: p.mando,
      competicao: nomeDaCompeticao(p),
      tipo: p.tipo,
      data: p.data,
      golsPro: p.golsPro,
      golsContra: p.golsContra,
      rascunho: false,
    }
    const nova = (): Partida => ({
      ...novoRegistro('jogo', 'importada'),
      ...doJogo,
      adversario: p.adversario ?? 'Adversário sem nome',
      rodada: p.rodada,
      atuacoes,
      atuacoesCompletas: p.atuacoesCompletas,
      escalacao: null,
      gols: [],
      lesoes: [],
      cartoes: [],
      sliderVersaoId,
    })

    const antes = porChave.get(p.chave)
    if (antes && foiRefeita(antes, p, atuacoes)) {
      uniao.refeitas.push({ antes, depois: nova() })
      continue
    }
    const digitada = pares.get(p)
    const base = antes ?? digitada
    if (!base) {
      uniao.novas.push(nova())
      continue
    }
    const depois: Partida = {
      ...base,
      ...doJogo,
      entrada: 'importada',
      competicao: antes && p.competicaoNome === null ? antes.competicao : doJogo.competicao,
      adversario: p.adversario ?? base.adversario,
      rodada: p.rodada ?? base.rodada,
      atuacoes: unirAtuacoes(base.atuacoes, atuacoes),
      atuacoesCompletas: p.atuacoesCompletas || (antes?.atuacoesCompletas ?? false),
    }
    if (digitada) {
      uniao.unidas.push({ antes: digitada, depois })
    } else if (JSON.stringify(depois) !== JSON.stringify(base)) {
      uniao.completadas.push(depois)
    }
  }
  return uniao
}
