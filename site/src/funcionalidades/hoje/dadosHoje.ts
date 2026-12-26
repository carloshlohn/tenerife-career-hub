// O que a página Hoje mostra, calculado dos registros guardados.
import type { Moeda, Partida } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { lerFontesDaVerba } from '../../dados/transferencias'
import { inicioDaTemporada, nomeDaTemporadaEm } from '../../dominio/calendario'
import { observar, type Observacao } from '../../dominio/diretor'
import { lugares } from '../../dominio/escalacao'
import { maioresMudancas, serieEvolucao } from '../../dominio/estatisticas'
import { explicarVerba, verbaDaTemporada } from '../../dominio/financas'
import { FORMACOES } from '../../dominio/formacoes'
import { depoisDaTabela, jaJogada, jogosEncerrados, jogosSemPlacar, porData, resultadoDe, ultimaTabela, type Jogado } from '../../dominio/mar'
import { carregarElenco, dadosDe, nomeCurto, nomeDe, taticaVazia } from '../elenco/dadosElenco'
import { lugarDa } from '../elenco/Observacoes'

const TENERIFE = 260
const QUANTOS_SUBIRAM = 3

export interface Pendencia {
  titulo: string
  texto: string
  href: string
}

export interface Subida {
  chave: string
  nome: string
  antes: number
  depois: number
  serie: number[]
}

export interface DadosDeHoje {
  /** Nada foi importado nem registrado. */
  vazio: boolean
  temporada: string
  inicio: string
  hoje: string
  moeda: Moeda
  ultimo: Jogado | null
  proximo: Partida | null
  /** Só os da liga, em ordem. */
  liga: Jogado[]
  /** Jogos da liga que a tabela conta e não têm placar aqui. */
  semPlacar: number
  posicao: number | null
  pontos: number | null
  /** Sem a tabela do save, os pontos são a soma dos jogos registrados: podem faltar jogos. */
  pontosDosRegistros: boolean
  /** Data da tabela, quando já há jogo da liga depois dela. */
  tabelaDe: string | null
  /** O que resta da verba, e por que é uma estimativa quando não é o número do save. */
  verba: number | null
  verbaEstimada: string | null
  jogadores: number
  pendencias: Pendencia[]
  subiram: Subida[]
  /** Se há mais de uma foto para comparar. */
  comparavel: boolean
  /** Nome por `jogadorChave`. */
  nomes: Map<string, string>
}

/** O título curto de cada observação do diretor. */
function tituloDe(o: Observacao, nomes: Map<number, string>): string {
  const nome = nomes.get(o.jogadorIds[0] ?? NaN) ?? 'jogador'
  if (o.tipo === 'sucessao') return `Sucessor de ${nome}`
  if (o.tipo === 'contrato') return `Contrato de ${nome}`
  if (o.tipo === 'encaixe') return `Menor encaixe: ${nome}`
  return `${o.dados.quantidade === 0 ? 'Falta' : 'Só um'} ${o.dados.posicao}`
}

/** Na falta de opções, o título já diz a posição: o texto traz só o que falta saber. */
function textoDe(o: Observacao, nomes: Map<number, string>): string {
  if (o.tipo !== 'profundidade') return o.mensagem
  const unico = nomes.get(o.jogadorIds[0] ?? NaN)
  return unico ? `Sem ${unico}, não há quem jogue ali.` : 'Ninguém no elenco joga ali.'
}

/** O menor encaixe sempre existe, por isso fica por último. */
const URGENCIA: Record<Observacao['tipo'], number> = { sucessao: 0, profundidade: 1, contrato: 2, encaixe: 3 }

export async function carregarHoje(): Promise<DadosDeHoje> {
  const [dados, classificacoes, fontes] = await Promise.all([carregarElenco(), repos.classificacoes.listar(), lerFontesDaVerba()])
  const { partidas, temporadaId, temporadas, fotos, pesos, moeda } = dados
  const encerrados = jogosEncerrados(partidas, temporadaId)
  const liga = encerrados.filter((p) => p.tipo === 'liga')
  const tabela = ultimaTabela(classificacoes, temporadaId)
  // O usuário pode registrar jogos depois do último save.
  const hoje = [dados.hoje, tabela?.data ?? '', ...encerrados.flatMap((p) => p.data ?? [])].sort().at(-1)!
  const temporada = temporadas.find((t) => t.id === temporadaId)
  const verba = temporada ? verbaDaTemporada(temporada, fontes) : null
  // Antes do primeiro jogo, a tabela é só uma lista: não diz posição nem pontos.
  const linha = tabela?.linhas.find((l) => l.clubeId === TENERIFE && l.jogos > 0)

  const registros = dados.jogadores.filter((j) => j.noElenco)
  const elenco = registros.map(dadosDe)
  const tatica = dados.taticas.find((t) => t.ativa) ?? taticaVazia()
  const curtos = new Map(elenco.map((j) => [j.id, nomeCurto(j)]))
  const ocupados = lugares(tatica.formacao, tatica.titulares, elenco, pesos)
  const pendencias = (elenco.length > 0 ? observar(elenco, tatica, hoje, FORMACOES[tatica.formacao], pesos) : [])
    .sort((a, b) => URGENCIA[a.tipo] - URGENCIA[b.tipo])
    .map((o): Pendencia => {
      const lugar = lugarDa(o, ocupados)
      const jogador = registros.find((j) => j.jogadorId === o.jogadorIds[0])
      return {
        titulo: tituloDe(o, curtos),
        texto: textoDe(o, curtos),
        href: lugar ? `#/elenco?posicao=${lugar.vaga.chave}` : jogador ? `#/elenco/${jogador.id}` : '#/elenco',
      }
    })

  const nomes = new Map(dados.jogadores.map((j) => [j.id, nomeDe(dadosDe(j))]))
  const mudancas = maioresMudancas(fotos, temporadaId)
  const noElenco = new Set(registros.map((j) => j.id))
  const subiram = mudancas
    .filter((m) => m.diferenca > 0 && noElenco.has(m.jogadorChave))
    .slice(0, QUANTOS_SUBIRAM)
    .map((m): Subida => ({
      chave: m.jogadorChave,
      nome: nomes.get(m.jogadorChave)!,
      antes: m.antes,
      depois: m.depois,
      serie: serieEvolucao(
        fotos.filter((f) => f.jogadorChave === m.jogadorChave && f.temporadaId === temporadaId), 'overall',
      ).flatMap((p) => p.valor ?? []),
    }))

  const pontosDosJogos = liga.reduce((soma, j) => soma + { V: 3, E: 1, D: 0 }[resultadoDe(j)], 0)
  return {
    vazio: [dados.jogadores, partidas, dados.importacoes, classificacoes].every((lista) => lista.length === 0),
    temporada: nomeDaTemporadaEm(temporada?.inicio ?? hoje),
    inicio: temporada?.inicio ?? inicioDaTemporada(hoje),
    hoje,
    moeda,
    ultimo: encerrados.at(-1) ?? null,
    proximo: partidas.filter((p) => p.temporadaId === temporadaId && !jaJogada(p)).sort(porData)[0] ?? null,
    liga,
    semPlacar: jogosSemPlacar(liga, tabela),
    posicao: linha?.posicao ?? temporada?.posicaoDigitada ?? null,
    // Sem a tabela do save, vale a conta dos jogos registrados. Os dois nunca se somam.
    pontos: linha?.pontos ?? (liga.length > 0 ? pontosDosJogos : null),
    pontosDosRegistros: !linha && liga.length > 0,
    tabelaDe: tabela && linha && liga.some((p) => depoisDaTabela(p, tabela)) ? tabela.data : null,
    verba: verba?.restante ?? null,
    verbaEstimada: verba && explicarVerba(verba),
    jogadores: elenco.length,
    pendencias,
    subiram,
    comparavel: mudancas.length > 0,
    nomes,
  }
}

/** "Brumal 18', Prado (2)": quem marcou. Os gols do save não têm minuto; os digitados podem ter. */
export function autoresDosGols(jogo: Jogado, nomes: Map<string, string>): string | null {
  const nomeDo = (id: number, chave?: string) => (chave && nomes.get(chave)) || `Jogador ${id}`
  const autores: string[] = []
  let conhecidos = 0
  if (jogo.atuacoes.length > 0) {
    for (const a of jogo.atuacoes) {
      if (a.gols === 0) continue
      conhecidos += a.gols
      autores.push(`${nomeDo(a.jogadorId, a.jogadorChave)}${a.gols > 1 ? ` (${a.gols})` : ''}`)
    }
  } else {
    conhecidos = jogo.gols.length
    for (const g of [...jogo.gols].sort((a, b) => (a.minuto ?? 999) - (b.minuto ?? 999))) {
      autores.push(`${nomeDo(g.jogadorId, g.jogadorChave)}${g.minuto === null ? '' : ` ${g.minuto}'`}`)
    }
  }
  if (autores.length === 0) return null
  const faltam = jogo.golsPro - conhecidos
  return autores.join(', ') + (faltam > 0 ? ` e mais ${faltam} sem autor conhecido` : '')
}
