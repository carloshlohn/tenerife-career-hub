// Gravações da temporada: jogo registrado à mão, desfazer, metas, encerramento e o que a crônica conta disso.
// Formato de `dados` de cada acontecimento: src/dominio/narrativa.ts.
import { SEM_NOME } from '../dominio/adversario'
import { inicioDaTemporada, nomeDaTemporadaEm } from '../dominio/calendario'
import { jaJogada, jogosEncerrados, type Jogado } from '../dominio/mar'
import {
  jogoRepetido, marcosDaCarreira, metasDa, posicaoNaLiga, PRIMEIRA_TEMPORADA, resumir, sequencias, temporadaAtual, temporadaNova,
  temporadaParcial,
} from '../dominio/temporada'
import { novoRegistro, type Acontecimento, type Meta, type Partida, type ResumoTemporada, type Temporada, type Texto } from './modelos'
import { salvarPartidas } from './partidas'
import { emTransacao, repos } from './repositorios'

/** Recusa que o usuário pode resolver; a mensagem diz como. */
export class ErroTemporada extends Error {
  override readonly name = 'ErroTemporada'
}

/** Já existe um jogo guardado que este repetiria: abra `existente` para completar. */
export class ErroJogoRepetido extends Error {
  override readonly name = 'ErroJogoRepetido'
  readonly existente: Partida

  constructor(existente: Partida) {
    super('Este jogo já está guardado.')
    this.existente = existente
  }
}

/** A data abriria outra temporada: pode ser um ano digitado errado, então quem chama confirma antes. */
export class ErroOutraTemporada extends Error {
  override readonly name = 'ErroOutraTemporada'
  /** "2027/28". */
  readonly nova: string

  constructor(nova: string, atual: string) {
    super(`Esta data é da temporada ${nova}, e a carreira está em ${atual}.`)
    this.nova = nova
  }
}

type Esperado = Pick<Acontecimento, 'id' | 'tipo' | 'refId' | 'temporadaId' | 'dados' | 'entrada'> & { data: string | null }

/** O último dia conhecido da temporada: serve para pôr em ordem o que não tem data. */
async function ultimoDia(temporadaId: string): Promise<string> {
  const datas = [
    (await repos.temporadas.obter(temporadaId))?.inicio ?? PRIMEIRA_TEMPORADA,
    ...(await repos.importacoes.listar()).filter((i) => i.temporadaId === temporadaId).map((i) => i.dataCarreira),
    ...(await repos.partidas.listar()).filter((p) => p.temporadaId === temporadaId && jaJogada(p)).flatMap((p) => p.data ?? []),
  ]
  return datas.sort().at(-1)!
}

/**
 * Deixa os acontecimentos de `meus` iguais aos esperados: grava os que faltam ou mudaram e arquiva os que
 * deixaram de valer. O texto acompanha o acontecimento, e fica desatualizado se os fatos mudaram.
 */
async function acertar(esperados: Esperado[], meus: (a: Acontecimento) => boolean) {
  const antes = new Map((await repos.acontecimentos.listar({ arquivados: true })).filter(meus).map((a) => [a.id, a]))
  const gravar: Acontecimento[] = []
  const mudaram = new Set<string>()
  for (const { entrada, data, ...e } of esperados) {
    const guardado = antes.get(e.id)
    const novo: Acontecimento = {
      ...(guardado ?? novoRegistro('jogo', entrada)),
      ...e,
      data: data ?? guardado?.data ?? (await ultimoDia(e.temporadaId)),
      arquivado: false,
    }
    if (JSON.stringify(novo) === JSON.stringify(guardado)) continue
    gravar.push(novo)
    if (guardado && (guardado.data !== novo.data || JSON.stringify(guardado.dados) !== JSON.stringify(novo.dados))) mudaram.add(novo.id)
  }
  const validos = new Set(esperados.map((e) => e.id))
  for (const a of antes.values()) if (!validos.has(a.id) && !a.arquivado) gravar.push({ ...a, arquivado: true })
  if (gravar.length === 0) return
  await repos.acontecimentos.salvar(gravar)
  const situacao = new Map(gravar.map((a) => [a.id, a.arquivado]))
  await repos.textos.salvar(
    (await repos.textos.listar({ arquivados: true }))
      .filter((t) => situacao.has(t.acontecimentoId))
      .map((t) => ({
        ...t, arquivado: situacao.get(t.acontecimentoId)!, desatualizado: t.desatualizado || mudaram.has(t.acontecimentoId),
      })),
  )
}

/**
 * Refaz as sequências e os marcos da carreira a partir dos jogos guardados. Chame depois de gravar jogos,
 * na mesma transação; repetir não muda nada.
 */
export function atualizarSequencias(): Promise<void> {
  return emTransacao(async () => {
    const partidas = await repos.partidas.listar()
    const temporadas = (await repos.temporadas.listar()).sort((a, b) => a.inicio.localeCompare(b.inicio))
    const porTemporada = temporadas.map((t) => jogosEncerrados(partidas, t.id))
    const comum = (jogo: Jogado) => ({ refId: jogo.id, temporadaId: jogo.temporadaId, data: jogo.data, entrada: jogo.entrada })
    const comecaNaPrimeira =
      porTemporada[0]?.some((j) => j.tipo !== 'amistoso') === true &&
      inicioDaTemporada(temporadas[0]!.inicio) === PRIMEIRA_TEMPORADA
    await acertar(
      [
        ...porTemporada.flatMap(sequencias).map(({ resultado, jogos, jogo }): Esperado => ({
          ...comum(jogo), id: `sequencia:${jogo.id}`, tipo: 'sequencia', dados: { resultado, jogos },
        })),
        ...marcosDaCarreira(porTemporada.flat(), comecaNaPrimeira).map(({ chave, descricao, jogo }): Esperado => ({
          ...comum(jogo), id: `marco:${chave}`, tipo: 'marco', dados: { descricao },
        })),
      ],
      (a) => a.id.startsWith('sequencia:') || a.id.startsWith('marco:'),
    )
  })
}

/** Garante que a temporada está guardada e aberta. */
async function abrir(temporada: Temporada): Promise<Temporada> {
  if (temporada.encerrada) {
    throw new ErroTemporada(
      `A temporada ${nomeDaTemporadaEm(temporada.inicio)} está encerrada. Reabra a temporada para mudar os jogos dela.`,
    )
  }
  if (!(await repos.temporadas.obter(temporada.id))) await repos.temporadas.salvar(temporada)
  return temporada
}

/** A temporada da data ou, sem data, a do próprio jogo ou a atual. */
async function temporadaDe(data: string | null, temporadaId: string | undefined): Promise<Temporada> {
  const todas = await repos.temporadas.listar()
  if (data === null) return todas.find((t) => t.id === temporadaId) ?? temporadaAtual(todas)
  const inicio = inicioDaTemporada(data)
  return todas.find((t) => inicioDaTemporada(t.inicio) === inicio) ?? temporadaNova(inicio)
}

/** Como estava antes de um registro, para desfazer. */
export interface Desfazer {
  id: string
  /** `null` quando o jogo não existia. */
  antes: Partida | null
  /** O que foi gravado: se mudou depois, desfazer apagaria algo mais novo. */
  gravada: Partida
  acontecimentos: Acontecimento[]
  textos: Texto[]
  /** A temporada que ficou vazia e saiu porque o jogo mudou para outra. */
  temporadaRemovida: Temporada | null
  /** Posição digitada antes, quando o registro a mudou. */
  posicao: { temporadaId: string; valor: number | null } | null
}

async function ligadosA(partidaId: string) {
  const acontecimentos = (await repos.acontecimentos.listar({ arquivados: true })).filter((a) => a.refId === partidaId)
  const ids = new Set(acontecimentos.map((a) => a.id))
  const textos = (await repos.textos.listar({ arquivados: true })).filter((t) => ids.has(t.acontecimentoId))
  return { acontecimentos, textos }
}

/** Partida sem o que o registro decide sozinho. */
export type PartidaDigitada = Omit<Partida, 'temporadaId' | 'sliderVersaoId' | 'rascunho'>

/**
 * Grava o jogo e os acontecimentos dele. Sem placar, ele fica marcado para completar depois.
 * De um jogo que veio do save, só muda o que o save não traz. `posicao` só entra quando foi digitada.
 * `outraTemporada`: o usuário confirmou que a data começa uma temporada que ainda não existe.
 */
export function registrarJogo(p: PartidaDigitada, posicao?: number | null, outraTemporada = false): Promise<Desfazer> {
  return emTransacao(async () => {
    const antes = (await repos.partidas.obter(p.id)) ?? null
    const doSave = antes?.chaveSave != null
    const destino = await temporadaDe(doSave ? antes.data : p.data, antes?.temporadaId)
    const atual = temporadaAtual(await repos.temporadas.listar())
    if (!outraTemporada && destino.id !== atual.id && !(await repos.temporadas.obter(destino.id))) {
      throw new ErroOutraTemporada(nomeDaTemporadaEm(destino.inicio), nomeDaTemporadaEm(atual.inicio))
    }
    const temporada = await abrir(destino)
    if (!doSave) {
      const existente = jogoRepetido({ ...p, temporadaId: temporada.id }, await repos.partidas.listar())
      if (existente) throw new ErroJogoRepetido(existente)
    }
    const temPlacar = p.golsPro !== null && p.golsContra !== null
    const jaContava = antes !== null && jaJogada(antes)
    const emUso = (await repos.sliders.listar()).find((s) => s.ativa)?.id ?? null
    const gravada: Partida = doSave
      ? {
          ...antes,
          adversario: antes.adversario === SEM_NOME ? p.adversario : antes.adversario,
          gols: antes.atuacoes.length > 0 ? antes.gols : p.gols,
          lesoes: p.lesoes, cartoes: p.cartoes, escalacao: p.escalacao, observacao: p.observacao ?? null,
        }
      : {
          ...p,
          temporadaId: temporada.id,
          sliderVersaoId: jaContava ? antes.sliderVersaoId : temPlacar ? emUso : null,
          rascunho: !temPlacar,
        }
    const desfazer: Desfazer = { id: p.id, antes, gravada, ...(await ligadosA(p.id)), temporadaRemovida: null, posicao: null }

    await salvarPartidas([gravada])
    // Sem data, `salvarPartidas` não conta o jogo na crônica: a data daqui só o põe em ordem.
    if (jaJogada(gravada) && gravada.data === null) {
      const { adversario, mando, competicao, tipo, golsPro, golsContra } = gravada
      await acertar(
        [{
          id: desfazer.acontecimentos.find((a) => a.tipo === 'resultado')?.id ?? `resultado:${p.id}`,
          tipo: 'resultado', refId: p.id, temporadaId: temporada.id, data: null, entrada: gravada.entrada,
          dados: { adversario, mando, competicao, tipo, golsPro, golsContra },
        }],
        (a) => a.tipo === 'resultado' && a.refId === p.id,
      )
    }
    if (posicao !== undefined && posicao !== temporada.posicaoDigitada) {
      desfazer.posicao = { temporadaId: temporada.id, valor: temporada.posicaoDigitada }
      await repos.temporadas.salvar({ ...temporada, posicaoDigitada: posicao })
    }
    await atualizarSequencias()
    if (antes && antes.temporadaId !== temporada.id) desfazer.temporadaRemovida = await removerSeVazia(antes.temporadaId, true)
    return desfazer
  })
}

async function removerLigados(partidaId: string) {
  const { acontecimentos, textos } = await ligadosA(partidaId)
  await repos.textos.remover(textos.map((t) => t.id))
  await repos.acontecimentos.remover(acontecimentos.map((a) => a.id))
}

/**
 * Apaga a temporada criada à mão que ficou sem nada: um ano digitado errado não pode virar a temporada atual.
 * Com posição digitada ou verba, ela fica: só sai quando há como desfazer (`comDesfazer`) e está adiante da
 * temporada em que o clube estaria sem ela, que é o caso do ano errado.
 */
export async function removerSeVazia(id: string, comDesfazer = false): Promise<Temporada | null> {
  const temporada = await repos.temporadas.obter(id)
  if (!temporada || !id.startsWith('temporada:') || temporada.encerrada) return null
  if (temporada.posicaoDigitada !== null || temporada.verbaTransferencias !== null) {
    const outras = (await repos.temporadas.listar()).filter((t) => t.id !== id)
    if (!comDesfazer || temporada.inicio <= temporadaAtual(outras).inicio) return null
  }
  const comTemporada = [
    repos.partidas, repos.importacoes, repos.fotos, repos.classificacoes, repos.transferencias, repos.lancamentos,
    repos.alertas, repos.metas, repos.acontecimentos,
  ]
  for (const repo of comTemporada) {
    if ((await repo.listar({ arquivados: true })).some((r) => r.temporadaId === id)) return null
  }
  await repos.temporadas.remover(id)
  return temporada
}

/** Volta ao que era antes do registro: o jogo novo some, com os textos ligados a ele. */
export function desfazerRegistro(d: Desfazer): Promise<void> {
  return emTransacao(async () => {
    const atual = await repos.partidas.obter(d.id)
    if (JSON.stringify(atual) !== JSON.stringify(d.gravada)) {
      throw new ErroTemporada('O jogo mudou depois deste registro, então não dá mais para desfazer. Abra o jogo em Temporada para corrigir.')
    }
    await removerLigados(d.id)
    if (d.temporadaRemovida) await repos.temporadas.salvar(d.temporadaRemovida)
    if (d.antes) await repos.partidas.salvar(d.antes)
    else await repos.partidas.remover(d.id)
    await repos.acontecimentos.salvar(d.acontecimentos)
    await repos.textos.salvar(d.textos)
    if (d.posicao) {
      const temporada = await repos.temporadas.obter(d.posicao.temporadaId)
      if (temporada) await repos.temporadas.salvar({ ...temporada, posicaoDigitada: d.posicao.valor })
    }
    await atualizarSequencias()
    if (d.antes?.temporadaId !== d.gravada.temporadaId) await removerSeVazia(d.gravada.temporadaId)
  })
}

/** Apaga de vez um jogo registrado à mão, com os textos dele. */
export function apagarJogo(id: string): Promise<void> {
  return emTransacao(async () => {
    const partida = await repos.partidas.obter(id)
    if (!partida) return
    if (partida.chaveSave !== null) throw new ErroTemporada('Este jogo veio do save e voltaria na próxima importação.')
    const temporada = await repos.temporadas.obter(partida.temporadaId)
    if (temporada) await abrir(temporada)
    await removerLigados(id)
    await repos.partidas.remover(id)
    await atualizarSequencias()
    await removerSeVazia(partida.temporadaId)
  })
}

export function salvarPosicao(temporada: Temporada, posicao: number | null): Promise<void> {
  return emTransacao(async () => {
    const atual = (await repos.temporadas.obter(temporada.id)) ?? temporada
    await repos.temporadas.salvar({ ...(await abrir(atual)), posicaoDigitada: posicao })
  })
}

async function gravarMeta(meta: Meta) {
  await repos.metas.salvar(meta)
  const id = `meta:${meta.id}`
  const vale = meta.situacao !== 'aberta' && !meta.arquivado
  await acertar(
    vale
      ? [{
          id, tipo: 'meta', refId: meta.id, temporadaId: meta.temporadaId, data: null, entrada: 'manual',
          dados: { descricao: meta.descricao, situacao: meta.situacao },
        }]
      : [],
    (a) => a.id === id,
  )
}

/** Cria ou muda uma meta. Cumprida ou não cumprida, ela entra na crônica. */
export function salvarMeta(temporada: Temporada, meta: Meta): Promise<void> {
  return emTransacao(async () => {
    await abrir((await repos.temporadas.obter(temporada.id)) ?? temporada)
    await gravarMeta(meta)
  })
}

/** Grava o resumo dos jogos oficiais e fecha a temporada. `metas`: o que aconteceu com cada meta ainda aberta. */
export function encerrarTemporada(id: string, metas: Record<string, 'cumprida' | 'naoCumprida'> = {}): Promise<void> {
  return emTransacao(async () => {
    const temporada = await repos.temporadas.obter(id)
    if (!temporada || temporada.encerrada) return
    for (const meta of metasDa(temporada, await repos.metas.listar({ arquivados: true }))) {
      const situacao = metas[meta.id]
      if (situacao) await gravarMeta({ ...meta, situacao })
    }
    await gravarResumo(temporada, await resumoDe(temporada))
  })
}

/** O resumo da temporada pelos jogos oficiais, pela tabela e pela posição digitada, como estão guardados agora. */
async function resumoDe(temporada: Temporada): Promise<ResumoTemporada> {
  const partidas = await repos.partidas.listar()
  const classificacoes = await repos.classificacoes.listar()
  const oficiais = jogosEncerrados(partidas, temporada.id).filter((j) => j.tipo !== 'amistoso')
  const parcial = temporadaParcial(temporada, { partidas, classificacoes, importacoes: await repos.importacoes.listar() })
  return { ...resumir(oficiais, posicaoNaLiga(classificacoes, temporada).valor), ...(parcial ? { parcial } : {}) }
}

async function gravarResumo(temporada: Temporada, resumo: ResumoTemporada) {
  const { id } = temporada
  const fim = await ultimoDia(id)
  await repos.temporadas.salvar({ ...temporada, encerrada: true, fim, resumo })
  await acertar(
    [{
      id: `fim:${id}`, tipo: 'fimDeTemporada', refId: id, temporadaId: id, data: fim, entrada: 'manual',
      dados: { temporada: nomeDaTemporadaEm(temporada.inicio), ...resumo },
    }],
    (a) => a.id === `fim:${id}`,
  )
}

/**
 * Refaz o resumo das temporadas encerradas que ganharam jogos ou tabela depois do encerramento. O resumo só tem
 * contas: o que o usuário digitou fica nos jogos e na temporada. Chame depois de importar; repetir não muda nada.
 */
export function atualizarResumos(): Promise<void> {
  return emTransacao(async () => {
    for (const temporada of await repos.temporadas.listar()) {
      const antes = temporada.resumo
      if (!temporada.encerrada || !antes) continue
      const resumo = await resumoDe(temporada)
      // Um resumo com mais jogos do que os guardados sabe mais do que a conta nova.
      if (resumo.jogos < antes.jogos) continue
      const iguais = (Object.keys({ ...antes, ...resumo }) as (keyof ResumoTemporada)[]).every((c) => antes[c] === resumo[c])
      if (!iguais) await gravarResumo(temporada, resumo)
    }
  })
}

/** Volta a aceitar mudanças. O resumo e o texto do encerramento saem até encerrar de novo. */
export function reabrirTemporada(id: string): Promise<void> {
  return emTransacao(async () => {
    const temporada = await repos.temporadas.obter(id)
    if (!temporada?.encerrada) return
    await repos.temporadas.salvar({ ...temporada, encerrada: false, fim: null, resumo: null })
    await acertar([], (a) => a.id === `fim:${id}`)
  })
}

