// Do acontecimento guardado ao texto da crônica. Sem banco nem tela, e sem inventar fato.
//
// Formato de `Acontecimento.dados` esperado por tipo. Campo ausente só tira a frase dele; sem os marcados
// com *, não há texto.
//   resultado      adversario*, golsPro*, golsContra*, mando, tipo, competicao   (dados/partidas.ts)
//   sequencia      resultado* ('V' ou 'D'), jogos* (quantos seguidos)
//   transferencia  sentido* ('entrada' ou 'saida'), nome, tipo, clube, valor     (dados/transferencias.ts)
//   alerta         regra (RegraAlerta), justificativa        (só o alerta que o usuário decidiu ignorar)
//   meta           descricao*, situacao* ('cumprida' ou 'naoCumprida')
//   marco          descricao* (marco da carreira, ex.: "primeira vitória"; os do clube ficam em marcos.ts)
//   fimDeTemporada temporada ("2026/27"), posicao, jogos, vitorias, empates, derrotas, golsPro, golsContra
import { MOEDA_PADRAO, type Acontecimento, type Moeda, type RegraAlerta, type Texto } from '../dados/modelos'
import { formatarDinheiro } from '../ui/dinheiro'
import { ehClassico } from './adversario'
import { nomeDaTemporadaEm } from './calendario'
import { comMaiuscula } from './datas'
import { MODELOS, type Familia } from './modelosTexto'

/** O que vem de fora do acontecimento. Os autores são fatos da partida dele; o resto é apresentação. */
export interface Contexto {
  autores?: { nome: string; gols: number }[]
  treinador?: string | null
  /** Os totais da temporada são parciais: faltou o save do fim dela ou faltavam jogos ao encerrar. */
  parcial?: boolean
  moeda?: Moeda
}

const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null)
const inteiro = (v: unknown): number | null => (Number.isInteger(v) && (v as number) >= 0 ? (v as number) : null)

// O save só traz o nome do clube; em português quase todos são "o", com poucas exceções.
const FEMININOS = /^(?:Ponferradina|Cultural|Real Sociedad|Gimnástica|Roma|Juventus|Lazio|Atalanta|Fiorentina|Inter\b)/i
const semSigla = (clube: string) => clube.replace(/^(?:UD|SD|CD|AD|CF|FC|RCD|RC) /, '').replace(/ (?:CF|FC|SAD)$/, '')
function comArtigo(nome: string) {
  const clube = semSigla(nome)
  const a = FEMININOS.test(clube) ? 'a' : 'o'
  return { o: `${a} ${clube}`, do: `d${a} ${clube}`, ao: a === 'a' ? `à ${clube}` : `ao ${clube}` }
}

const EXTENSO = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez']
const FEMININO = ['zero', 'uma', 'duas']
/** Até dez por extenso, nas frases; o placar fica em algarismos. */
const porExtenso = (n: number, feminino = false) => (feminino ? FEMININO[n] : undefined) ?? EXTENSO[n] ?? String(n)

const lista = (itens: string[]) =>
  itens.length < 2 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`

const MOTIVOS: Record<RegraAlerta, string> = {
  saldo: 'o saldo de transferências da temporada ficou no vermelho',
  emprestados: 'o limite de emprestados foi ultrapassado',
  veteranos: 'há reforços demais com 30 anos ou mais',
  salario: 'um reforço passou a ganhar mais que qualquer outro do elenco',
  encaixe: 'o reforço se encaixa menos no time do que o titular',
  vendaProtegida: 'saiu um jogador que o clube queria segurar',
}

interface Plano {
  familia: Familia
  campos: Record<string, string>
  antes?: string | null
  depois?: string | null
}

function planoDoResultado(dados: Acontecimento['dados'], { autores }: Contexto): Plano | null {
  const adversario = texto(dados.adversario)
  const pro = inteiro(dados.golsPro)
  const contra = inteiro(dados.golsContra)
  if (!adversario || pro === null || contra === null) return null
  const competicao = texto(dados.competicao)
  let antes: string | null = null
  if (dados.tipo === 'amistoso') antes = 'Em amistoso, '
  else if (ehClassico(adversario)) antes = 'No clássico, '
  else if (dados.tipo === 'copa' && competicao) {
    antes = /^(super)?(copa|ta[cç]a)/i.test(competicao) ? `Pela ${competicao}, ` : `Em jogo de ${competicao}, `
  }
  let depois: string | null = null
  if (autores && autores.length > 0 && pro > 0) {
    const [primeiro] = autores
    if (autores.length === 1) {
      const { nome, gols } = primeiro!
      depois = gols === 1 ? `${nome} balançou a rede.` : `${nome} marcou ${porExtenso(gols, true)} vezes.`
    } else {
      depois = `Gols de ${lista(autores.map((a) => (a.gols > 1 ? `${a.nome} (${a.gols})` : a.nome)))}.`
    }
  }
  return {
    familia: pro > contra ? 'resultado.V' : pro < contra ? 'resultado.D' : 'resultado.E',
    campos: {
      ...comArtigo(adversario),
      placar: pro < contra ? `${contra} a ${pro}` : `${pro} a ${contra}`,
      onde: dados.mando === 'casa' ? 'em casa' : dados.mando === 'fora' ? 'fora de casa' : '',
    },
    antes,
    depois,
  }
}

function planoDaTransferencia(dados: Acontecimento['dados'], { moeda }: Contexto): Plano | null {
  if (dados.sentido !== 'entrada' && dados.sentido !== 'saida') return null
  const entrada = dados.sentido === 'entrada'
  const nome = texto(dados.nome) ?? (entrada ? 'um reforço' : 'um jogador do elenco')
  const clube = texto(dados.clube)
  const valor = inteiro(dados.valor)
  const quanto = valor ? ` por ${formatarDinheiro(valor, moeda ?? MOEDA_PADRAO)}` : ''
  let depois: string | null = null
  if (dados.tipo === 'emprestimo') {
    depois = clube === null ? 'O acordo é de empréstimo.'
      : entrada ? `Chegou por empréstimo ${comArtigo(clube).do}.` : `Foi emprestado ${comArtigo(clube).ao}.`
  } else if (dados.tipo === 'livre') {
    depois = entrada ? 'Chegou sem custo de transferência.' : 'Saiu sem custo de transferência.'
  } else if ((dados.tipo === 'compra' || dados.tipo === 'venda') && (clube || quanto)) {
    const com = clube === null ? '' : entrada ? ` junto ${comArtigo(clube).ao}` : ` para ${comArtigo(clube).o}`
    depois = `Negócio fechado${com}${quanto}.`
  }
  const saida = dados.tipo === 'emprestimo' ? 'transferencia.emprestado' : 'transferencia.saida'
  return { familia: entrada ? 'transferencia.entrada' : saida, campos: { nome }, depois }
}

/** A posição é só da liga; vitórias, empates, derrotas e gols somam as copas. */
function planoDoFim(a: Acontecimento, { parcial }: Contexto): Plano {
  const d = a.dados
  const [jogos, v, e, der, pos, pro, contra] = [
    d.jogos, d.vitorias, d.empates, d.derrotas, d.posicao, d.golsPro, d.golsContra,
  ].map(inteiro)
  const plural = (n: number, um: string) => `${n} ${n === 1 ? um : `${um}s`}`
  const frases: string[] = []
  if (parcial) frases.push('Os números são parciais.')
  if (pos) {
    frases.push(parcial ? `Na liga, o último registro é o ${pos}º lugar.` : `O Tenerife terminou em ${pos}º lugar na liga.`)
  }
  if (jogos && v != null && e != null && der != null) {
    const campanha = `${plural(v, 'vitória')}, ${plural(e, 'empate')} e ${plural(der, 'derrota')} em ${plural(jogos, 'jogo')}`
    frases.push(pos ? `Somando os jogos oficiais, ${v === 1 ? 'foi' : 'foram'} ${campanha}.` : `Campanha: ${campanha}.`)
  } else if (jogos !== 0 && pro != null && contra != null) {
    frases.push(`Saldo da campanha: ${plural(pro, 'gol')} a favor e ${contra} contra.`)
  }
  return {
    familia: 'fimDeTemporada',
    campos: { temporada: texto(d.temporada) ?? nomeDaTemporadaEm(a.data) },
    depois: frases.join(' ') || null,
  }
}

function planejar(a: Acontecimento, contexto: Contexto): Plano | null {
  const d = a.dados
  switch (a.tipo) {
    case 'resultado':
      return planoDoResultado(d, contexto)
    case 'transferencia':
      return planoDaTransferencia(d, contexto)
    case 'sequencia': {
      const n = inteiro(d.jogos)
      if ((d.resultado !== 'V' && d.resultado !== 'D') || !n || n < 2) return null
      return { familia: `sequencia.${d.resultado}`, campos: { n: porExtenso(n, true), nm: porExtenso(n) } }
    }
    case 'alerta': {
      const motivo = MOTIVOS[d.regra as RegraAlerta] ?? 'uma regra da filosofia do clube foi quebrada'
      // A frase é do usuário: vai como ele escreveu.
      const justificativa = texto(d.justificativa)
      return {
        familia: 'alerta',
        campos: { motivo },
        depois: justificativa
          ? `Justificativa registrada: "${justificativa}"${/[.!?…]$/.test(justificativa) ? '' : '.'}`
          : null,
      }
    }
    case 'meta': {
      const meta = texto(d.descricao)?.replace(/[.!?\s]+$/, '')
      if (!meta || (d.situacao !== 'cumprida' && d.situacao !== 'naoCumprida')) return null
      return { familia: `meta.${d.situacao}`, campos: { meta } }
    }
    case 'marco': {
      const marco = texto(d.descricao)?.replace(/[.!?\s]+$/, '')
      return marco ? { familia: 'marco', campos: { marco } } : null
    }
    case 'fimDeTemporada':
      return planoDoFim(a, contexto)
  }
}

/** Os fatos de que o texto saiu, para saber depois se o registro mudou. */
export function assinatura(a: Acontecimento, { autores, parcial }: Contexto): string {
  const dados = Object.keys(a.dados).sort().map((campo) => [campo, a.dados[campo]])
  return JSON.stringify([a.data, dados, autores ?? [], ...(parcial ? ['parcial'] : [])]).slice(0, 20_000)
}

export const estaDesatualizado = (t: Texto, a: Acontecimento, contexto: Contexto): boolean =>
  t.desatualizado || (t.fonte !== null && t.fonte !== assinatura(a, contexto))

/** Espalha a escolha entre os modelos sem sorteio: o mesmo acontecimento dá sempre o mesmo texto. */
function numeroDe(id: string): number {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}

/** Um dos modelos fora dos três últimos; se não sobrar, o usado há mais tempo. */
function escolher(familia: Familia, id: string, ultimos: string[]): number {
  const ids = MODELOS[familia].map((_, i) => `${familia}:${i}`)
  const recentes = ultimos.filter((u) => ids.includes(u))
  const livres = ids.filter((m) => !recentes.slice(-3).includes(m))
  const escolhido = livres.length > 0
    ? livres[numeroDe(id) % livres.length]!
    : [...ids].sort((a, b) => recentes.lastIndexOf(a) - recentes.lastIndexOf(b))[0]!
  return ids.indexOf(escolhido)
}

/**
 * O texto de um acontecimento, ou `null` quando não há o que contar. `ultimosModelos` vai do mais antigo ao
 * mais novo. Função pura: o `id` e a data de criação saem do acontecimento. `modeloId` repete o modelo de um texto.
 */
export function gerarTexto(
  a: Acontecimento | null | undefined,
  ultimosModelos: string[],
  contexto: Contexto = {},
  modeloId?: string,
): Texto | null {
  if (!a || a.arquivado) return null
  const plano = planejar(a, contexto)
  if (!plano) return null
  const repetido = MODELOS[plano.familia].findIndex((_, i) => `${plano.familia}:${i}` === modeloId)
  const indice = repetido >= 0 ? repetido : escolher(plano.familia, a.id, ultimosModelos)
  const campos: Record<string, string> = { treinador: texto(contexto.treinador) ?? 'o treinador', ...plano.campos }
  let frase: string = MODELOS[plano.familia][indice]!.replace(/\{(\w+)\}/g, (_, campo: string) => campos[campo] ?? '')
  frase = frase.replace(/ {2,}/g, ' ').replace(/ ([.,:])/g, '$1').replace(/,([.:])/g, '$1')
  // Nenhum modelo começa por nome próprio: depois de "No clássico, ", segue em minúscula.
  if (plano.antes) frase = plano.antes + frase.charAt(0).toLowerCase() + frase.slice(1)
  // O nome curto do jogo pode terminar em ponto ("Brumal M."). A justificativa é do usuário e não muda.
  const semPontoDobrado = (t: string) => t.replace(/(?<!\.)\.\.(?!\.)/g, '.')
  const depois = plano.depois && (a.tipo === 'alerta' ? plano.depois : semPontoDobrado(plano.depois))
  return {
    id: `texto:${a.id}`,
    natureza: 'ficcao',
    entrada: 'gerada',
    fonte: assinatura(a, contexto),
    criadoEm: a.criadoEm,
    arquivado: false,
    acontecimentoId: a.id,
    modeloId: `${plano.familia}:${indice}`,
    texto: [semPontoDobrado(comMaiuscula(frase)), depois].filter(Boolean).join(' '),
    desatualizado: false,
  }
}

export const emOrdem = (a: Acontecimento, b: Acontecimento) =>
  a.data.localeCompare(b.data) || a.criadoEm.localeCompare(b.criadoEm) || a.id.localeCompare(b.id)

/** Os textos que faltam, escritos do acontecimento mais antigo ao mais novo para não repetir modelo. */
export function escreverPendentes(
  acontecimentos: Acontecimento[],
  textos: Texto[],
  contextoDe: (a: Acontecimento) => Contexto,
): Texto[] {
  const escritos = new Map(textos.map((t) => [t.acontecimentoId, t]))
  const usados: string[] = []
  const novos: Texto[] = []
  for (const a of [...acontecimentos].sort(emOrdem)) {
    const existente = escritos.get(a.id)
    const t = existente ?? gerarTexto(a, usados, contextoDe(a))
    if (!t) continue
    usados.push(t.modeloId)
    if (!existente) novos.push(t)
  }
  return novos
}
