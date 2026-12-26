// Contrato do arquivo de importação gerado pelo leitor (leitor/tenerife_leitor).
import { z } from 'zod'

/** Rótulos do `position_map` do Scoutlas, sem SUB e RES, que o leitor descarta. */
export const POSICOES = [
  'GK', 'SW', 'RWB', 'RB', 'RCB', 'CB', 'LCB', 'LB', 'LWB', 'RDM', 'CDM', 'LDM', 'RM', 'RCM', 'CM', 'LCM', 'LM',
  'RAM', 'CAM', 'LAM', 'RF', 'CF', 'LF', 'RW', 'RS', 'ST', 'LS', 'LW',
] as const

export const ATRIBUTOS = [
  'acceleration', 'sprint_speed', 'agility', 'balance', 'jumping', 'strength', 'stamina', 'aggression',
  'interceptions', 'attacking_position', 'reactions', 'vision', 'composure', 'ball_control', 'crossing', 'curve',
  'defensive_awareness', 'dribbling', 'finishing', 'free_kick_accuracy', 'heading_accuracy', 'long_passing',
  'long_shots', 'penalties', 'short_passing', 'shot_power', 'sliding_tackle', 'standing_tackle', 'volleys',
  'gk_diving', 'gk_handling', 'gk_kicking', 'gk_positioning', 'gk_reflexes',
] as const

const inteiro = z.int()
const data = z.iso.date()
const posicao = z.enum(POSICOES)
const nota0a99 = inteiro.min(0).max(99)
const naoNegativo = z.number().min(0)
const valorDeAtributo = nota0a99.nullable()
const contagem = inteiro.min(0)
const atributos = z.object(
  Object.fromEntries(ATRIBUTOS.map((nome) => [nome, valorDeAtributo])) as Record<Atributo, typeof valorDeAtributo>,
)

export const esquemaCabecalho = z.object({
  formato: z.literal('tenerife-save'),
  versao: z.literal(2),
  edicao: z.literal('FC27'),
  geradoEm: z.iso.datetime({ offset: true }),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
})

export const esquemaJogador = z.object({
  id: inteiro,
  nome: z.string().nullable(),
  nascimento: data,
  genero: z.enum(['M', 'F']).nullable(),
  aposentado: z.boolean(),
  nacionalidadeId: inteiro.nullable(),
  posicoes: z.array(posicao),
  overall: nota0a99,
  potencial: nota0a99,
  atributos,
  playstyles: z.array(z.string()),
  playstylesPlus: z.array(z.string()),
  pe: z.enum(['direito', 'esquerdo']).nullable(),
  altura: inteiro.positive().nullable(),
  salario: naoNegativo.nullable(),
  clausula: naoNegativo.nullable(),
  contratoAte: inteiro.nullable(),
  // clubeId null com clube "Academia" é da base; os três campos de clube null é jogador livre.
  clubeId: inteiro.nullable(),
  clube: z.string().nullable(),
  liga: z.string().nullable(),
  donoId: inteiro.nullable(),
})

const { id, nascimento, overall, potencial } = esquemaJogador.shape

/** Uma linha como o leitor pode gravar. Sem um destes quatro campos, o site descarta o jogador. */
export const esquemaLinha = esquemaJogador.extend({
  id: id.nullable(),
  nascimento: nascimento.nullable(),
  overall: overall.nullable(),
  potencial: potencial.nullable(),
})

export const esquemaAtuacao = z.object({
  id: inteiro,
  minutos: contagem.max(150).nullable(),
  gols: contagem.max(30),
  assistencias: contagem.max(30),
  /** Vem para todos; só faz sentido mostrar o total de goleiros. */
  semSofrerGol: z.boolean(),
  nota: z.number().min(0).max(10).nullable(),
  /** Falso quando o save só tem a nota arredondada (fora das dez últimas). */
  notaExata: z.boolean(),
  posicao: inteiro.nullable(),
})

export const esquemaPartida = z.object({
  /** `data:competicao:adversarioId`; é o que impede contar a mesma partida duas vezes. */
  chave: z.string(),
  data,
  competicao: z.string(),
  competicaoNome: z.string().nullable(),
  tipo: z.enum(['liga', 'copa', 'amistoso']),
  rodada: inteiro.nullable(),
  mando: z.enum(['casa', 'fora']),
  adversarioId: inteiro,
  adversario: z.string().nullable(),
  golsPro: contagem.max(50),
  golsContra: contagem.max(50),
  atuacoes: z.array(esquemaAtuacao),
  /** Falso quando pode faltar a atuação de alguém (inclusive com gol contra). Ausente: não se sabe. */
  atuacoesCompletas: z.boolean().default(false),
})

export const esquemaLinhaTabela = z.object({
  clubeId: inteiro,
  clube: z.string().nullable(),
  posicao: contagem,
  jogos: contagem,
  vitorias: contagem,
  empates: contagem,
  derrotas: contagem,
  golsPro: contagem,
  golsContra: contagem,
  pontos: contagem,
})

const tipoDeJogo = z.enum(['liga', 'copa', 'amistoso'])
const tipoDeNegocio = z.enum(['venda', 'compra'])
const receitaOuDespesa = z.enum(['receita', 'despesa'])

/** Os nomes das contas que o leitor conhece; as outras vêm com categoria null. */
export const CATEGORIAS = ['vendaDeJogadores', 'bilheteria', 'carnes', 'premios', 'salarios', 'jogoEmCasa'] as const
/** Nome que o site não conhece vale como conta sem nome: não é motivo para recusar o arquivo. */
const categoria = z.enum(CATEGORIAS).nullable().catch(null)

export const esquemaProximoJogo = z.object({
  data,
  competicao: z.string(),
  competicaoNome: z.string().nullable(),
  tipo: tipoDeJogo,
  rodada: inteiro.nullable(),
  mando: z.enum(['casa', 'fora']),
  adversarioId: inteiro,
  adversario: z.string().nullable(),
})

/** Só as em aberto, e só do elenco. */
export const esquemaLesao = z.object({ id: inteiro, inicio: data.nullable(), retorno: data })

/** Proposta cujo comprador é o clube atual do jogador. Sem valor ou data: o save não diz qual proposta valeu. */
export const esquemaNegocio = z.object({
  id: inteiro,
  tipo: tipoDeNegocio,
  clubeId: inteiro,
  clube: z.string().nullable(),
  valor: naoNegativo.nullable(),
  data: data.nullable(),
  /** Por semana. */
  salarioNovo: naoNegativo.nullable(),
})

/** `estado` null: não se sabe se está aberta, foi recusada ou expirou. */
export const esquemaProposta = z.object({
  id: inteiro,
  tipo: tipoDeNegocio,
  clubeId: inteiro,
  clube: z.string().nullable(),
  valor: naoNegativo,
  data,
  estado: z.literal('aceita').nullable(),
})

export const esquemaTotalDaConta = z.object({
  codigo: inteiro, categoria, tipo: receitaOuDespesa.nullable(), valor: naoNegativo,
})
export const esquemaMovimento = z.object({
  data: data.nullable(), codigo: inteiro, categoria, tipo: receitaOuDespesa, valor: naoNegativo,
})
/** As contas do clube, que não são a verba de transferências. */
export const esquemaContas = z.object({
  /** Null: não lidos; os movimentos continuam valendo. */
  totais: z.array(esquemaTotalDaConta).nullable(),
  movimentos: z.array(esquemaMovimento),
  /** Falso: houve lançamentos antes dos listados. */
  movimentosCompletos: z.boolean(),
})

export const esquemaDados = z.object({
  dataCarreira: data,
  clubeId: z.literal(260),
  colunas: z.array(z.string()),
  linhas: z.array(z.array(z.unknown())),
  elencoIds: z.array(inteiro),
  inicioTemporada: z.array(z.object({ id: inteiro, overall: nota0a99, atributos })),
  partidas: z.array(esquemaPartida),
  /** Vazia quando o leitor não reconhece a tabela. */
  classificacao: z.array(esquemaLinhaTabela),
  /** Jogadores com alguma atuação da temporada que não pôde ser lida: os totais deles são parciais. */
  incompletos: z.array(inteiro).default(() => []),
  /** Jogos encerrados do clube que o leitor não conseguiu exportar. */
  jogosNaoLidos: z
    .array(z.object({ data, tipo: z.enum(['liga', 'copa', 'amistoso']).nullable() }))
    .default(() => []),
  /** Falso quando toda a área de estatísticas veio vazia porque não pôde ser lida. */
  estatisticasLidas: z.boolean().default(false),
  /** Frases do leitor para mostrar na prévia. */
  avisos: z.array(z.string().max(200)).default(() => []),
  /** Número da camisa, só do elenco. */
  numeros: z.array(z.object({ id: inteiro, numero: inteiro.min(1).max(99) })).default(() => []),
  /** Orçamento de transferências atual. As três verbas valem null quando o leitor não as acha. */
  verba: naoNegativo.nullable().default(null),
  /** Verba de transferências no começo da temporada. */
  verbaInicial: naoNegativo.nullable().default(null),
  /** Verba semanal de salários. */
  verbaSalarial: naoNegativo.nullable().default(null),
  // Nos cinco abaixo, null é área não reconhecida, vazio é lida e sem nada, e ausente é leitor antigo.
  proximosJogos: z.array(esquemaProximoJogo).nullable().optional(),
  lesoes: z.array(esquemaLesao).nullable().optional(),
  propostas: z.array(esquemaProposta).nullable().optional(),
  negocios: z.array(esquemaNegocio).nullable().optional(),
  contas: esquemaContas.nullable().optional(),
})

export type Posicao = (typeof POSICOES)[number]
export type Atributo = (typeof ATRIBUTOS)[number]
export type Atributos = Record<Atributo, number | null>
export type Cabecalho = z.infer<typeof esquemaCabecalho>
export type JogadorSave = z.infer<typeof esquemaJogador>
export type DadosSave = z.infer<typeof esquemaDados>
export type PartidaSave = DadosSave['partidas'][number]
export type AtuacaoSave = PartidaSave['atuacoes'][number]
/** As áreas que versões antigas do leitor não traziam. */
export const AREAS_DO_SAVE = ['proximosJogos', 'lesoes', 'propostas', 'negocios', 'contas'] as const
export type AreaDoSave = (typeof AREAS_DO_SAVE)[number]
export type ProximoJogo = z.infer<typeof esquemaProximoJogo>
export type Lesao = z.infer<typeof esquemaLesao>
export type NegocioDoSave = z.infer<typeof esquemaNegocio>
export type PropostaDoSave = z.infer<typeof esquemaProposta>
export type Contas = z.infer<typeof esquemaContas>
export type LinhaTabela = DadosSave['classificacao'][number]
