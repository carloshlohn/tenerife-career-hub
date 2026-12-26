// Busca de contratações: filtros sobre a base inteira, o que está ao alcance do clube e as sugestões para o time.
import type { Posicao } from '../contrato/arquivoSave'
import type { DadosJogador, Funcao, PesosPorFuncao, Tatica, Titulares } from '../dados/modelos'
import { atuaNaPosicao, FOLGA_DO_RESERVA, IDADE_DO_SUCESSOR, observar, type Vaga } from './diretor'
import { encaixe, explicar, idade, rotuloPotencial } from './encaixe'
import { POSICAO } from './formacoes'
import { funcaoDe } from './perfis'

const TENERIFE = 260
/** Abaixo disso o encaixe é pouco confiável e o jogador não é sugerido. */
export const CONFIANCA_MINIMA = 80
/** Um reforço de 30 anos ou mais conta contra a filosofia do clube. */
const IDADE_DO_REFORCO = 29
const MINIMO_DE_NECESSIDADES = 3

export interface Contexto {
  /** Data da carreira, AAAA-MM-DD. */
  hoje: string
  elencoIds: ReadonlySet<number>
  pesos: PesosPorFuncao
}

/** Tetos do que o clube consegue, tirados do próprio elenco. `null` não limita. */
export interface Alcance {
  /** Por semana. */
  salario: number | null
  overall: number | null
  /** Vale até os 24 anos, enquanto o potencial é margem. */
  potencial: number | null
}

export interface Filtro {
  nome: string
  posicao: Posicao | null
  idadeMin: number | null
  idadeMax: number | null
  overallMin: number | null
  /** Só passa quem ainda pode crescer (até 24 anos). */
  potencialMin: number | null
  /** Não elimina: marca `salarioAcima`. */
  salarioMax: number | null
  clausulaMax: number | null
  /** Quem está livre sempre passa. */
  contratoAteMax: number | null
  nacionalidadeId: number | null
  liga: string | null
  /** Tem todos. */
  playstyles: string[]
  soLivres: boolean
  /** Só passa quem fica acima disto, com encaixe confiável. */
  encaixeMin: number | null
  /** Esconde quem passa dos tetos e quem está emprestado. */
  alcance: Alcance | null
}

export const FILTRO_VAZIO: Filtro = {
  nome: '', posicao: null, idadeMin: null, idadeMax: null, overallMin: null, potencialMin: null, salarioMax: null,
  clausulaMax: null, contratoAteMax: null, nacionalidadeId: null, liga: null, playstyles: [], soLivres: false,
  encaixeMin: null, alcance: null,
}

export interface Resultado {
  jogador: DadosJogador
  /** A posição avaliada: a do filtro ou a principal do jogador. */
  posicao: Posicao | null
  nota: number | null
  confianca: number
  /** Encaixe menos o da referência, quando os dois são conhecidos. */
  diferenca: number | null
  idade: number | null
  salarioAcima: boolean
}

/** Quantos o alcance escondeu, cada um contado uma vez. */
export interface Escondidos {
  emprestado: number
  salario: number
  nivel: number
}

/** A maioria dos nomes não tem acento e pula a parte cara. */
export const semAcento = (texto: string) =>
  (/[^\x20-\x7e]/.test(texto) ? texto.normalize('NFD').replace(/\p{M}/gu, '') : texto).toLowerCase().trim()
export const nomeDe = (j: DadosJogador) => j.nome ?? `Jogador ${j.id}`
/** Sem clube e sem dono. A base do Tenerife tem o clube "Academia". */
export const estaLivre = (j: DadosJogador) => j.clube === null && j.clubeId === null && j.donoId === null

/** O contrato termina em até doze meses. O save só traz o ano; vale 30 de junho, como no diretor. */
export function contratoNoFim(j: DadosJogador, hoje: string): boolean {
  return !estaLivre(j) && j.contratoAte !== null && `${j.contratoAte}-06-30` <= `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`
}

// Tirar acentos de 22 mil nomes a cada tecla custaria mais que o resto da busca.
const nomesSimples = new WeakMap<DadosJogador, string>()
function nomeSimples(j: DadosJogador): string {
  let nome = nomesSimples.get(j)
  if (nome === undefined) nomesSimples.set(j, (nome = semAcento(nomeDe(j))))
  return nome
}

/** Quem pode ser contratado: fica fora o futebol feminino, o aposentado, a base e quem já é do clube. */
const contratavel = (j: DadosJogador, { elencoIds }: Contexto) =>
  j.genero !== 'F' && !j.aposentado && j.clube !== 'Academia' && j.clubeId !== TENERIFE && j.donoId !== TENERIFE &&
  !elencoIds.has(j.id)

const abaixo = (valor: number | null, minimo: number | null) => minimo !== null && (valor === null || valor < minimo)
const acima = (valor: number | null, maximo: number | null) => maximo !== null && (valor === null || valor > maximo)

function foraDoAlcance(j: DadosJogador, alcance: Alcance, hoje: string): keyof Escondidos | null {
  if (j.donoId !== null) return 'emprestado'
  if (alcance.salario !== null && j.salario !== null && j.salario > alcance.salario) return 'salario'
  if (alcance.overall !== null && j.overall > alcance.overall) return 'nivel'
  const promessa = alcance.potencial !== null && j.potencial !== null && j.potencial > alcance.potencial
  return promessa && rotuloPotencial(j, hoje) === 'margem' ? 'nivel' : null
}

/** `referencia` é com quem cada um é comparado, na posição do filtro. Sem posição no filtro, não há comparação. */
export function buscar(
  base: DadosJogador[],
  filtro: Filtro,
  referencia: DadosJogador | null,
  ctx: Contexto,
): { resultados: Resultado[]; escondidos: Escondidos } {
  const { hoje, pesos } = ctx
  const nome = semAcento(filtro.nome)
  const notaDaReferencia = referencia && filtro.posicao ? encaixe(referencia, funcaoDe(filtro.posicao), pesos).nota : null
  const resultados: Resultado[] = []
  const escondidos: Escondidos = { emprestado: 0, salario: 0, nivel: 0 }

  for (const j of base) {
    if (!contratavel(j, ctx)) continue
    if (filtro.posicao && !atuaNaPosicao(j, filtro.posicao)) continue
    if (nome && !nomeSimples(j).includes(nome)) continue
    if (abaixo(j.overall, filtro.overallMin) || acima(j.clausula, filtro.clausulaMax)) continue
    if (!estaLivre(j) && (filtro.soLivres || acima(j.contratoAte, filtro.contratoAteMax))) continue
    if (filtro.nacionalidadeId !== null && j.nacionalidadeId !== filtro.nacionalidadeId) continue
    if (filtro.liga !== null && j.liga !== filtro.liga) continue
    if (!filtro.playstyles.every((p) => j.playstyles.includes(p) || j.playstylesPlus.includes(p))) continue
    const anos = idade(j, hoje)
    if (abaixo(anos, filtro.idadeMin) || acima(anos, filtro.idadeMax)) continue
    if (filtro.potencialMin !== null && (rotuloPotencial(j, hoje) !== 'margem' || j.potencial! < filtro.potencialMin)) continue
    const posicao = filtro.posicao ?? j.posicoes[0] ?? null
    const { nota, confianca } = posicao ? encaixe(j, funcaoDe(posicao), pesos) : { nota: null, confianca: 0 }
    if (filtro.encaixeMin !== null && (nota === null || nota <= filtro.encaixeMin || confianca < CONFIANCA_MINIMA)) continue

    const motivoDeEsconder = filtro.alcance && foraDoAlcance(j, filtro.alcance, hoje)
    if (motivoDeEsconder) {
      escondidos[motivoDeEsconder]++
      continue
    }
    resultados.push({
      jogador: j,
      posicao,
      nota,
      confianca,
      diferenca: nota === null || notaDaReferencia === null ? null : nota - notaDaReferencia,
      idade: anos,
      salarioAcima: filtro.salarioMax !== null && j.salario !== null && j.salario > filtro.salarioMax,
    })
  }
  return { resultados, escondidos }
}

const maior = (valores: (number | null)[]) => {
  const conhecidos = valores.filter((v) => v !== null)
  return conhecidos.length > 0 ? Math.max(...conhecidos) : null
}

/**
 * O que o clube consegue hoje: ninguém que ganhe mais que o mais bem pago ou que a verba semanal (com o salário
 * de quem sairia; sem a verba, não há limite de salário), nem melhor ou mais promissor que o melhor do elenco. Os tetos sobem junto com o time.
 */
export function alcanceDo(
  elenco: DadosJogador[],
  hoje: string,
  verbaSemanal: number | null,
  salarioDeQuemSai: number | null,
): Alcance {
  return {
    salario:
      verbaSemanal === null ? null
      : Math.min(verbaSemanal + (salarioDeQuemSai ?? 0), maior(elenco.map((j) => j.salario)) ?? Infinity),
    overall: maior(elenco.map((j) => j.overall)),
    potencial: maior(elenco.filter((j) => rotuloPotencial(j, hoje) === 'margem').map((j) => j.potencial)),
  }
}

/** Com quem comparar: o titular de menor encaixe na posição ou, se a formação não a usa, o melhor do elenco nela. */
export function referenciaDe(
  posicao: Posicao,
  elenco: DadosJogador[],
  titulares: Titulares,
  vagas: Vaga[],
  pesos: PesosPorFuncao,
): { jogador: DadosJogador; titular: boolean } | null {
  const comNota = (lista: DadosJogador[]) =>
    lista
      .map((jogador) => ({ jogador, nota: encaixe(jogador, funcaoDe(posicao), pesos).nota ?? -1 }))
      .sort((a, b) => a.nota - b.nota)
  const donos = vagas.filter((v) => v.posicao === posicao).map((v) => titulares[v.chave])
  const titular = comNota(elenco.filter((j) => donos.includes(j.id)))[0]
  if (titular) return { jogador: titular.jogador, titular: true }
  const melhor = comNota(elenco.filter((j) => atuaNaPosicao(j, posicao))).at(-1)
  return melhor ? { jogador: melhor.jogador, titular: false } : null
}

export interface Necessidade {
  tipo: 'profundidade' | 'sucessao' | 'encaixe'
  posicao: Posicao
  /** A frase do diretor, com os dados. */
  motivo: string
  /** Titular com quem comparar. */
  referencia: DadosJogador | null
  /** O encaixe de um sugerido precisa passar disto. */
  minimo: number | null
  idadeMax: number
}

/** O que o diretor aponta e uma contratação resolve. Com menos de três, completa com as posições de menor encaixe. */
export function necessidades(elenco: DadosJogador[], titulares: Titulares, vagas: Vaga[], ctx: Contexto): Necessidade[] {
  const { hoje, pesos } = ctx
  const notaDe = (j: DadosJogador, posicao: Posicao) => encaixe(j, funcaoDe(posicao), pesos).nota
  const porId = new Map(elenco.map((j) => [j.id, j]))
  const titularDe = (chave: string) => porId.get(titulares[chave] ?? NaN) ?? null
  const nomeDaPosicao = (posicao: Posicao) => POSICAO[posicao].nome.toLowerCase()

  const lista: Necessidade[] = []
  const cobertas = new Set<string>()
  // Sucessão primeiro: um titular veterano sem reserva também é falta de opções, e o sucessor resolve as duas.
  const observacoes = observar(elenco, { titulares } as Tatica, hoje, vagas, pesos).flatMap((o) => (o.tipo === 'contrato' ? [] : [o]))
  const URGENCIA = { sucessao: 0, profundidade: 1, encaixe: 2 }
  for (const o of observacoes.sort((a, b) => URGENCIA[a.tipo] - URGENCIA[b.tipo])) {
    const daPosicao = vagas.filter((v) => nomeDaPosicao(v.posicao) === o.dados.posicao)
    const vaga = daPosicao.find((v) => titulares[v.chave] === o.jogadorIds[0]) ?? daPosicao[0]
    if (!vaga || cobertas.has(vaga.chave)) continue
    cobertas.add(vaga.chave)
    const referencia = titularDe(vaga.chave)
    const nota = referencia && notaDe(referencia, vaga.posicao)
    lista.push({
      tipo: o.tipo,
      posicao: vaga.posicao,
      motivo: o.mensagem,
      referencia,
      // Para suceder ou fazer sombra ao titular, basta chegar perto dele; para melhorar a posição, é preciso passá-lo.
      minimo: nota === null || o.tipo === 'encaixe' ? nota : nota - FOLGA_DO_RESERVA,
      idadeMax: o.tipo === 'sucessao' ? IDADE_DO_SUCESSOR : IDADE_DO_REFORCO,
    })
  }

  const fracas = vagas
    .flatMap((vaga) => {
      const titular = titularDe(vaga.chave)
      const nota = titular && notaDe(titular, vaga.posicao)
      return titular && nota !== null && !cobertas.has(vaga.chave) ? [{ vaga, titular, nota }] : []
    })
    .sort((a, b) => a.nota - b.nota)
  for (const { vaga, titular, nota } of fracas) {
    if (lista.length >= MINIMO_DE_NECESSIDADES) break
    if (lista.some((n) => n.posicao === vaga.posicao)) continue
    lista.push({
      tipo: 'encaixe',
      posicao: vaga.posicao,
      motivo: `${nomeDe(titular)} tem um dos menores encaixes entre os titulares, como ${nomeDaPosicao(vaga.posicao)}: ${umaCasa(nota)}.`,
      referencia: titular,
      minimo: nota,
      idadeMax: IDADE_DO_REFORCO,
    })
  }
  return lista
}

/** Por que este nome foi escolhido entre os que servem. `alternativa` ocupa a vaga de um caminho sem ninguém. */
export type Caminho = 'encaixe' | 'contrato' | 'futuro' | 'alternativa'
export type Sugestao = Resultado & { caminho: Caminho }

/**
 * Até três nomes que resolvem a necessidade, por caminhos diferentes: o maior encaixe, o melhor entre os livres e
 * os de contrato no fim, e o de maior potencial que ainda pode crescer. Caminho sem ninguém vira uma alternativa.
 */
export function sugerir(
  base: DadosJogador[],
  { posicao, referencia, minimo, idadeMax }: Necessidade,
  alcance: Alcance | null,
  ctx: Contexto,
  jaSugeridos: ReadonlySet<number> = new Set(),
): { sugestoes: Sugestao[]; total: number; escondidos: Escondidos } {
  const filtro = { ...FILTRO_VAZIO, posicao, idadeMax, encaixeMin: minimo ?? 0, alcance }
  const { resultados, escondidos } = buscar(base, filtro, referencia, ctx)
  const servem = resultados
    .sort((a, b) => b.nota! - a.nota!)
  const disponiveis = servem.filter((r) => !jaSugeridos.has(r.jogador.id))
  const sugestoes: Sugestao[] = []
  const pegar = (caminho: Caminho, lista: Resultado[]) => {
    const achado = lista.find((r) => !sugestoes.some((s) => s.jogador.id === r.jogador.id))
    if (achado) sugestoes.push({ ...achado, caminho })
  }
  pegar('encaixe', disponiveis)
  pegar('contrato', disponiveis.filter((r) => estaLivre(r.jogador) || contratoNoFim(r.jogador, ctx.hoje)))
  pegar(
    'futuro',
    disponiveis
      .filter((r) => rotuloPotencial(r.jogador, ctx.hoje) === 'margem' && r.jogador.potencial! > r.jogador.overall)
      .sort((a, b) => b.jogador.potencial! - a.jogador.potencial! || b.nota! - a.nota!),
  )
  while (sugestoes.length < Math.min(3, disponiveis.length)) pegar('alternativa', disponiveis)
  return { sugestoes, total: servem.length, escondidos }
}

export const umaCasa = (valor: number) => valor.toFixed(1).replace('.', ',')
export const comSinal = (valor: number | string) => String(valor).replace(/^-/, '−').replace(/^(?=[1-9]|0,[1-9])/, '+')

/** O que se ganha e o que se perde contra a referência, em uma frase. */
export function motivo({ jogador, posicao }: Resultado, referencia: DadosJogador | null, pesos: PesosPorFuncao): string {
  if (!referencia || !posicao) return 'Não há titular na posição para comparar.'
  const { vantagens, perda, frase } = explicar(jogador, referencia, funcaoDe(posicao), pesos)
  const item = (d: { nome: string; diferenca: number }) => `${d.nome} (${comSinal(d.diferenca)})`
  const partes = [
    vantagens.length > 0 && `ganha em ${vantagens.map(item).join(' e ')}`,
    perda && `perde em ${item(perda)}`,
  ].filter(Boolean)
  if (partes.length === 0) return frase
  const texto = partes.join('; ')
  return `${texto[0]!.toUpperCase()}${texto.slice(1)}.`
}

/** PlayStyles que ajudam na função. São motivo, não somam pontos. Nomes como vêm do save. */
const PLAYSTYLES_UTEIS: Record<Funcao, string[]> = {
  goleiro: ['Far Reach', 'Footwork', 'Cross Claimer', 'Rush Out', 'Deflector', 'Far Throw'],
  zagueiro: ['Anticipate', 'Intercept', 'Block', 'Jockey', 'Aerial Fortress', 'Bruiser', 'Slide Tackle'],
  lateral: ['Whipped Pass', 'Rapid', 'Quick Step', 'Relentless', 'Jockey', 'Intercept', 'Anticipate'],
  volante: ['Intercept', 'Anticipate', 'Block', 'Relentless', 'Bruiser', 'Long Ball Pass'],
  meiaCentral: ['Incisive Pass', 'Pinged Pass', 'Long Ball Pass', 'Tiki Taka', 'Press Proven', 'Relentless', 'Intercept'],
  meiaAberto: ['Rapid', 'Quick Step', 'Whipped Pass', 'Technical', 'Trickster', 'Relentless'],
  meiaOfensivo: ['Incisive Pass', 'Tiki Taka', 'Inventive', 'Technical', 'Finesse Shot', 'First Touch'],
  atacante: ['Finesse Shot', 'Low Driven Shot', 'Power Shot', 'Precision Header', 'Quick Step', 'Rapid', 'Acrobatic'],
}

export function playstylesUteis(j: DadosJogador, posicao: Posicao | null): string[] {
  const uteis = posicao ? PLAYSTYLES_UTEIS[funcaoDe(posicao)] : []
  return uteis.filter((p) => j.playstyles.includes(p) || j.playstylesPlus.includes(p))
}

/** Pelo nome, sem acento: quem começa com o termo vem antes, e depois o maior overall. */
export function procurarPorNome(jogadores: DadosJogador[], termo: string, limite = 8): DadosJogador[] {
  const alvo = semAcento(termo)
  if (alvo.length < 2) return []
  return jogadores
    .filter((j) => nomeSimples(j).includes(alvo))
    .sort((a, b) => Number(nomeSimples(b).startsWith(alvo)) - Number(nomeSimples(a).startsWith(alvo)) || b.overall - a.overall)
    .slice(0, limite)
}
