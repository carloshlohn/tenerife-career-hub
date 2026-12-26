// Para não contar o mesmo negócio duas vezes: o que já está na verba do save e o que parece já registrado.
import type { DadosJogador, Importacao, Jogador, Transferencia } from '../dados/modelos'
import { nomeDe } from './busca'
import { inicioDaTemporada } from './calendario'
import { TENERIFE } from './temporada'

export const semAcento = (nome: string) => nome.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()

type Quem = Pick<Transferencia, 'jogadorId' | 'jogadorChave' | 'nome'>
/** Escolhido da lista ou vindo do save: a chave diz quem é, e o nome não importa. */
const identificado = (q: Quem) => q.jogadorChave !== undefined && q.jogadorId > 0

const palavrasDe = (nome: string) => semAcento(nome).split(/\s+/).filter(Boolean)

/** Se um nome está inteiro dentro do outro, mesmo que seja só o sobrenome. */
function nomeContido(a: string, b: string): boolean {
  const [curto, longo] = [palavrasDe(a), palavrasDe(b)].sort((x, y) => x.length - y.length) as [string[], string[]]
  return curto.join('').length >= 3 && curto.every((palavra) => longo.includes(palavra))
}

/** "Dino R." e "Dino Reforço": as iniciais batem, mas podem ser de outro. */
function comIniciais(curto: string[], longo: string[]): boolean {
  const inicial = (palavra: string) => palavra.endsWith('.')
  return curto.some(inicial) && curto.some((p) => !inicial(p) && p.length >= 3) && curto.length <= longo.length &&
    curto.every((p) => (inicial(p) ? longo.some((l) => !curto.includes(l) && l.startsWith(p.slice(0, -1))) : longo.includes(p)))
}

/** 'parte': um nome está inteiro dentro do outro. 'sobrenome': só o último nome coincide. */
export function nomesParecidos(a: string, b: string): 'igual' | 'parte' | 'sobrenome' | null {
  const [x, y] = [palavrasDe(a), palavrasDe(b)]
  if (x.length === 0 || y.length === 0) return null
  if (x.join(' ') === y.join(' ')) return 'igual'
  const soSobrenome = x.at(-1)!.length >= 3 && x.at(-1) === y.at(-1)
  if (soSobrenome && Math.min(x.length, y.length) === 1 && x.length !== y.length) return 'sobrenome'
  if (nomeContido(a, b)) return 'parte'
  if (comIniciais(x, y) || comIniciais(y, x)) return 'sobrenome'
  return soSobrenome ? 'sobrenome' : null
}

export type ApelidosDe = (jogadorChave: string | undefined) => string[]
type Alvo = Quem & Pick<Transferencia, 'sentido' | 'tipo' | 'data'>

/**
 * Os registros da mesma temporada que podem ser este negócio. `certo` é falso quando só o sobrenome coincide.
 * `apelidosDe` dá, pela chave, os outros nomes de um jogador identificado. De um jogador identificado, vale o último registro dele: vendido e recomprado, uma nova venda é outra.
 */
export function registrosParecidos(
  alvo: Alvo, transferencias: Transferencia[], apelidosDe: ApelidosDe = () => [],
): { t: Transferencia; certo: boolean }[] {
  const nomesDe = (q: Quem) => [q.nome ?? '', ...(identificado(q) ? apelidosDe(q.jogadorChave) : [])]
  const daTemporada = transferencias
    .filter((t) => inicioDaTemporada(t.data) === inicioDaTemporada(alvo.data))
    .sort((a, b) => a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm))
  const ultimos = new Map(daTemporada.map((t) => [identificado(t) ? t.jogadorChave! : t.id, t]))
  return [...ultimos.values()].flatMap((t) => {
    // O empréstimo registrado não é a compra ou a venda que veio depois dele.
    if (t.sentido !== alvo.sentido || (t.tipo === 'emprestimo' && alvo.tipo !== 'emprestimo')) return []
    if (alvo.jogadorChave !== undefined && t.jogadorChave === alvo.jogadorChave) return [{ t, certo: true }]
    if (identificado(t) && identificado(alvo)) return []
    const achados = nomesDe(t).flatMap((a) => nomesDe(alvo).flatMap((b) => nomesParecidos(a, b) ?? []))
    return achados.length > 0 ? [{ t, certo: achados.some((nome) => nome !== 'sobrenome') }] : []
  })
}

/** Um jogador que o último save dá como do clube, no elenco ou cedido. */
export interface DoSave {
  chave: string
  jogadorId: number
  nome: string
  nomes: string[]
  emprestado: boolean
}

/** O que se sabe para dizer se a verba do último save já conta um negócio. */
export interface BaseDaVerba {
  save: Pick<Importacao, 'criadoEm' | 'dataCarreira'> | null
  elenco: DoSave[]
  cedidos: DoSave[]
  /** Há cedido de quem o site não tem o nome: um nome digitado pode ser o dele. */
  cedidosSemNome: boolean
  registros: Transferencia[]
  apelidosDe: ApelidosDe
}

function doSave(chave: string, jogador: DadosJogador, nomeCorrigido: string | null = null, apelidos: string[] = []): DoSave {
  return {
    chave,
    jogadorId: jogador.id,
    nome: nomeCorrigido ?? nomeDe(jogador),
    nomes: [nomeCorrigido, jogador.nome, ...apelidos].flatMap((n) => (n ? [semAcento(n)] : [])),
    emprestado: jogador.donoId !== null && jogador.donoId !== TENERIFE,
  }
}

export function baseDaVerba(
  importacoes: Importacao[], jogadores: Jogador[], base: readonly DadosJogador[], registros: Transferencia[],
  nomesAntigos: Record<string, string[]> = {},
): BaseDaVerba {
  const save = [...importacoes]
    .sort((a, b) => a.dataCarreira.localeCompare(b.dataCarreira) || a.criadoEm.localeCompare(b.criadoEm))
    .at(-1) ?? null
  const guardados = new Map(jogadores.map((j) => [j.id, j]))
  const apelidosDe: ApelidosDe = (chave = '') => {
    const guardado = guardados.get(chave)
    return [guardado?.jogador.nome, ...(guardado?.apelidos ?? []), ...(nomesAntigos[chave] ?? [])].flatMap((n) => n || [])
  }
  const daBase = new Map(base.map((j) => [`${j.id}:${j.nascimento}`, j]))
  const cedidos = (save?.cedidos ?? []).map((chave) => {
    const guardado = guardados.get(chave)
    const jogador = guardado?.jogador ?? daBase.get(chave)
    return jogador
      ? doSave(chave, jogador, guardado?.nomeCorrigido, apelidosDe(chave))
      : { chave, jogadorId: Number(chave.split(':')[0]), nome: '', nomes: [], emprestado: false }
  })
  return {
    save,
    // O cadastrado à mão não vem do save.
    elenco: jogadores
      .filter((j) => j.noElenco && !j.arquivado && j.jogadorId > 0)
      .map((j) => doSave(j.id, j.jogador, j.nomeCorrigido, apelidosDe(j.id))),
    cedidos,
    cedidosSemNome: cedidos.some((c) => c.nomes.length === 0),
    registros,
    apelidosDe,
  }
}

type Negocio = Quem & Pick<Transferencia, 'id' | 'sentido' | 'tipo'>

const oMesmo = (q: Quem, j: DoSave) =>
  identificado(q) ? j.chave === q.jogadorChave || j.jogadorId === q.jogadorId : j.nomes.includes(semAcento(q.nome ?? ''))

/**
 * Se o elenco do último save já mostra o resultado do negócio, com o motivo para mostrar na tela. `duvida`: a saída
 * é de um nome digitado que não bate com ninguém do save, e só o usuário sabe quando ela foi.
 */
export function deduzirNaVerba(t: Negocio, base: BaseDaVerba): { sim: boolean; motivo: string; duvida?: boolean } {
  const parcial = (j: DoSave) => !identificado(t) && j.nomes.some((n) => nomeContido(n, t.nome ?? ''))
  const resposta = (sim: boolean, motivo: string) => ({ sim, motivo })
  if (t.sentido === 'entrada') {
    // Pelo nome pela metade, só quem chegou e ainda não tem registro.
    const semRegistro = (j: DoSave) =>
      !base.registros.some((r) => r.id !== t.id && r.sentido === 'entrada' && oMesmo(r, j))
    const dele = base.elenco.find((j) => oMesmo(t, j)) ?? base.elenco.find((j) => parcial(j) && semRegistro(j))
    if (!dele) return resposta(false, 'O elenco do save não mostra esta chegada.')
    // Comprado em definitivo quem ainda aparece emprestado: o save não mostra a compra.
    if (t.tipo !== 'emprestimo' && dele.emprestado) return resposta(false, `O save ainda mostra ${dele.nome} emprestado.`)
    return resposta(true, `${dele.nome} já está no elenco do save.`)
  }
  // Sem importação, a falta de alguém no elenco não diz que ele saiu.
  if (!base.save) return resposta(false, 'Nenhum save foi importado.')
  const noElenco = base.elenco.find((j) => oMesmo(t, j) || parcial(j))
  if (noElenco) return resposta(false, `${noElenco.nome} ainda está no elenco do save.`)
  const cedido = base.cedidos.find((j) => oMesmo(t, j) || parcial(j))
  if (cedido) {
    return t.tipo === 'emprestimo'
      ? resposta(true, `O save já mostra ${cedido.nome} cedido.`)
      : resposta(false, `${cedido.nome} está cedido no save: a saída veio depois.`)
  }
  const duvida = !identificado(t)
  if (duvida && base.cedidosSemNome) return { ...resposta(false, 'O site não sabe o nome de todos os cedidos deste save.'), duvida }
  return { ...resposta(true, 'O save não mostra este jogador no elenco nem entre os cedidos.'), duvida }
}

/**
 * Se a verba do save mais recente já desconta o registro: veio do save ou foi feito antes dele. Depois dele, vale
 * o que foi marcado no registro e, sem a marca, a dedução. `negocio` é null no lançamento digitado.
 */
export function jaNaVerba(r: { entrada: string; criadoEm: string }, negocio: Transferencia | null, base: BaseDaVerba): boolean {
  if (r.entrada === 'importada') return true
  if (base.save && r.criadoEm < base.save.criadoEm) return true
  return negocio !== null && (negocio.naVerbaDoSave ?? deduzirNaVerba(negocio, base).sim)
}
