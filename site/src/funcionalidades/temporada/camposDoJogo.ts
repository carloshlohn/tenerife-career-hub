// O formulário do jogo em texto, como foi digitado: vira partida ao salvar e rascunho enquanto isso.
import { z } from 'zod'
import { FORMACOES, novoRegistro, type Partida } from '../../dados/modelos'
import type { PartidaDigitada } from '../../dados/temporadas'
import { repos } from '../../dados/repositorios'
import { SEM_NOME } from '../../dominio/adversario'
import { emOrdemDeJogo, jaJogada, jogosEncerrados } from '../../dominio/mar'
import { lesionadosEm } from '../../dominio/disponiveis'
import { dataDosJogos } from '../../dominio/proximos'
import { PRIMEIRA_TEMPORADA, TENERIFE, ultimaEscalacao } from '../../dominio/temporada'
import type { DadosDaTemporada } from './dadosTemporada'

export const MAXIMO_DE_GOLS = 30

const texto = z.string().max(5000)
const ESQUEMA = z.object({
  adversario: texto, mando: z.enum(['casa', 'fora']), competicao: texto, tipo: z.enum(['liga', 'copa', 'amistoso']),
  /** Escolheu "Outra": o nome e o tipo são digitados. */
  outra: z.boolean(),
  data: texto, rodada: texto, golsPro: texto, golsContra: texto, posicao: texto, observacao: texto,
  gols: z.array(z.object({ autor: texto, assistencia: texto, minuto: texto })).max(100),
  cartoes: z.array(z.object({ jogador: texto, cor: z.enum(['amarelo', 'vermelho']), minuto: texto })).max(100),
  lesoes: z.array(z.object({ jogador: texto, descricao: texto })).max(100),
  escalacao: z.object({ formacao: z.enum(FORMACOES), titulares: z.record(z.string(), z.number().nullable()) }).nullable(),
})
export type Campos = z.infer<typeof ESQUEMA>
export type Erros = Record<string, string>

const PADRAO = { liga: 'Liga', copa: 'Copa do Rei', amistoso: 'Amistoso' } as const
export type Competicao = Pick<Partida, 'competicao' | 'tipo'>

/** As competições já usadas, da mais recente à mais antiga, e as que faltam para haver uma de cada tipo. */
export function competicoesConhecidas(partidas: Partida[]): Competicao[] {
  const vistas = new Map<string, Competicao>()
  for (const { competicao, tipo } of emOrdemDeJogo(partidas).reverse()) {
    if (competicao) vistas.set(`${tipo}|${competicao}`, { competicao, tipo })
  }
  for (const tipo of ['liga', 'copa', 'amistoso'] as const) {
    if (![...vistas.values()].some((c) => c.tipo === tipo)) vistas.set(tipo, { competicao: PADRAO[tipo], tipo })
  }
  return [...vistas.values()]
}

/** Adversários para sugerir: o do último jogo primeiro, depois os da tabela. */
export function adversariosConhecidos(dados: DadosDaTemporada): string[] {
  const dosJogos = emOrdemDeJogo(dados.partidas).reverse().map((p) => p.adversario)
  const maisNova = [...dados.classificacoes].sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm)).at(-1)
  const daTabela = maisNova?.linhas.flatMap((l) => (l.clubeId === TENERIFE ? [] : (l.clube ?? []))) ?? []
  return [...new Set([...dosJogos, ...daTabela])].filter((nome) => nome && nome !== SEM_NOME)
}

const comoTexto = (n: number | string | null | undefined) => String(n ?? '')

/** Quem pode ser sugerido na escalação: do elenco e sem lesão. */
export function escalaveis({ jogadores, importacoes, partidas }: DadosDaTemporada): Set<number> {
  const lesionados = lesionadosEm(importacoes, dataDosJogos(importacoes, partidas))
  return new Set(jogadores.filter((j) => j.noElenco && !lesionados.has(j.jogadorId)).map((j) => j.jogadorId))
}

export function camposDe(partida: Partida | null, dados: DadosDaTemporada): Campos {
  const elenco = escalaveis(dados)
  if (partida) {
    return {
      adversario: partida.adversario, mando: partida.mando, competicao: partida.competicao, tipo: partida.tipo, outra: false,
      data: comoTexto(partida.data), rodada: comoTexto(partida.rodada), golsPro: comoTexto(partida.golsPro),
      golsContra: comoTexto(partida.golsContra), observacao: comoTexto(partida.observacao),
      posicao: comoTexto(dados.temporadas.find((t) => t.id === partida.temporadaId)?.posicaoDigitada),
      gols: partida.gols.map((g) => ({
        autor: comoTexto(g.jogadorId), assistencia: comoTexto(g.assistenciaId), minuto: comoTexto(g.minuto),
      })),
      cartoes: partida.cartoes.map((c) => ({ jogador: comoTexto(c.jogadorId), cor: c.cor, minuto: comoTexto(c.minuto) })),
      lesoes: partida.lesoes.map((l) => ({ jogador: comoTexto(l.jogadorId), descricao: comoTexto(l.descricao) })),
      escalacao: partida.escalacao
        ? { formacao: partida.escalacao.formacao, titulares: partida.escalacao.titulares }
        // Num jogo do save, a última escalação pode não ser a que jogou: só entra se o usuário pedir.
        : partida.chaveSave === null ? ultimaEscalacao(dados.partidas, dados.taticas, elenco) : null,
    }
  }
  const ultimo = jogosEncerrados(dados.partidas, dados.atual.id).at(-1)
  // Copa e amistoso são exceção: a sugestão é sempre a liga, com o nome que ela já tem.
  const { competicao, tipo } = competicoesConhecidas(dados.partidas).find((c) => c.tipo === 'liga')!
  return {
    adversario: '', mando: ultimo?.mando === 'casa' ? 'fora' : 'casa', competicao, tipo, outra: false, data: '', rodada: '',
    golsPro: '', golsContra: '', posicao: comoTexto(dados.atual.posicaoDigitada), observacao: '', gols: [], cartoes: [], lesoes: [],
    escalacao: ultimaEscalacao(dados.partidas, dados.taticas, elenco),
  }
}

/** Num jogo do save, o que o save traz vale sempre: um rascunho pode ser de antes da importação. */
export function comOSave(campos: Campos, partida: Partida | null): Campos {
  if (partida?.chaveSave == null) return campos
  return {
    ...campos,
    adversario: partida.adversario === SEM_NOME ? campos.adversario : partida.adversario,
    mando: partida.mando, competicao: partida.competicao, tipo: partida.tipo, outra: false, data: comoTexto(partida.data),
    rodada: comoTexto(partida.rodada), golsPro: comoTexto(partida.golsPro), golsContra: comoTexto(partida.golsContra), posicao: '',
    gols: partida.atuacoes.length > 0 ? [] : campos.gols,
  }
}

/**
 * O que já foi digitado sobre um jogo que se descobriu guardado passa para ele, sem apagar o que ele tem.
 * `base`: os campos do jogo guardado, com o rascunho dele, se houver.
 */
export function levarPara(existente: Partida, base: Campos, digitado: Campos, dados: DadosDaTemporada): Campos {
  const semRepetir = <T,>(dele: T[], novos: T[]) =>
    [...dele, ...novos.filter((n) => !dele.some((d) => JSON.stringify(d) === JSON.stringify(n)))]
  // A escalação vem sugerida: só conta como digitada se foi mudada.
  const mudouEscalacao = JSON.stringify(digitado.escalacao) !== JSON.stringify(camposDe(null, dados).escalacao)
  const semPlacar = existente.chaveSave === null && !jaJogada(existente)
  // O placar inteiro recém-digitado vence o rascunho; um pela metade só entra se o jogo não tinha nenhum.
  const levaPlacar = (digitado.golsPro !== '' && digitado.golsContra !== '') || (base.golsPro === '' && base.golsContra === '')
  return {
    ...base,
    observacao: [...new Set([base.observacao.trim(), digitado.observacao.trim()])].filter(Boolean).join('\n'),
    cartoes: semRepetir(base.cartoes, digitado.cartoes),
    lesoes: semRepetir(base.lesoes, digitado.lesoes),
    gols: base.gols.length > 0 || existente.atuacoes.length > 0 ? base.gols : digitado.gols,
    escalacao: existente.escalacao === null && mudouEscalacao ? digitado.escalacao : base.escalacao,
    ...(semPlacar ? {
      ...(levaPlacar ? { golsPro: digitado.golsPro, golsContra: digitado.golsContra } : {}),
      data: base.data || digitado.data, rodada: base.rodada || digitado.rodada, posicao: digitado.posicao || base.posicao,
    } : {}),
  }
}

const inteiro = (valor: string) => (/^\d{1,3}$/.test(valor.trim()) ? Number(valor) : NaN)
export const quantosGols = (valor: string) => Math.min(MAXIMO_DE_GOLS, inteiro(valor) || 0)

/**
 * O que gravar, ou o que falta corrigir, por nome de campo. Sem `exigirPlacar`, o jogo pode ficar para depois.
 * `chaveDe` diz quem é o dono do ID.
 */
export function paraPartida(
  digitados: Campos, original: Partida | null, exigirPlacar: boolean, chaveDe: (id: number) => string | undefined,
): { partida: PartidaDigitada; posicao: number | null } | { erros: Erros } {
  const campos = comOSave(digitados, original)
  const erros: Erros = {}
  const doSave = original?.chaveSave != null
  const numero = (nome: string, valor: string, minimo: number, maximo: number): number | null => {
    if (valor.trim() === '') return null
    const n = inteiro(valor)
    if (n >= minimo && n <= maximo) return n
    erros[nome] = `Use um número de ${minimo} a ${maximo}.`
    return null
  }
  const jogador = (nome: string, valor: string, falta: string) => {
    if (valor === '') erros[nome] = falta
    const jogadorId = Number(valor)
    const jogadorChave = chaveDe(jogadorId)
    return { jogadorId, ...(jogadorChave ? { jogadorChave } : {}) }
  }

  const adversario = campos.adversario.trim()
  if (!adversario) erros.adversario = 'Informe o adversário.'
  const competicao = campos.competicao.trim()
  if (!competicao) erros.competicao = 'Informe a competição.'

  const golsPro = numero('golsPro', campos.golsPro, 0, 99)
  const golsContra = numero('golsContra', campos.golsContra, 0, 99)
  for (const [nome, valor, quem] of [['golsPro', campos.golsPro, 'do Tenerife'], ['golsContra', campos.golsContra, 'do adversário']] as const) {
    const outro = nome === 'golsPro' ? campos.golsContra : campos.golsPro
    if (valor.trim() === '' && (exigirPlacar || outro.trim() !== '')) erros[nome] = `Informe os gols ${quem}.`
  }

  const data = campos.data || null
  if (data !== null && (!/^\d{4}-\d{2}-\d{2}$/.test(data) || data < PRIMEIRA_TEMPORADA || data > '2060')) {
    erros.data = 'Use a data do jogo na carreira, a partir de 01/07/2026.'
  }
  const rodada = campos.tipo === 'liga' ? numero('rodada', campos.rodada, 1, 60) : null

  const gols = campos.gols.slice(0, quantosGols(campos.golsPro)).flatMap((g, i) => {
    if (!g.autor && !g.assistencia && !g.minuto.trim()) return []
    const assistencia = g.assistencia === '' ? null : Number(g.assistencia)
    if (assistencia !== null && g.assistencia === g.autor) erros[`gols.${i}.assistencia`] = 'Quem marcou não pode dar a assistência.'
    const assistenciaChave = assistencia === null ? undefined : chaveDe(assistencia)
    return [{
      ...jogador(`gols.${i}.autor`, g.autor, 'Escolha quem marcou ou apague os outros campos.'),
      assistenciaId: assistencia,
      ...(assistenciaChave ? { assistenciaChave } : {}),
      minuto: numero(`gols.${i}.minuto`, g.minuto, 1, 130),
    }]
  })
  const cartoes = campos.cartoes.map((c, i) => ({
    ...jogador(`cartoes.${i}.jogador`, c.jogador, 'Escolha o jogador ou remova o cartão.'),
    cor: c.cor, minuto: numero(`cartoes.${i}.minuto`, c.minuto, 1, 130),
  }))
  const lesoes = campos.lesoes.map((l, i) => ({
    ...jogador(`lesoes.${i}.jogador`, l.jogador, 'Escolha o jogador ou remova a lesão.'), descricao: l.descricao.trim() || null,
  }))
  const posicao = numero('posicao', campos.posicao, 1, 30)
  if (Object.keys(erros).length > 0) return { erros }

  const escalacao = campos.escalacao && {
    ...campos.escalacao,
    jogadorChaves: Object.fromEntries(
      Object.entries(campos.escalacao.titulares).map(([vaga, id]) => [vaga, id === null ? null : (chaveDe(id) ?? null)]),
    ),
  }
  const observacao = campos.observacao.trim() || null
  const base = original ?? { ...novoRegistro('jogo', 'manual'), chaveSave: null, atuacoes: [], atuacoesCompletas: false }
  return {
    posicao,
    partida: {
      id: base.id, natureza: base.natureza, entrada: base.entrada, fonte: base.fonte, criadoEm: base.criadoEm,
      arquivado: base.arquivado, chaveSave: base.chaveSave, atuacoes: base.atuacoes, atuacoesCompletas: base.atuacoesCompletas,
      adversario, mando: campos.mando, competicao, tipo: campos.tipo, data, rodada,
      golsPro: doSave ? original.golsPro : golsPro, golsContra: doSave ? original.golsContra : golsContra,
      escalacao, gols, lesoes, cartoes, observacao,
    },
  }
}

// Rascunho: um por jogo, guardado a cada pausa na digitação.
const idDoRascunho = (partidaId: string | null) => `rascunho:jogo:${partidaId ?? 'novo'}`

export async function lerRascunho(partidaId: string | null): Promise<Campos | null> {
  const guardado = await repos.preferencias.obter(idDoRascunho(partidaId))
  return ESQUEMA.safeParse(guardado?.valor).data ?? null
}
export const guardarRascunho = (partidaId: string | null, campos: Campos) =>
  repos.preferencias.salvar({ ...novoRegistro('jogo', 'manual'), id: idDoRascunho(partidaId), valor: campos })
export const apagarRascunho = (partidaId: string | null) => repos.preferencias.remover(idDoRascunho(partidaId))
