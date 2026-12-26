// Compara o save com o que está guardado, sem gravar nada. A gravação (aplicar.ts) refaz esta mesma conta.
import { AREAS_DO_SAVE, type AreaDoSave, type JogadorSave, type NegocioDoSave } from '../contrato/arquivoSave'
import {
  chaveJogador,
  novoRegistro,
  type Base,
  type Classificacao,
  type DadosJogador,
  type Foto,
  type Importacao,
  type Jogador,
  type Lancamento,
  type Observado,
  type Partida,
  type Temporada,
  type Transferencia,
} from '../dados/modelos'
import { chaveDaJanela, inicioDaTemporada, janelaDe, janelasEntre, nomeDaTemporadaEm } from '../dominio/calendario'
import { registrosParecidos } from '../dominio/negocios'
import type { lerArquivo } from './lerArquivo'
import { unirPartidas, type Uniao } from './unirPartidas'

const TENERIFE = 260
export const VERBAS = ['verba', 'verbaInicial', 'verbaSalarial'] as const

export type ArquivoLido = Awaited<ReturnType<typeof lerArquivo>>

/** O que está guardado, sem os arquivados. */
export interface EstadoCarreira {
  /** A de data de carreira mais nova. */
  ultimaImportacao: Importacao | null
  importacoes: Importacao[]
  /** Só precisam vir quando o save é anterior à última importação. */
  fotos: Foto[]
  classificacoes: Classificacao[]
  temporadas: Temporada[]
  jogadores: Jogador[]
  observados: Observado[]
  transferencias: Transferencia[]
  lancamentos: Lancamento[]
  partidas: Partida[]
  /** A base da importação anterior, que diz de onde veio quem chega. */
  baseAnterior: Pick<Base, 'dataCarreira' | 'jogadores' | 'nomesAntigos'> | null
  /** `id` da versão de sliders em uso, gravada nas partidas novas. */
  sliderVersaoId: string | null
}

export interface Mudanca {
  id: number
  /** Nome do campo ou do atributo. */
  campo: string
  antes: unknown
  depois: unknown
}

export type MotivoMovimento = 'voltaDeEmprestimo' | 'fimDeEmprestimo' | 'base' | 'foraDoJogo'

export interface Movimento {
  id: number
  jogadorChave: string
  jogador: DadosJogador
  /** Por que a mudança não é uma transferência; null quando pode ser uma. */
  motivo: MotivoMovimento | null
}

export interface Ligacao {
  id: string
  nome: string
  certa: boolean
}

/**
 * A ligação que cada proposta aceita usa. Um registro só é completado uma vez: a segunda proposta aceita para
 * ele vira um registro novo.
 */
export function ligacoesValendo(
  propostas: Transferencia[], ligacoes: Record<string, Ligacao>, aceitas: ReadonlySet<string>,
): Record<string, Ligacao> {
  const donos = new Map<string, string>()
  for (const p of propostas) {
    const l = ligacoes[p.id]
    if (l && aceitas.has(p.id) && !donos.has(l.id)) donos.set(l.id, p.id)
  }
  return Object.fromEntries(
    Object.entries(ligacoes).filter(([proposta, l]) => (donos.get(l.id) ?? proposta) === proposta),
  )
}

/** Liga cada proposta ao negócio digitado que ela parece repetir. `nomesDe` traz os outros nomes do jogador dela. */
function ligar(
  propostas: Transferencia[], registradas: Transferencia[], nomesDe: ReadonlyMap<string, string[]>,
): Record<string, Ligacao> {
  const achados = propostas.map((p) => {
    const outros = (chave: string | undefined) => (chave === p.jogadorChave ? (nomesDe.get(p.id) ?? []) : [])
    const parecidos = registrosParecidos(p, registradas, outros).filter(({ t }) => t.entrada === 'manual')
    // Havendo um nome que bate, o que só divide o sobrenome nem entra na conta.
    const certos = parecidos.filter((x) => x.certo)
    return { p, parecidos: certos.length > 0 ? certos : parecidos }
  })
  const vezes = new Map<string, number>()
  for (const { parecidos } of achados) for (const { t } of parecidos) vezes.set(t.id, (vezes.get(t.id) ?? 0) + 1)
  return Object.fromEntries(
    achados.flatMap(({ p, parecidos }) => {
      const [primeiro] = parecidos
      if (!primeiro) return []
      const { t, certo } = primeiro
      const certa = certo && parecidos.length === 1 && vezes.get(t.id) === 1
      return [[p.id, { id: t.id, nome: t.nome ?? 'um jogador', certa }]]
    }),
  )
}

export interface Previa {
  arquivo: ArquivoLido
  /** Importação que estava valendo quando a prévia foi feita. */
  baseadaEm: string | null
  primeira: boolean
  /** O save é anterior à última importação. */
  saveAntigo: boolean
  /** O mesmo save da última importação, talvez lido de novo só com outros nomes. */
  repetida: boolean
  /** Repetida, mas traz verbas que a importação guardada não tem. */
  completaVerbas: boolean
  /** O que este save traz e a importação dele, já guardada, não tinha. */
  acrescenta: AreaDoSave[]
  /** Compras e vendas já registradas que recebem o valor, a data ou o clube que o save informa. */
  negociosCompletos: { antes: Transferencia; depois: Transferencia }[]
  /** Quantos jogadores ganham ou mudam de nome, fora os corrigidos pelo usuário. */
  nomes: { total: number; elenco: number }
  mudancas: Mudanca[]
  chegadas: Movimento[]
  saidas: Movimento[]
  propostas: Transferencia[]
  /** Por `id` de proposta: o negócio digitado que ela parece ser, e que aceitar completa. Sem `certa`, há dúvida. */
  ligacoes: Record<string, Ligacao>
  /** Ao voltar a um save antigo: o que mudou desde a importação mais nova que não é arquivada. */
  propostasDaVolta: Transferencia[]
  /** Nome das temporadas que ficam para trás agora sem um save do fim delas. */
  temporadasSemFim: string[]
  partidas: Uniao
  /** Registros de depois do save, que podem ser arquivados. `lancamentos`: só os que não são de uma transferência. */
  posteriores: { partidas: number; transferencias: number; lancamentos: number }
  /** Jogos da liga que a tabela conta e o site não tem. */
  jogosFaltando: number
  /** Quem pode ter números incompletos na temporada. */
  notasPodemFaltar: number[]
  /** Jogos do save já guardados que este save, na mesma época, não traz. */
  partidasAusentes: number
  /** Cadastrados à mão que continuam no elenco. */
  manuaisNoElenco: number
}

export interface Escolhas {
  /** `id` das propostas a registrar, de `propostas` ou de `propostasDaVolta`. */
  transferenciasAceitas: string[]
  /** Só com save antigo: esconder o que veio depois. Falso: usar o save só para completar o histórico. */
  arquivarPosteriores: boolean
}

export const chaveDe = (j: DadosJogador) => chaveJogador(j.id, j.nascimento)
export const nomeDoJogador = (j: DadosJogador, nomeCorrigido?: string | null) => nomeCorrigido ?? j.nome ?? `Jogador ${j.id}`

/** Os dados novos, mantendo o nome conhecido quando o leitor não achou os nomes. */
export const comNome = (novo: JogadorSave, antes: DadosJogador | undefined): JogadorSave =>
  novo.nome === null && antes?.nome ? { ...novo, nome: antes.nome } : novo

/** Descobre a chave do dono de um ID: primeiro no save; se ele saiu do jogo, no que está guardado. */
export function donoDoId(jogadores: JogadorSave[], guardados: Jogador[]): (id: number) => string {
  const noSave = new Map(jogadores.map((j) => [j.id, j]))
  const antigos = new Map(guardados.map((j) => [j.jogadorId, j.id]))
  return (id) => {
    const j = noSave.get(id)
    return j ? chaveDe(j) : (antigos.get(id) ?? chaveJogador(id, null))
  }
}

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** O nome fica fora: ele muda com o leitor, não com o jogo, e a prévia o conta à parte. */
function mudancasDe(antes: DadosJogador, depois: DadosJogador): Mudanca[] {
  const { id } = depois
  const campos = (Object.keys(depois) as (keyof DadosJogador)[]).filter((c) => c !== 'id' && c !== 'nome' && c !== 'atributos')
  return [
    ...campos.map((c) => ({ id, campo: c as string, antes: antes[c], depois: depois[c] })),
    ...(Object.keys(depois.atributos) as (keyof DadosJogador['atributos'])[]).map((a) => ({
      id, campo: a as string, antes: antes.atributos[a], depois: depois.atributos[a],
    })),
  ].filter((m) => !igual(m.antes, m.depois))
}

/** Se, fora os nomes, os jogadores são os mesmos, com os mesmos dados. */
function mesmosJogadores(antes: JogadorSave[], depois: JogadorSave[]): boolean {
  const porId = new Map(antes.map((j) => [j.id, j]))
  return antes.length === depois.length && depois.every((j) => {
    const antigo = porId.get(j.id)
    return antigo !== undefined && mudancasDe(antigo, j).length === 0
  })
}

type Vinculo = 'nosso' | 'recebido' | 'cedido' | 'fora'

function vinculoDe(j: DadosJogador | undefined, noElenco: boolean): Vinculo {
  if (noElenco) return !j || j.donoId === null || j.donoId === TENERIFE ? 'nosso' : 'recebido'
  return j?.donoId === TENERIFE ? 'cedido' : 'fora'
}

type Negocio = Pick<Transferencia, 'sentido' | 'tipo' | 'clube'>

/** O negócio que explica a passagem de um vínculo ao outro, ou o motivo de não haver um. */
function negocioDe(
  de: Vinculo,
  para: Vinculo,
  antes: DadosJogador,
  depois: DadosJogador,
  hoje: string,
  nomeDoClube: (id: number | null) => string | null,
): Negocio | MotivoMovimento | null {
  const semContrato = antes.contratoAte !== null && `${antes.contratoAte}-06-30` < hoje
  const saida: Negocio = {
    sentido: 'saida', tipo: depois.clube === null || semContrato ? 'livre' : 'venda', clube: depois.clube,
  }
  if (de === 'cedido') return para === 'fora' ? saida : 'voltaDeEmprestimo'
  if (de === 'recebido' && (para === 'fora' || para === 'cedido')) return 'fimDeEmprestimo'
  if (de === 'recebido') return { sentido: 'entrada', tipo: 'compra', clube: nomeDoClube(antes.donoId) }
  if (de === 'nosso') {
    if (para === 'cedido') return { sentido: 'saida', tipo: 'emprestimo', clube: depois.clube }
    return para === 'recebido' ? { sentido: 'saida', tipo: 'venda', clube: nomeDoClube(depois.donoId) } : saida
  }
  if (para === 'recebido') return { sentido: 'entrada', tipo: 'emprestimo', clube: nomeDoClube(depois.donoId) }
  if (para === 'nosso') {
    return { sentido: 'entrada', tipo: antes.clube === null || semContrato ? 'livre' : 'compra', clube: antes.clube || null }
  }
  return null
}

const semAcento = (nome: string) => nome.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()

const porDataDeRegistro = (a: Transferencia, b: Transferencia) =>
  a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm)

export const porDataDaCarreira = (a: Importacao, b: Importacao) =>
  a.dataCarreira.localeCompare(b.dataCarreira) || a.criadoEm.localeCompare(b.criadoEm)

/**
 * Ao voltar para o save: diz se um jogo, um negócio ou um lançamento digitado veio depois dele. Os formulários
 * sugerem a data do último save, então o digitado na mesma data vale pela hora do registro: depois da primeira
 * importação deste save (ou, se ele não foi importado, de outro da mesma data), ele aconteceu depois. A exceção é
 * o negócio que o usuário marcou como já contado naquele save.
 */
export function veioDepoisDe(importacoes: Importacao[], data: string, sha256: string) {
  const emOrdem = [...importacoes].sort((a, b) => a.criadoEm.localeCompare(b.criadoEm))
  const deste = emOrdem.find((i) => i.sha256 === sha256) ?? emOrdem.find((i) => i.dataCarreira === data)
  const seguinte = deste && emOrdem.find((i) => i.criadoEm > deste.criadoEm)
  return (r: { data: string | null; entrada: string; criadoEm: string; naVerbaDoSave?: boolean }): boolean => {
    if (r.data === null || r.data !== data) return r.data !== null && r.data > data
    if (r.entrada !== 'manual' || !deste || r.criadoEm <= deste.criadoEm) return false
    return !(r.naVerbaDoSave && (!seguinte || r.criadoEm < seguinte.criadoEm))
  }
}

/**
 * A carreira como estava na importação mais nova até a data. O elenco vem das fotos dela. De quem não tem foto só
 * se sabe que estava fora: os dados guardados são de depois, então a origem fica desconhecida (clube vazio).
 */
function comoEstava(atual: EstadoCarreira, data: string, depois: ReturnType<typeof veioDepoisDe>): EstadoCarreira | null {
  const ultimaImportacao = atual.importacoes.filter((i) => i.dataCarreira <= data).sort(porDataDaCarreira).at(-1)
  if (!ultimaImportacao) return null
  const transferencias = atual.transferencias.filter((t) => !depois(t))
  const fotos = new Map(
    atual.fotos.filter((f) => f.data === ultimaImportacao.dataCarreira).map((f) => [f.jogadorChave, f.jogador]),
  )
  // O save daquela data diz quem estava cedido; os registros cobrem o que veio depois dele.
  const emprestados = new Set<string | undefined>(ultimaImportacao.cedidos)
  for (const t of [...transferencias].sort(porDataDeRegistro)) {
    if (t.sentido === 'saida' && t.tipo === 'emprestimo') emprestados.add(t.jogadorChave)
    else emprestados.delete(t.jogadorChave)
  }
  const deFora = <T extends DadosJogador>(j: T): T => ({
    ...j, clubeId: null, clube: '', contratoAte: null, donoId: emprestados.has(chaveDe(j)) ? TENERIFE : null,
  })
  return {
    ...atual,
    ultimaImportacao,
    transferencias,
    jogadores: atual.jogadores.map((j) => {
      const foto = fotos.get(j.id)
      return j.jogadorId < 0 ? j : { ...j, jogador: foto ?? deFora(j.jogador), noElenco: foto?.clubeId === TENERIFE }
    }),
    baseAnterior: atual.baseAnterior && {
      ...atual.baseAnterior, jogadores: atual.baseAnterior.jogadores.map((j) => fotos.get(chaveDe(j)) ?? deFora(j)),
    },
  }
}

/** Transferências entre a importação que sobrevive à volta e o save, com os detalhes do registro que será arquivado. */
function propostasAoVoltar(atual: EstadoCarreira, arquivo: ArquivoLido): Transferencia[] {
  const data = arquivo.dados.dataCarreira
  const depois = veioDepoisDe(atual.importacoes, data, arquivo.cabecalho.sha256)
  const antes = comoEstava(atual, data, depois)
  if (!antes) return []
  const arquivadas = atual.transferencias.filter(depois).sort(porDataDeRegistro)
  return comparar(antes, arquivo).propostas.map((p) => {
    const mesma = arquivadas.find(
      (t) =>
        t.jogadorChave === p.jogadorChave &&
        t.sentido === p.sentido &&
        (t.tipo === 'emprestimo') === (p.tipo === 'emprestimo') &&
        (p.clube === null || t.clube === null || t.clube === p.clube),
    )
    if (!mesma) return p
    return {
      ...p,
      tipo: mesma.tipo,
      clube: p.clube ?? mesma.clube,
      valor: mesma.valor,
      salario: mesma.salario ?? p.salario,
      justificativa: mesma.justificativa,
    }
  })
}

/**
 * Se a temporada, já encerrada no calendário, ficou sem um save do fim dela: a última tabela não tem todos os
 * jogos da liga ou, sem tabela, a última importação é anterior a junho. Sem importação nenhuma, os dados são
 * digitados e nada falta. Jogos depois da liga (playoffs, finais) não dá para saber.
 */
export function faltaOFim(
  temporada: Temporada, { importacoes, classificacoes }: Pick<EstadoCarreira, 'importacoes' | 'classificacoes'>,
): boolean {
  const daqui = (r: { temporadaId: string }) => r.temporadaId === temporada.id
  const ultima = importacoes.filter(daqui).sort(porDataDaCarreira).at(-1)
  if (!ultima) return false
  const tabela = classificacoes.filter(daqui).sort((a, b) => a.data.localeCompare(b.data)).at(-1)
  const jogos = tabela?.linhas.find((l) => l.clubeId === TENERIFE)?.jogos
  if (tabela && jogos !== undefined) return jogos < 2 * (tabela.linhas.length - 1)
  return ultima.dataCarreira < `${Number(temporada.inicio.slice(0, 4)) + 1}-06-01`
}

/** A importação já guardada deste mesmo save, que uma nova leitura só completa. */
export function importacaoDesteSave(atual: EstadoCarreira, { dados, cabecalho }: ArquivoLido, repetida: boolean): Importacao | null {
  if (repetida) return atual.ultimaImportacao
  const daData = atual.importacoes.filter((i) => i.dataCarreira === dados.dataCarreira).sort(porDataDaCarreira)
  if (!atual.ultimaImportacao || dados.dataCarreira >= atual.ultimaImportacao.dataCarreira) return null
  return daData.find((i) => i.sha256 === cabecalho.sha256) ??
    daData.findLast((i) => VERBAS.every((v) => i[v] == null || i[v] === dados[v])) ?? null
}

const sentidoDe = (n: NegocioDoSave): Transferencia['sentido'] => (n.tipo === 'venda' ? 'saida' : 'entrada')
const mesmoNegocio = (a: NegocioDoSave, b: NegocioDoSave) => a.id === b.id && a.tipo === b.tipo && a.clubeId === b.clubeId

/** O registro de que o negócio do save fala: o último do jogador naquele sentido, da mesma temporada em diante. */
function registroDo(n: NegocioDoSave, jogadorChave: string, registradas: Transferencia[]): Transferencia | undefined {
  return registradas
    .filter((t) =>
      t.sentido === sentidoDe(n) && t.tipo !== 'emprestimo' &&
      (t.jogadorChave ? t.jogadorChave === jogadorChave : t.jogadorId === n.id) &&
      (n.data === null || t.data >= n.data || inicioDaTemporada(t.data) === inicioDaTemporada(n.data)))
    .sort(porDataDeRegistro)
    .at(-1)
}

/**
 * Só o que falta: o que já está guardado, escrito à mão ou trazido por outro save, vence. A data entra quando a do
 * registro é a do save que o descobriu, porque essa não é a do negócio.
 */
function completarRegistro(t: Transferencia, n: NegocioDoSave, datasDosSaves: ReadonlySet<string>): Transferencia {
  if (t.tipo !== 'compra' && t.tipo !== 'venda') return t
  const descoberta = t.entrada === 'importada' && datasDosSaves.has(t.data)
  const data = descoberta && n.data !== null && n.data < t.data ? n.data : t.data
  return {
    ...t, valor: t.valor ?? n.valor, clube: t.clube ?? n.clube, data,
    ...(data !== t.data && { janela: janelaDe(data) }),
    salario: t.sentido === 'entrada' ? (t.salario ?? n.salarioNovo) : t.salario,
    // Lançado nas contas do save, a verba dele já o conta, mesmo que o registro diga outra coisa.
    ...(t.entrada === 'manual' && !t.naVerbaDoSave && n.valor !== null && { naVerbaDoSave: true }),
  }
}

const semFimAoChegarEm = (atual: EstadoCarreira, hoje: string) =>
  atual.temporadas
    .filter((t) => inicioDaTemporada(t.inicio) < inicioDaTemporada(hoje) && !t.fimNaoImportado && faltaOFim(t, atual))
    .map((t) => nomeDaTemporadaEm(t.inicio))
    .sort()

export function comparar(atual: EstadoCarreira, arquivo: ArquivoLido): Previa {
  const { dados, jogadores: doSave, cabecalho } = arquivo
  const hoje = dados.dataCarreira
  const { ultimaImportacao: ultima, baseAnterior } = atual
  const primeira = ultima === null
  const saveAntigo = ultima !== null && hoje < ultima.dataCarreira

  const noSave = new Map(doSave.map((j) => [j.id, j]))
  const elencoIds = new Set(dados.elencoIds)
  const guardados = new Map(atual.jogadores.map((j) => [j.id, j]))
  const antigos = new Map((baseAnterior?.jogadores ?? []).map((j) => [j.id, j]))
  const observados = new Set(atual.observados.map((o) => o.jogadorChave))
  const clubes = new Map([...(baseAnterior?.jogadores ?? []), ...doSave].map((j) => [j.clubeId, j.clube]))
  const nomeDoClube = (id: number | null) => (id === null ? null : (clubes.get(id) ?? null))

  const mudancas: Mudanca[] = []
  const chegadas: Movimento[] = []
  const saidas: Movimento[] = []
  const propostas: Transferencia[] = []
  const outrosNomes = new Map<string, string[]>()

  const janelas = ultima && !saveAntigo ? janelasEntre(ultima.dataCarreira, hoje) : []
  function nomesDe(j: DadosJogador, jogadorChave: string, nome: string, nomeAntigo: string | null = null) {
    // O usuário pode ter digitado o nome que o jogo mostrava antes ou o que o save traz agora.
    return [...new Set(
      [nome, j.nome, nomeAntigo, ...(guardados.get(jogadorChave)?.apelidos ?? []), ...(baseAnterior?.nomesAntigos?.[jogadorChave] ?? [])]
        .filter((n) => n !== null),
    )]
  }

  function montar(j: DadosJogador, jogadorChave: string, nome: string, negocio: Negocio, nomes: string[]): Transferencia {
    // Estável entre a prévia e a gravação; ao registrar, a transferência ganha um id próprio.
    const id = `proposta:${jogadorChave}:${negocio.sentido}`
    outrosNomes.set(id, nomes)
    return {
      ...novoRegistro('jogo', 'importada'),
      id,
      jogadorId: j.id,
      jogadorChave,
      nome,
      ...negocio,
      valor: null,
      salario: negocio.sentido === 'entrada' ? j.salario : null,
      data: hoje,
      temporadaId: '',
      janela: janelaDe(hoje),
      justificativa: null,
    }
  }

  function propor(j: DadosJogador, jogadorChave: string, nome: string, negocio: Negocio, nomeAntigo: string | null = null) {
    const nomes = nomesDe(j, jogadorChave, nome, nomeAntigo)
    // Vale a última do jogador nas janelas: vendido e recomprado, uma nova venda é outra.
    const registradas = atual.transferencias.filter(
      (t) =>
        janelas.includes(chaveDaJanela(t.data, t.janela)) &&
        (t.jogadorChave && t.jogadorId >= 0
          ? t.jogadorChave === jogadorChave
          : t.jogadorId === j.id || nomes.some((n) => t.nome !== null && semAcento(t.nome) === semAcento(n))),
    )
    const ultimaDele = registradas.sort(porDataDeRegistro).at(-1)
    // O empréstimo já registrado não é a venda ou a compra que veio depois dele.
    const outroNegocio = ultimaDele?.tipo === 'emprestimo' && negocio.tipo !== 'emprestimo'
    if (ultimaDele?.sentido === negocio.sentido && !outroNegocio) return
    propostas.push(montar(j, jogadorChave, nome, negocio, nomes))
  }

  /** Classifica a passagem de `antes` a `depois`. Sem um dos dois, ou com a base do clube, não há negócio. */
  function mover(
    antes: DadosJogador | undefined, estavaNoElenco: boolean, depois: JogadorSave | undefined, estaNoElenco: boolean,
    guardado: Jogador | undefined,
  ): MotivoMovimento | null {
    if (primeira || saveAntigo) return null
    if (!depois || (depois.aposentado && !estaNoElenco)) return 'foraDoJogo'
    // Quem não existia na base anterior foi criado pelo jogo: veio da base do clube.
    if (!antes) return baseAnterior ? 'base' : null
    if (depois.clube === 'Academia' || (!estavaNoElenco && antes.clube === 'Academia')) return 'base'
    const [de, para] = [vinculoDe(antes, estavaNoElenco), vinculoDe(depois, estaNoElenco)]
    if (de === para) return null
    const negocio = negocioDe(de, para, antes, depois, hoje, nomeDoClube)
    if (negocio === null || typeof negocio === 'string') return negocio
    propor(depois, chaveDe(depois), nomeDoJogador(comNome(depois, antes), guardado?.nomeCorrigido), negocio, antigos.get(depois.id)?.nome ?? antes.nome)
    return null
  }

  for (const id of elencoIds) {
    const j = noSave.get(id)
    // Descartado na leitura: continua como estava.
    if (!j) continue
    const jogadorChave = chaveDe(j)
    const guardado = guardados.get(jogadorChave)
    const estava = guardado?.noElenco ?? false
    const daBase = antigos.get(id)
    const antes = guardado?.jogador ?? (daBase?.nascimento === j.nascimento ? daBase : undefined)
    const motivo = mover(antes, estava, j, true, guardado)
    if (!estava) {
      chegadas.push({ id, jogadorChave, jogador: comNome(j, antes), motivo })
      // Sem a base anterior não se sabe de onde veio: a proposta sai sem clube.
      if (!antes && !baseAnterior && !primeira && !saveAntigo) {
        const emprestado = vinculoDe(j, true) === 'recebido'
        propor(j, jogadorChave, nomeDoJogador(j), {
          sentido: 'entrada', tipo: emprestado ? 'emprestimo' : 'compra', clube: emprestado ? nomeDoClube(j.donoId) : null,
        })
      }
    }
  }

  // Uma linha sem o mínimo não vira jogador, mas ele continua existindo no jogo.
  const colunaId = dados.colunas.indexOf('id')
  const descartados = new Set(
    arquivo.descartados > 0 ? dados.linhas.map((l) => l[colunaId]).filter((id) => !noSave.has(id as number)) : [],
  )

  for (const guardado of atual.jogadores) {
    const { jogadorId } = guardado
    if (jogadorId < 0) continue
    const doId = noSave.get(jogadorId)
    // O mesmo ID com outro nascimento é outra pessoa.
    const j = doId && chaveDe(doId) === guardado.id ? doId : undefined
    if (j && (elencoIds.has(jogadorId) ? guardado.noElenco : observados.has(guardado.id))) {
      mudancas.push(...mudancasDe(guardado.jogador, comNome(j, guardado.jogador)))
    }
    if (!j && !doId && descartados.has(jogadorId)) {
      if (guardado.noElenco && !elencoIds.has(jogadorId)) {
        saidas.push({ id: jogadorId, jogadorChave: guardado.id, jogador: guardado.jogador, motivo: null })
      }
      continue
    }
    const continua = elencoIds.has(jogadorId) && (j !== undefined || !doId)
    if (continua) continue
    const motivo = mover(guardado.jogador, guardado.noElenco, j, false, guardado)
    if (guardado.noElenco) {
      saidas.push({ id: jogadorId, jogadorChave: guardado.id, jogador: j ? comNome(j, guardado.jogador) : guardado.jogador, motivo })
    }
  }

  const partidas = unirPartidas(
    atual.partidas, dados.partidas, inicioDaTemporadaDe(atual.temporadas), donoDoId(doSave, atual.jogadores),
    atual.sliderVersaoId, new Set((dados.proximosJogos ?? []).map((j) => j.data)),
  )
  const depoisDaUniao = partidasDepois(atual.partidas, partidas)
  const inicio = inicioDaTemporada(hoje)
  const daTemporada = depoisDaUniao.filter((p) => p.data !== null && inicioDaTemporada(p.data) === inicio && p.data <= hoje)
  const jogosNaTabela = dados.classificacao.find((l) => l.clubeId === TENERIFE)?.jogos ?? 0
  const naLiga = daTemporada.filter((p) => p.tipo === 'liga' && !p.rascunho && p.golsPro !== null).length
  const jogosFaltando = Math.max(0, jogosNaTabela - naLiga)

  const incompletos = new Set(dados.incompletos)
  const dono = donoDoId(doSave, atual.jogadores)
  // O que já estava guardado pode cobrir o que este save perdeu.
  const cobertos = [...incompletos].filter(
    (id) =>
      daTemporada.length > 0 &&
      daTemporada.every(
        (p) => p.chaveSave === null || p.atuacoesCompletas || p.atuacoes.some((a) => a.jogadorChave === dono(id)),
      ),
  )
  for (const id of cobertos) incompletos.delete(id)
  if (jogosFaltando > 0) for (const id of elencoIds) incompletos.add(id)

  const chavesDoSave = new Set(dados.partidas.map((p) => p.chave))
  const primeiraData = dados.partidas.map((p) => p.data).sort()[0]
  const partidasAusentes = primeiraData === undefined ? 0 : atual.partidas.filter(
    (p) => p.chaveSave !== null && !chavesDoSave.has(p.chaveSave) && p.data! >= primeiraData && p.data! <= hoje,
  ).length

  // Do mais novo ao mais antigo: vendido, recomprado e vendido de novo, o último negócio é o do último registro.
  const negocios = [...(dados.negocios ?? [])].sort((a, b) => (b.data ?? '').localeCompare(a.data ?? ''))
  const comNegocio = (p: Transferencia): Transferencia => {
    const n = negocios.find((x) => x.id === p.jogadorId && sentidoDe(x) === p.sentido)
    if (!n || p.tipo === 'emprestimo') return p
    const tipo = n.valor === null ? p.tipo : n.tipo
    return completarRegistro({ ...p, tipo }, n, new Set([hoje]))
  }
  const propostasDaVolta = saveAntigo ? propostasAoVoltar(atual, arquivo).map(comNegocio) : []
  // Ao voltar, o que veio depois do save é arquivado e não se completa.
  const depois = veioDepoisDe(atual.importacoes, hoje, cabecalho.sha256)
  const completaveis = saveAntigo ? atual.transferencias.filter((t) => !depois(t)) : atual.transferencias
  // O leitor novo sabe mais nomes de competição e de clube: isso não faz dele outro save.
  const porId = new Map(atual.partidas.map((p) => [p.id, p]))
  const soNomes = (p: Partida) => {
    const antes = porId.get(p.id)!
    return igual({ ...p, competicao: antes.competicao, adversario: antes.adversario }, antes)
  }
  const mudaram = { ...partidas, completadas: partidas.completadas.filter((p) => !soNomes(p)) }
  const mesmoSave =
    ultima !== null && ultima.dataCarreira === hoje && ultima.estatisticasLidas === dados.estatisticasLidas &&
    igual(ultima.incompletos, dados.incompletos) && VERBAS.every((v) => ultima[v] == null || ultima[v] === dados[v]) &&
    [mudancas, chegadas, saidas, ...Object.values(mudaram)].every((lista) => lista.length === 0) &&
    (!baseAnterior || mesmosJogadores(baseAnterior.jogadores, doSave))
  const repetida = ultima !== null && (ultima.sha256 === cabecalho.sha256 || mesmoSave)
  const guardada = importacaoDesteSave(atual, arquivo, repetida)

  const datasDosSaves = new Set(atual.importacoes.map((i) => i.dataCarreira))
  const comDono = new Set<string>()
  const registros = new Map(negocios.map((n) => {
    const t = registroDo(n, dono(n.id), completaveis.filter((x) => !comDono.has(x.id)))
    if (t) comDono.add(t.id)
    return [n, t]
  }))
  const negociosCompletos = negocios.flatMap((n) => {
    const antes = registros.get(n)
    const completo = antes && completarRegistro(antes, n, datasDosSaves)
    return completo && !igual(antes, completo) ? [{ antes, depois: completo }] : []
  })
  const propostasCompletas = propostas.map(comNegocio)

  // O negócio que nem um registro identificado nem uma mudança de elenco mostram: o de antes da primeira importação, o
  // de um save anterior a ela, para o qual se volta, ou o que o usuário digitou só pelo nome.
  const doMovimento = [...propostasCompletas, ...propostasDaVolta]
  const soltos = new Map<string, NegocioDoSave>()
  const avulsas = negocios.flatMap((n) => {
    const jogadorChave = dono(n.id)
    const j = noSave.get(n.id)
    const mesma = (p: Transferencia) => p.jogadorChave === jogadorChave && p.sentido === sentidoDe(n)
    if (!j || registros.get(n) || doMovimento.some(mesma)) return []
    const nome = nomeDoJogador(j, guardados.get(jogadorChave)?.nomeCorrigido)
    const p = comNegocio(montar(
      j, jogadorChave, nome, { sentido: sentidoDe(n), tipo: n.tipo, clube: n.clube }, nomesDe(j, jogadorChave, nome),
    ))
    if (soltos.has(p.id)) return []
    soltos.set(p.id, n)
    return [p]
  })
  const elos = ligar([...doMovimento, ...avulsas], completaveis.filter((t) => !comDono.has(t.id)), outrosNomes)
  const vista = guardada ?? ultima
  for (const p of avulsas) {
    const n = soltos.get(p.id)!
    const elo = elos[p.id]
    const antes = elo && completaveis.find((t) => t.id === elo.id)
    if (antes && elo.certa) {
      // Só um registro tem aquele nome: é este negócio, que passa a dizer quem é o jogador.
      comDono.add(antes.id)
      const { jogadorId, jogadorChave, nome } = p
      negociosCompletos.push({ antes, depois: { ...completarRegistro(antes, n, datasDosSaves), jogadorId, jogadorChave, nome } })
      continue
    }
    if (saveAntigo) {
      propostasDaVolta.push(p)
      continue
    }
    // O já mostrado e recusado não volta, a não ser que um registro digitado depois possa ser ele: na dúvida, pergunta.
    const visto = vista?.negocios?.some((x) => mesmoNegocio(x, n)) ?? false
    if (!visto || (antes && antes.criadoEm > vista!.criadoEm)) propostasCompletas.push(p)
  }
  const renomeados = doSave.filter((j) => {
    const guardado = guardados.get(chaveDe(j))
    const antigo = guardado?.jogador ?? antigos.get(j.id)
    return antigo && chaveDe(antigo) === chaveDe(j) && j.nome !== null && j.nome !== antigo.nome && !guardado?.nomeCorrigido
  })

  return {
    arquivo,
    baseadaEm: ultima?.id ?? null,
    primeira,
    saveAntigo,
    repetida,
    completaVerbas: repetida && VERBAS.some((v) => ultima[v] == null && dados[v] !== null),
    acrescenta: guardada ? AREAS_DO_SAVE.filter((a) => guardada[a] == null && dados[a] != null) : [],
    negociosCompletos,
    nomes: { total: renomeados.length, elenco: renomeados.filter((j) => elencoIds.has(j.id)).length },
    mudancas,
    chegadas,
    saidas,
    propostas: propostasCompletas,
    ligacoes: ligar([...propostasCompletas, ...propostasDaVolta], completaveis.filter((t) => !comDono.has(t.id)), outrosNomes),
    propostasDaVolta,
    temporadasSemFim: saveAntigo ? [] : semFimAoChegarEm(atual, hoje),
    partidas,
    posteriores: {
      partidas: atual.partidas.filter(depois).length,
      transferencias: atual.transferencias.filter(depois).length,
      lancamentos: atual.lancamentos.filter((l) => l.transferenciaId === null && depois(l)).length,
    },
    jogosFaltando,
    notasPodemFaltar: [...incompletos],
    partidasAusentes,
    manuaisNoElenco: atual.jogadores.filter((j) => j.jogadorId < 0 && j.noElenco).length,
  }
}

/** `id` da temporada guardada que contém a data; sem ela, a data de início, que `aplicar` troca pela criada. */
function inicioDaTemporadaDe(temporadas: Temporada[]): (data: string) => string {
  const porInicio = new Map(temporadas.map((t) => [inicioDaTemporada(t.inicio), t.id]))
  return (data) => porInicio.get(inicioDaTemporada(data)) ?? inicioDaTemporada(data)
}

/** Como as partidas guardadas ficam depois da união. */
export function partidasDepois(guardadas: Partida[], { novas, unidas, completadas, refeitas }: Uniao): Partida[] {
  const trocadas = new Map([
    ...[...unidas, ...refeitas].map(({ antes, depois }) => [antes.id, depois] as const),
    ...completadas.map((p) => [p.id, p] as const),
  ])
  return [...guardadas.map((p) => trocadas.get(p.id) ?? p), ...novas]
}
