// O único caminho para registrar uma transferência, venha ela da importação ou do formulário. Junto vão o
// lançamento do dinheiro, o acontecimento e os alertas da filosofia, que avisam e nunca bloqueiam.
import { avaliar, type Contexto } from '../dominio/alertas'
import { CONFIANCA_MINIMA, nomeDe, referenciaDe } from '../dominio/busca'
import { inicioDaTemporada } from '../dominio/calendario'
import { encaixe, idade } from '../dominio/encaixe'
import { preencherVagas } from '../dominio/escalacao'
import { resumoFinanceiro, type FontesDaVerba } from '../dominio/financas'
import { FORMACOES } from '../dominio/formacoes'
import { baseDaVerba, deduzirNaVerba, jaNaVerba, semAcento, type BaseDaVerba } from '../dominio/negocios'
import { funcaoDe } from '../dominio/perfis'
import { PRIMEIRA_TEMPORADA, TENERIFE, temporadaNova } from '../dominio/temporada'
import {
  novoRegistro, type Alerta, type DadosJogador, type Jogador, type Lancamento, type NovoRegistro, type RegraAlerta,
  type Transferencia,
} from './modelos'
import { obterFilosofia, obterMoeda, obterPesos } from './preferencias'
import { emTransacao, repos } from './repositorios'
import { ErroTemporada, removerSeVazia } from './temporadas'

export interface Opcoes {
  /** O jogador escolhido no formulário, que pode ainda não estar guardado. */
  jogador?: DadosJogador
  /** Na importação: quem o save já põe no elenco mas cuja chegada ainda não foi registrada. */
  aindaNaoChegaram?: ReadonlySet<string>
  /** O save tem o negócio lançado nas contas: a verba dele já o conta. */
  provado?: boolean
}

/** Quem é o jogador de um negócio, mesmo o que só tem o nome digitado. */
export const quemE = (t: Pick<Transferencia, 'jogadorChave' | 'nome'>) => t.jogadorChave ?? `nome:${semAcento(t.nome ?? '')}`

const comNomeCorrigido = ({ jogador, nomeCorrigido }: Jogador): DadosJogador =>
  nomeCorrigido === null ? jogador : { ...jogador, nome: nomeCorrigido }

export async function lerBaseDaVerba(): Promise<BaseDaVerba> {
  const [importacoes, jogadores, base, registros] = await Promise.all([
    repos.importacoes.listar(), repos.jogadores.listar(), repos.base.obter('base'), repos.transferencias.listar(),
  ])
  return baseDaVerba(importacoes, jogadores, base?.jogadores ?? [], registros, base?.nomesAntigos)
}

/** O que `verbaDaTemporada` usa. A base de jogadores só é lida se algum registro não diz se a verba já o conta. */
export async function lerFontesDaVerba(): Promise<FontesDaVerba> {
  const [importacoes, lancamentos, transferencias] = await Promise.all([
    repos.importacoes.listar(), repos.lancamentos.listar(), repos.transferencias.listar(),
  ])
  const falta = transferencias.some((t) => t.entrada === 'manual' && t.naVerbaDoSave === undefined)
  const base = falta ? await lerBaseDaVerba() : baseDaVerba(importacoes, [], [], transferencias)
  return { importacoes, lancamentos, transferencias, base }
}

/** Todo negócio digitado guarda se a verba do último save já o contava. */
async function comMarcaDaVerba<T extends NovoRegistro<Transferencia>>(t: T): Promise<T> {
  if (t.entrada !== 'manual' || t.naVerbaDoSave !== undefined) return t
  const base = await lerBaseDaVerba()
  if (!base.save) return t
  const { sim, duvida } = deduzirNaVerba({ ...t, id: t.id ?? '' }, base)
  // Sem dinheiro no negócio, o formulário não perguntou: fica sem marca, para perguntar se ele virar venda.
  return duvida && t.tipo !== 'compra' && t.tipo !== 'venda' ? t : { ...t, naVerbaDoSave: sim }
}

async function contextoDe(t: Transferencia, { jogador, aindaNaoChegaram }: Opcoes): Promise<Contexto> {
  const [jogadores, transferencias, lancamentos, verba, taticas, pesos, moeda] = await Promise.all([
    repos.jogadores.listar({ arquivados: true }), repos.transferencias.listar(), repos.lancamentos.listar(),
    lerBaseDaVerba(), repos.taticas.listar(), obterPesos(), obterMoeda(),
  ])
  const guardados = new Map(jogadores.map((j) => [j.id, j]))
  const dadosDe = (chave: string | undefined) => {
    const guardado = chave === undefined ? undefined : guardados.get(chave)
    return guardado && comNomeCorrigido(guardado)
  }
  const eu = quemE(t)
  const outras = transferencias.filter((o) => o.id !== t.id)

  // O elenco é o do save mais o que o usuário registrou depois dele.
  const elenco = new Map<string, { dados: DadosJogador | undefined; emprestado: boolean; salario: number | null }>()
  for (const j of jogadores) {
    if (!j.noElenco || j.arquivado) continue
    const dados = comNomeCorrigido(j)
    elenco.set(j.id, { dados, emprestado: dados.donoId !== null && dados.donoId !== TENERIFE, salario: dados.salario })
  }
  const pendentes = outras
    .filter((o) => !jaNaVerba(o, o, verba))
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm))
  for (const p of pendentes) {
    if (p.sentido === 'saida') {
      elenco.delete(quemE(p))
      continue
    }
    const dados = dadosDe(p.jogadorChave)
    elenco.set(quemE(p), { dados, emprestado: p.tipo === 'emprestimo', salario: p.salario ?? dados?.salario ?? null })
  }
  elenco.delete(eu)
  for (const chave of aindaNaoChegaram ?? []) elenco.delete(chave)

  const veteranos = new Set(
    outras.flatMap((o) => {
      if (o.sentido !== 'entrada' || o.temporadaId !== t.temporadaId || quemE(o) === eu) return []
      const dados = dadosDe(o.jogadorChave)
      return dados && (idade(dados, o.data) ?? 0) >= 30 ? [quemE(o)] : []
    }),
  )

  const dele = jogador ?? dadosDe(t.jogadorChave)
  const posicao = dele?.posicoes[0]
  const notaDe = (j: DadosJogador) => {
    const { nota, confianca } = encaixe(j, funcaoDe(posicao!), pesos)
    return confianca < CONFIANCA_MINIMA ? null : nota
  }
  let titular: Contexto['titular'] = null
  if (posicao) {
    const doElenco = [...elenco.values()].flatMap((e) => e.dados ?? [])
    const tatica = taticas.find((x) => x.ativa)
    const vagas = FORMACOES[tatica?.formacao ?? '4-4-2']
    const escolhido = tatica && Object.values(tatica.titulares).some((id) => id !== null)
    const titulares = escolhido ? tatica.titulares : preencherVagas(vagas, {}, doElenco, pesos)
    const referencia = referenciaDe(posicao, doElenco, titulares, vagas, pesos)?.jogador
    if (referencia) titular = { nome: nomeDe(referencia), encaixe: notaDe(referencia) }
  }
  const salarios = [...elenco.values()].flatMap((e) => (e.salario === null ? [] : [e.salario]))
  return {
    // O que foi registrado depois deste negócio não muda como o clube estava no dia dele.
    saldo: resumoFinanceiro(
      lancamentos.filter((l) => l.temporadaId === t.temporadaId && l.transferenciaId !== t.id && l.criadoEm <= t.criadoEm), [],
    ).saldoMercado,
    emprestados: [...elenco.values()].filter((e) => e.emprestado).length,
    reforcos30: veteranos.size,
    idade: dele ? idade(dele, t.data) : null,
    maiorSalario: salarios.length > 0 ? Math.max(...salarios) : null,
    encaixe: dele && posicao ? notaDe(dele) : null,
    titular,
    primeiraTemporada: inicioDaTemporada(t.data) === PRIMEIRA_TEMPORADA,
    moeda,
  }
}

/** Os alertas que o registro causaria, sem gravar nada. */
export async function alertasDaTransferencia(t: NovoRegistro<Transferencia>, opcoes: Opcoes = {}): Promise<Alerta[]> {
  const negocio = { ...t, arquivado: false }
  return avaliar(negocio, await contextoDe(negocio, opcoes), await obterFilosofia())
}

/** Garante que a temporada está guardada. O que o usuário digita não entra em temporada encerrada. */
async function abrirTemporada(id: string, data: string, entrada: string) {
  const temporada = await repos.temporadas.obter(id)
  if (!temporada) await repos.temporadas.salvar({ ...temporadaNova(inicioDaTemporada(data)), id })
  else if (temporada.encerrada && entrada === 'manual') {
    throw new ErroTemporada('A temporada desta data está encerrada. Reabra a temporada para mudar o que há nela.')
  }
}

function lancamentoDe(t: Transferencia): Lancamento | null {
  if ((t.tipo !== 'compra' && t.tipo !== 'venda') || t.valor === null) return null
  const { id, natureza, entrada, fonte, criadoEm, temporadaId, tipo, valor, data } = t
  return {
    id: `lancamento:${id}`, natureza, entrada, fonte, criadoEm, arquivado: false,
    temporadaId, tipo, valor, data, descricao: t.nome, transferenciaId: id,
  }
}

const dadosDoAcontecimento = ({ nome, sentido, tipo, clube, valor }: Transferencia) => ({ nome, sentido, tipo, clube, valor })

async function gravarAlertas(alertas: Alerta[], nome: string | null) {
  await repos.alertas.salvar(alertas)
  await repos.acontecimentos.salvar(
    alertas.map((a) => ({
      ...novoRegistro('jogo', a.entrada),
      id: `alerta:${a.id}`,
      criadoEm: a.criadoEm,
      tipo: 'alerta' as const,
      data: a.data,
      temporadaId: a.temporadaId,
      refId: a.id,
      dados: { regra: a.regra, justificativa: a.justificativa, nome },
    })),
  )
}

/** Grava o negócio e tudo o que vem dele numa transação só. Devolve os alertas. */
export function registrarTransferencia(t: NovoRegistro<Transferencia>, opcoes: Opcoes = {}): Promise<Alerta[]> {
  return emTransacao(async () => {
    const negocio: Transferencia = await comMarcaDaVerba({ ...t, arquivado: false })
    await abrirTemporada(t.temporadaId, t.data, t.entrada)
    const alertas = await alertasDaTransferencia(negocio, opcoes)

    // Sem o jogador guardado, a idade dele se perderia para os próximos negócios.
    const { jogador } = opcoes
    if (jogador && t.jogadorChave && !(await repos.jogadores.obter(t.jogadorChave))) {
      await repos.jogadores.salvar({
        ...novoRegistro('jogo', 'importada'), id: t.jogadorChave, jogadorId: t.jogadorId, jogador, noElenco: false,
        numero: null, nomeCorrigido: null,
      })
    }
    await repos.transferencias.salvar(negocio)
    const lancamento = lancamentoDe(negocio)
    if (lancamento) await repos.lancamentos.salvar(lancamento)
    await repos.acontecimentos.salvar({
      ...novoRegistro('jogo', t.entrada),
      id: `transferencia:${t.id}`,
      tipo: 'transferencia',
      data: t.data,
      temporadaId: t.temporadaId,
      refId: t.id,
      dados: dadosDoAcontecimento(negocio),
    })
    await gravarAlertas(alertas, t.nome)
    return alertas
  })
}

/** Só o que mudou é conferido de novo: o resto foi avaliado com o clube como era no dia do registro. */
async function conferirMudanca(t: Transferencia) {
  const antes = await repos.transferencias.obter(t.id)
  if (!antes) throw new ErroTemporada('Este registro não existe mais. Recarregue a página.')
  const regras: RegraAlerta[] = [
    ...(t.valor === antes.valor && t.tipo === antes.tipo ? [] : ['saldo' as const]),
    ...(t.tipo === antes.tipo ? [] : ['emprestados' as const]),
    ...(t.salario === antes.salario ? [] : ['salario' as const]),
  ]
  const atuais = (await repos.alertas.listar()).filter((a) => a.transferenciaId === t.id)
  const novos = (await alertasDaTransferencia(t)).filter((a) => regras.includes(a.regra))
  return { regras, atuais, novos }
}

/** Os alertas que a mudança acrescentaria, ou cujos números mudariam. */
export async function alertasDaMudanca(t: Transferencia): Promise<Alerta[]> {
  const { atuais, novos } = await conferirMudanca(t)
  return novos.filter((n) => !atuais.some((a) => a.id === n.id && a.mensagem === n.mensagem))
}

async function removerAcontecimentos(refs: ReadonlySet<string>) {
  const acontecimentos = (await repos.acontecimentos.listar({ arquivados: true })).filter((a) => refs.has(a.refId))
  const ids = new Set(acontecimentos.map((a) => a.id))
  const textos = (await repos.textos.listar({ arquivados: true })).filter((x) => ids.has(x.acontecimentoId))
  await repos.textos.remover(textos.map((x) => x.id))
  await repos.acontecimentos.remover([...ids])
}

/** Completa ou corrige um registro: valor, salário, clube e justificativa. `quem` é 'importada' quando o save o completa. */
export function mudarTransferencia(t: Transferencia, quem: 'manual' | 'importada' = 'manual'): Promise<void> {
  return emTransacao(async () => {
    const { regras, atuais, novos } = await conferirMudanca(t)
    await abrirTemporada(t.temporadaId, t.data, quem)
    const marcado = await comMarcaDaVerba(t)
    await repos.transferencias.salvar(marcado)
    const lancamento = lancamentoDe(t)
    if (lancamento) await repos.lancamentos.salvar(lancamento)
    else await repos.lancamentos.remover(`lancamento:${t.id}`)

    const acontecimento = await repos.acontecimentos.obter(`transferencia:${t.id}`)
    if (acontecimento) await repos.acontecimentos.salvar({ ...acontecimento, data: t.data, dados: dadosDoAcontecimento(t) })

    const sobram = atuais.filter((a) => !regras.includes(a.regra))
    const refeitos = novos.map((n) => ({ ...n, criadoEm: atuais.find((a) => a.id === n.id)?.criadoEm ?? n.criadoEm }))
    const sumiram = atuais.filter((a) => regras.includes(a.regra) && !novos.some((n) => n.id === a.id))
    await removerAcontecimentos(new Set(sumiram.map((a) => a.id)))
    await repos.alertas.remover(sumiram.map((a) => a.id))
    await gravarAlertas([...sobram, ...refeitos].map((a) => ({ ...a, justificativa: t.justificativa })), t.nome)
  })
}

/** As regras que dependem de saber quem é o jogador. */
const DO_JOGADOR: RegraAlerta[] = ['veteranos', 'encaixe', 'vendaProtegida', 'emprestados']

/**
 * A importação completa um negócio digitado, que passa a saber quem é o jogador. O que o usuário escreveu fica.
 * Devolve quantos alertas novos apareceram.
 */
export function ligarTransferencia(id: string, proposta: Transferencia, opcoes: Opcoes = {}): Promise<number> {
  return emTransacao(async () => {
    const antes = await repos.transferencias.obter(id)
    if (!antes) throw new ErroTemporada('Este registro não existe mais. Recarregue a página.')
    const { jogadorId, jogadorChave, nome } = proposta
    const recebeValor = antes.valor === null && proposta.valor !== null && antes.tipo === proposta.tipo
    const depois: Transferencia = {
      ...antes, jogadorId, jogadorChave, nome, clube: antes.clube ?? proposta.clube, salario: antes.salario ?? proposta.salario,
      ...(recebeValor && { valor: proposta.valor }),
      ...((recebeValor || opcoes.provado) && { naVerbaDoSave: true }),
    }
    await repos.transferencias.salvar(depois)
    const lancamento = lancamentoDe(depois)
    if (lancamento) await repos.lancamentos.salvar(lancamento)
    const acontecimento = await repos.acontecimentos.obter(`transferencia:${id}`)
    if (acontecimento) await repos.acontecimentos.salvar({ ...acontecimento, dados: dadosDoAcontecimento(depois) })

    const regras: RegraAlerta[] = [
      ...(antes.jogadorChave === jogadorChave ? [] : DO_JOGADOR),
      ...(antes.salario === depois.salario ? [] : ['salario' as const]),
      ...(recebeValor ? ['saldo' as const] : []),
    ]
    const atuais = new Set((await repos.alertas.listar()).map((a) => a.id))
    const novos = (await alertasDaTransferencia(depois, opcoes)).filter((a) => regras.includes(a.regra) && !atuais.has(a.id))
    await gravarAlertas(novos, nome)
    return novos.length
  })
}

/** Apaga de vez um registro feito por engano, com o dinheiro, os alertas e os textos dele. */
export function apagarTransferencia(id: string): Promise<void> {
  return emTransacao(async () => {
    const negocio = await repos.transferencias.obter(id)
    if (!negocio) return
    await abrirTemporada(negocio.temporadaId, negocio.data, 'manual')
    const alertas = (await repos.alertas.listar({ arquivados: true })).filter((a) => a.transferenciaId === id)
    const lancamentos = (await repos.lancamentos.listar({ arquivados: true })).filter((l) => l.transferenciaId === id)
    await removerAcontecimentos(new Set([id, ...alertas.map((a) => a.id)]))
    await repos.alertas.remover(alertas.map((a) => a.id))
    await repos.lancamentos.remover(lancamentos.map((l) => l.id))
    await repos.transferencias.remover(id)
    await removerSeVazia(negocio.temporadaId)
  })
}

/** Lançamento digitado em Finanças; os de compra e venda das transferências entram sozinhos. */
export function salvarLancamento(l: NovoRegistro<Lancamento>): Promise<void> {
  return emTransacao(async () => {
    await abrirTemporada(l.temporadaId, l.data, l.entrada)
    await repos.lancamentos.salvar(l)
  })
}

export const removerLancamento = (id: string) => repos.lancamentos.remover(id)
