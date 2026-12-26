// O jogo pode passar a mostrar outro nome para um jogador, e o leitor pode achar o que antes faltava. O nome novo
// vale em tudo o que o guardou por escrito. O corrigido pelo usuário vence, e o que ele escreveu não muda.
import type { JogadorSave } from '../contrato/arquivoSave'
import { assinatura, gerarTexto } from '../dominio/narrativa'
import { lerCronica } from './cronica'
import { chaveJogador, type Base, type Importacao, type Jogador, type Transferencia } from './modelos'
import { emTransacao, repos } from './repositorios'

/** Os nomes que o jogador já teve, com o que acabou de sair. */
const comApelido = (antigos: string[] | undefined, antes: string | null, agora: string | null) =>
  [...new Set([...(antigos ?? []), ...(antes ? [antes] : [])])].filter((nome) => nome !== agora)

type BaseAnterior = Pick<Base, 'jogadores' | 'nomesAntigos'>

/** Os nomes antigos de toda a base, para os jogadores que ela passa a ter. */
export function nomesAntigosDe(anterior: BaseAnterior | null, jogadores: JogadorSave[]): Record<string, string[]> {
  const antes = new Map((anterior?.jogadores ?? []).map((j) => [chaveJogador(j.id, j.nascimento), j.nome]))
  return Object.fromEntries(jogadores.flatMap((j) => {
    const chave = chaveJogador(j.id, j.nascimento)
    const nomes = comApelido(anterior?.nomesAntigos?.[chave], antes.get(chave) ?? null, j.nome)
    return nomes.length > 0 ? [[chave, nomes]] : []
  }))
}

/**
 * O arquivo com os nomes que valem. Quem veio sem nome fica com o que já se sabe, e um arquivo feito antes do da
 * última importação, talvez por um leitor antigo, não troca os nomes conhecidos.
 */
export function comNomesConhecidos<T extends { cabecalho: { geradoEm: string }; jogadores: JogadorSave[] }>(
  arquivo: T, importacoes: Importacao[], guardados: Jogador[], base: BaseAnterior | null,
): T {
  const velho = importacoes.some((i) => i.geradoEm > arquivo.cabecalho.geradoEm)
  const conhecidos = new Map([
    ...(base?.jogadores ?? []).map((j) => [chaveJogador(j.id, j.nascimento), j.nome] as const),
    ...guardados.map((j) => [j.id, j.jogador.nome] as const),
  ].filter(([, nome]) => nome !== null))
  return {
    ...arquivo,
    jogadores: arquivo.jogadores.map((j) => {
      const nome = conhecidos.get(chaveJogador(j.id, j.nascimento))
      return nome && nome !== j.nome && (velho || j.nome === null) ? { ...j, nome } : j
    }),
  }
}

type Trocas = ReadonlyMap<string, string>

/** Troca os nomes dos jogadores guardados. Devolve o nome que vale agora por chave e o novo de cada nome antigo. */
async function trocarDosJogadores(doSave: JogadorSave[]) {
  const doJogo = new Map(doSave.flatMap((j) => (j.nome === null ? [] : [[chaveJogador(j.id, j.nascimento), j.nome]])))
  const nomes = new Map(doJogo)
  const trocas = new Map<string, string>()
  // Um nome que era de dois jogadores não diz qual deles foi citado.
  const trocar = (antes: string, vale: string) => trocas.set(antes, (trocas.get(antes) ?? vale) === vale ? vale : antes)
  const mudados = []
  // Os arquivados também: a chave é fixa, e o jogador pode voltar.
  for (const j of await repos.jogadores.listar({ arquivados: true })) {
    const antes = j.jogador.nome
    const depois = doJogo.get(j.id) ?? antes
    if (j.nomeCorrigido) nomes.set(j.id, j.nomeCorrigido)
    const vale = j.nomeCorrigido ?? depois
    if (vale) {
      trocar(`Jogador ${j.jogadorId}`, vale)
      if (antes) trocar(antes, vale)
    }
    if (depois !== antes) {
      const apelidos = comApelido(j.apelidos, antes, depois)
      mudados.push({ ...j, ...(apelidos.length > 0 && { apelidos }), jogador: { ...j.jogador, nome: depois } })
    }
  }
  await repos.jogadores.salvar(mudados)
  return { nomes, trocas }
}

/** Os negócios de quem foi identificado, com o dinheiro e o acontecimento de cada um. */
async function trocarDosNegocios(nomes: Trocas) {
  const novos = new Map<string, { t: Transferencia; nome: string }>()
  for (const t of await repos.transferencias.listar()) {
    const nome = t.jogadorId > 0 && t.jogadorChave ? nomes.get(t.jogadorChave) : undefined
    if (nome && nome !== t.nome) novos.set(t.id, { t, nome })
  }
  if (novos.size === 0) return
  await repos.transferencias.salvar([...novos.values()].map(({ t, nome }) => ({ ...t, nome })))
  await repos.lancamentos.salvar((await repos.lancamentos.listar()).flatMap((l) => {
    const novo = novos.get(l.transferenciaId ?? '')
    return novo && l.descricao === novo.t.nome ? [{ ...l, descricao: novo.nome }] : []
  }))
  const donoDoAlerta = new Map((await repos.alertas.listar()).map((a) => [a.id, a.transferenciaId]))
  await repos.acontecimentos.salvar((await repos.acontecimentos.listar()).flatMap((a) => {
    const novo = novos.get(a.tipo === 'alerta' ? (donoDoAlerta.get(a.refId) ?? '') : a.refId)
    return novo && 'nome' in a.dados ? [{ ...a, dados: { ...a.dados, nome: novo.nome } }] : []
  }))
}

/** A mensagem cita o jogador do negócio no começo, ou o titular com quem ele foi comparado. */
async function trocarDosAlertas(trocas: Trocas) {
  await repos.alertas.salvar((await repos.alertas.listar()).flatMap((a) => {
    if (a.regra === 'encaixe' && typeof a.dados.titular === 'string') {
      const antes = a.dados.titular
      const nome = trocas.get(antes)
      if (!nome || nome === antes) return []
      return [{ ...a, mensagem: a.mensagem.replace(`que o de ${antes},`, () => `que o de ${nome},`), dados: { ...a.dados, titular: nome } }]
    }
    if (a.regra !== 'vendaProtegida') return []
    const [antes, resto] = a.mensagem.split(/(?= está entre os que )/)
    const nome = trocas.get(antes!)
    return resto && nome && nome !== antes ? [{ ...a, mensagem: `${nome}${resto}` }] : []
  }))
}

/** Chame antes de gravar o resto da importação: assim, o que muda aqui num texto é só o nome. */
export function atualizarNomes(doSave: JogadorSave[]): Promise<void> {
  return emTransacao(async () => {
    const antes = await lerCronica()
    const { nomes, trocas } = await trocarDosJogadores(doSave)
    await trocarDosNegocios(nomes)
    await trocarDosAlertas(trocas)

    const depois = await lerCronica()
    const vivos = (lista: typeof antes) => new Map(lista.vivos.map((a) => [a.id, a]))
    const [vivosAntes, vivosDepois] = [vivos(antes), vivos(depois)]
    await repos.textos.salvar(depois.textos.flatMap((t) => {
      if (t.entrada !== 'gerada') return []
      const [era, agora] = [vivosAntes.get(t.acontecimentoId), vivosDepois.get(t.acontecimentoId)]
      const emDia = era && agora && !t.desatualizado && t.fonte === assinatura(era, antes.contextoDe(era))
      if (emDia && assinatura(agora, depois.contextoDe(agora)) !== t.fonte) {
        const novo = gerarTexto(agora, [], depois.contextoDe(agora), t.modeloId)
        if (novo) return [{ ...t, texto: novo.texto, fonte: novo.fonte }]
      }
      // Sem saber de que fatos o texto saiu, só o nome que faltava é trocado.
      // A justificativa, que vai no fim, é do usuário.
      const [gerado, ...dele] = t.texto.split(/(?= Justificativa registrada: ")/)
      const texto = [gerado!.replace(/Jogador \d+/g, (citado) => trocas.get(citado) ?? citado), ...dele].join('')
      return texto === t.texto ? [] : [{ ...t, texto }]
    }))
  })
}
