// As propostas que o clube recebeu, com o que ajuda a decidir: o preço estimado e o papel do jogador no time.
import type { PropostaDoSave } from '../contrato/arquivoSave'
import type { DadosJogador, Moeda, PesosPorFuncao, Titulares } from '../dados/modelos'
import { formatarDinheiroCurto } from '../ui/dinheiro'
import { atuaNaPosicao, type Vaga } from './diretor'
import { titularesDisponiveis, type Lesionados } from './disponiveis'
import { encaixe } from './encaixe'
import { POSICAO } from './formacoes'
import { funcaoDe } from './perfis'
import { ehExato, precoEstimado, type Preco } from './preco'

export interface PropostaLida {
  proposta: PropostaDoSave
  jogador: DadosJogador
  preco: Preco | null
  leitura: 'acima' | 'dentro' | 'abaixo' | null
  /** O porquê da leitura. */
  motivo: string
  /** "Titular como zagueiro", "Primeiro reserva de zagueiro". */
  papel: string
}

export interface TimeDeHoje {
  elenco: DadosJogador[]
  titulares: Titulares
  vagas: Vaga[]
  pesos: PesosPorFuncao
  hoje: string
  lesionados: Lesionados
  moeda: Moeda
}

const ORDINAIS = ['Primeiro', 'Segundo', 'Terceiro', 'Quarto', 'Quinto', 'Sexto']
const nomeDaPosicao = (v: Pick<Vaga, 'posicao'>) => POSICAO[v.posicao].nome.toLowerCase()

export function papelNoTime(j: DadosJogador, { elenco, titulares, vagas, pesos, lesionados }: TimeDeHoje): string {
  const propria = vagas.find((v) => titulares[v.chave] === j.id)
  if (propria) return `Titular como ${nomeDaPosicao(propria)}`
  const agora = titularesDisponiveis(vagas, titulares, elenco, lesionados, pesos)
  const cobre = vagas.find((v) => agora[v.chave] === j.id)
  if (cobre) {
    const ausente = elenco.find((x) => x.id === titulares[cobre.chave])
    return `Titular como ${nomeDaPosicao(cobre)}${ausente ? ` enquanto ${ausente.nome ?? 'o dono da vaga'} não volta` : ''}`
  }
  const [posicao] = j.posicoes
  if (!posicao) return 'Fora do time titular'
  const emCampo = new Set(Object.values(agora))
  const nota = (x: DadosJogador) => encaixe(x, funcaoDe(posicao), pesos).nota ?? -1
  const reservas = elenco.filter((x) => !emCampo.has(x.id) && !lesionados.has(x.id) && atuaNaPosicao(x, posicao) || x.id === j.id)
    .sort((a, b) => nota(b) - nota(a))
  const ordinal = ORDINAIS[reservas.indexOf(j)]
  return ordinal ? `${ordinal} reserva de ${nomeDaPosicao({ posicao })}` : `Fora dos primeiros reservas de ${nomeDaPosicao({ posicao })}`
}

function lerValor(valor: number, preco: Preco | null, moeda: Moeda): Pick<PropostaLida, 'leitura' | 'motivo'> {
  if (!preco) return { leitura: null, motivo: 'Falta dado no save para estimar o preço.' }
  const curto = (v: number) => formatarDinheiroCurto(v, moeda)
  if (ehExato(preco)) {
    return valor < preco.valor
      ? { leitura: 'abaixo', motivo: `Não chega à cláusula, de ${curto(preco.valor)}.` }
      : { leitura: valor > preco.valor ? 'acima' : 'dentro', motivo: `Cobre a cláusula, de ${curto(preco.valor)}.` }
  }
  if (valor > preco.maximo) return { leitura: 'acima', motivo: `Passa do topo da estimativa, de ${curto(preco.maximo)}.` }
  if (valor < preco.minimo) return { leitura: 'abaixo', motivo: `Não chega ao piso da estimativa, de ${curto(preco.minimo)}.` }
  const diferenca = Math.round((valor / preco.valor - 1) * 100)
  const onde = diferenca === 0 ? 'No meio' : `${Math.abs(diferenca)}% ${diferenca > 0 ? 'acima' : 'abaixo'} do meio`
  return { leitura: 'dentro', motivo: `${onde} da estimativa, de ${curto(preco.valor)}.` }
}

/** As recebidas por quem continua no elenco, da mais nova à mais antiga. */
export function lerPropostas(propostas: PropostaDoSave[], time: TimeDeHoje): PropostaLida[] {
  const porId = new Map(time.elenco.map((j) => [j.id, j]))
  return propostas
    .filter((p) => p.tipo === 'venda' && p.estado === null)
    .sort((a, b) => b.data.localeCompare(a.data))
    .flatMap((proposta) => {
      const jogador = porId.get(proposta.id)
      if (!jogador) return []
      const preco = precoEstimado(jogador, time.hoje)
      return [{ proposta, jogador, preco, ...lerValor(proposta.valor, preco, time.moeda), papel: papelNoTime(jogador, time) }]
    })
}
