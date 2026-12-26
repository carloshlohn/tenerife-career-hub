// Único lugar dos tipos guardados no navegador. Dado ausente é null, nunca zero.
import type { AreaDoSave, Atributo, AtuacaoSave, DadosSave, JogadorSave, LinhaTabela } from '../contrato/arquivoSave'

export type Natureza = 'real' | 'jogo' | 'ficcao'
export type Entrada = 'manual' | 'importada' | 'gerada'

export interface Registro {
  id: string
  natureza: Natureza
  entrada: Entrada
  fonte: string | null
  /** Data e hora ISO. */
  criadoEm: string
  arquivado: boolean
}

/** Um registro a gravar: sem `arquivado`, vale false. */
export type NovoRegistro<T extends Registro> = Omit<T, 'arquivado'> & { arquivado?: boolean }

/** Campos comuns de um registro novo. Para chave fixa, sobrescreva o `id`. */
export function novoRegistro(natureza: Natureza, entrada: Entrada, fonte: string | null = null): Registro {
  return { id: crypto.randomUUID(), natureza, entrada, fonte, criadoEm: new Date().toISOString(), arquivado: false }
}

// Jogadores. `jogadorId` é o ID do jogo (negativo para o cadastrado à mão). O jogo pode reaproveitar um ID
// com outra data de nascimento, então o que distingue um jogador é a chave abaixo.
// O ID do cadastrado à mão é só dele: a chave não muda quando o nascimento é preenchido depois.
export function chaveJogador(jogadorId: number, nascimento: string | null): string {
  return `${jogadorId}:${jogadorId < 0 ? 'manual' : (nascimento ?? 'manual')}`
}

export interface RefJogador {
  jogadorId: number
  jogadorChave: string
}

/**
 * O jogador do save ou o cadastrado à mão, que pode não ter nascimento nem potencial.
 * Todo JogadorSave serve como DadosJogador.
 */
export type DadosJogador = Omit<JogadorSave, 'nascimento' | 'potencial'> & {
  nascimento: string | null
  potencial: number | null
  /** Idade digitada no cadastro manual, quando não há data de nascimento. */
  idadeInformada?: number | null
}

/** `id` é `chaveJogador(jogadorId, jogador.nascimento)`; `jogador.id` repete o `jogadorId`. */
export interface Jogador extends Registro {
  jogadorId: number
  jogador: DadosJogador
  noElenco: boolean
  /** Número da camisa no clube; null se o save não o traz. */
  numero: number | null
  /** Nome corrigido pelo usuário. Vale sobre o do save em todas as importações. */
  nomeCorrigido: string | null
  /** Nomes que o jogo mostrava antes: um negócio digitado pode usar um deles. */
  apelidos?: string[]
}

/** Fotografia datada de uma importação. `id` sugerido: `${jogadorChave}:${data}`. */
export interface Foto extends Registro, RefJogador {
  data: string
  temporadaId: string
  jogador: JogadorSave
}

/** A base de busca: um registro só, guardado compactado. */
export interface Base extends Registro {
  id: 'base'
  dataCarreira: string
  jogadores: JogadorSave[]
  /** Por chave, os nomes que cada um teve em importações anteriores. */
  nomesAntigos?: Record<string, string[]>
}

/** As áreas novas do save (`AREAS_DO_SAVE`) são opcionais: faltam no que foi importado de um leitor antigo. */
export interface Importacao extends Registro, Pick<DadosSave, AreaDoSave> {
  dataCarreira: string
  geradoEm: string
  sha256: string
  temporadaId: string
  /** Linhas do arquivo sem o mínimo para o site usar. */
  descartados: number
  /** `jogadorId` de quem tem totais parciais nesta importação. */
  incompletos: number[]
  /** Jogos do clube que o save não deixou ler: com eles, os totais são parciais. */
  jogosNaoLidos: DadosSave['jogosNaoLidos']
  /** Falso: o save veio sem estatísticas, e os totais da temporada são parciais até outro com elas. */
  estatisticasLidas: boolean
  /** `jogadorChave` de quem o clube tinha emprestado a outro nesta importação. */
  cedidos: string[]
  /** Frases do leitor sobre o que não pôde ser lido. */
  avisos: string[]
  /** Verbas do clube na data do save. Null ou ausente: o save não as trouxe. */
  verba?: number | null
  verbaInicial?: number | null
  /** Por semana. */
  verbaSalarial?: number | null
}

// Temporada e jogos.
/** A tabela da liga numa importação. `id` sugerido: o da importação. */
export interface Classificacao extends Registro {
  /** Data da carreira na importação. */
  data: string
  temporadaId: string
  linhas: LinhaTabela[]
}

export interface ResumoTemporada {
  jogos: number
  vitorias: number
  empates: number
  derrotas: number
  golsPro: number
  golsContra: number
  posicao: number | null
  /** Faltavam jogos ao gravar: os números nunca aparecem como fechados. */
  parcial?: boolean
}

export interface Temporada extends Registro {
  inicio: string
  fim: string | null
  encerrada: boolean
  resumo: ResumoTemporada | null
  /** Posição na liga digitada; a classificação do save vence. */
  posicaoDigitada: number | null
  verbaTransferencias: number | null
  /** A carreira passou desta temporada sem um save do fim dela: os totais nunca aparecem como fechados. */
  fimNaoImportado?: boolean
}

export const FORMACOES = ['4-4-2', '4-2-3-1', '4-3-3', '4-1-4-1', '3-5-2', '5-3-2'] as const
export type Formacao = (typeof FORMACOES)[number]

/** Posição no campo (nome definido pela tela) e o `jogadorId` que a ocupa. */
export type Titulares = Record<string, number | null>

export interface Tatica extends Registro {
  nome: string
  formacao: Formacao
  titulares: Titulares
  ativa: boolean
}

/** Cópia feita no jogo: mudar a tática depois não altera o passado. */
export interface Escalacao {
  formacao: Formacao
  titulares: Titulares
  /** Chave de cada titular, pelas mesmas posições de `titulares`. */
  jogadorChaves?: Record<string, string | null>
}

/** A atuação do arquivo, com o jogador identificado pela chave: o jogo pode reaproveitar o ID. */
export type Atuacao = Omit<AtuacaoSave, 'id'> & RefJogador

export interface Partida extends Registro {
  /** `chave` da partida no save, para não repetir; null na registrada à mão. */
  chaveSave: string | null
  /** O que cada jogador do elenco fez, vindo do save; vazia na registrada à mão. */
  atuacoes: Atuacao[]
  /** Falso quando pode faltar alguém em `atuacoes`: o total nunca é mostrado como fechado. */
  atuacoesCompletas: boolean
  temporadaId: string
  adversario: string
  mando: 'casa' | 'fora'
  competicao: string
  tipo: 'liga' | 'copa' | 'amistoso'
  data: string | null
  rodada: number | null
  golsPro: number | null
  golsContra: number | null
  escalacao: Escalacao | null
  gols: {
    jogadorId: number
    jogadorChave?: string
    assistenciaId: number | null
    assistenciaChave?: string
    minuto: number | null
  }[]
  lesoes: { jogadorId: number; jogadorChave?: string; descricao: string | null }[]
  cartoes: { jogadorId: number; jogadorChave?: string; cor: 'amarelo' | 'vermelho'; minuto: number | null }[]
  sliderVersaoId: string | null
  /** O que o usuário anotou sobre o jogo. */
  observacao?: string | null
  /** Sem placar: marcado para completar depois. */
  rascunho: boolean
}

// Mercado. Valores em euros.
/** Os dados do jogador observado ficam em `jogadores`. */
export interface Observado extends Registro, RefJogador {
  prioridade: 'alta' | 'media' | 'baixa'
  /** Preço que o usuário descobriu no jogo. */
  preco: number | null
  precoMaximo: number | null
  anotacao: string | null
}

export interface Transferencia extends Registro {
  jogadorId: number
  jogadorChave?: string
  nome: string | null
  sentido: 'entrada' | 'saida'
  tipo: 'compra' | 'venda' | 'emprestimo' | 'livre'
  valor: number | null
  salario: number | null
  clube: string | null
  data: string
  temporadaId: string
  janela: 'verao' | 'inverno'
  justificativa: string | null
  /** Nos negócios digitados: se a verba do último save, na hora do registro, já o contava. */
  naVerbaDoSave?: boolean
}

export interface Lancamento extends Registro {
  temporadaId: string
  tipo: 'compra' | 'venda' | 'outro'
  /** Compra e venda são positivos; em "outro", negativo é saída. */
  valor: number
  descricao: string | null
  data: string
  transferenciaId: string | null
}

export type RegraAlerta = 'saldo' | 'emprestados' | 'veteranos' | 'salario' | 'encaixe' | 'vendaProtegida'

export interface Alerta extends Registro {
  regra: RegraAlerta
  mensagem: string
  /** Os números que causaram o alerta. */
  dados: Record<string, unknown>
  transferenciaId: string | null
  temporadaId: string
  data: string
  justificativa: string | null
}

export interface Meta extends Registro {
  temporadaId: string
  descricao: string
  situacao: 'aberta' | 'cumprida' | 'naoCumprida'
}

// Sliders.
export interface VersaoSliders extends Registro {
  nome: string
  /** Conjunto pronto de onde a versão foi copiada. */
  conjuntoId: string
  dificuldade: string
  minutosPorTempo: number | null
  valores: Record<string, { usuario: number | null; cpu: number | null }>
  ativa: boolean
}

// História.
export type TipoAcontecimento =
  | 'resultado'
  | 'sequencia'
  | 'transferencia'
  | 'alerta'
  | 'meta'
  | 'marco'
  | 'fimDeTemporada'

export interface Acontecimento extends Registro {
  tipo: TipoAcontecimento
  data: string
  temporadaId: string
  /** `id` do registro que gerou o acontecimento. */
  refId: string
  dados: Record<string, unknown>
}

export interface Texto extends Registro {
  acontecimentoId: string
  modeloId: string
  texto: string
  desatualizado: boolean
}

export type Funcao =
  | 'goleiro'
  | 'zagueiro'
  | 'lateral'
  | 'volante'
  | 'meiaCentral'
  | 'meiaAberto'
  | 'meiaOfensivo'
  | 'atacante'

export type PesosPorFuncao = Record<Funcao, Partial<Record<Atributo, number>>>

/** Limites da filosofia que geram alerta. */
export interface LimitesFilosofia {
  maximoEmprestados: number
  /** Reforços com 30 anos ou mais na temporada. */
  maximoReforcos30: number
  exigirSaldoNaoNegativo: boolean
  /** `jogadorId` dos que não devem ser vendidos na primeira temporada. */
  protegidos: number[]
}

export const LIMITES_PADRAO: LimitesFilosofia = {
  maximoEmprestados: 3,
  maximoReforcos30: 2,
  exigirSaldoNaoNegativo: true,
  protegidos: [277683, 72427],
}

/** Símbolo mostrado nos valores; o número é o do jogo, sem conversão. */
export const MOEDAS = ['$', '€', '£'] as const
export type Moeda = (typeof MOEDAS)[number]
export const MOEDA_PADRAO: Moeda = '$'

/** `id` e tipo do `valor` das preferências que têm formato próprio. */
export interface ValoresPreferencia {
  pesos: PesosPorFuncao
  filosofia: LimitesFilosofia
  moeda: Moeda
}

/** O `id` é o nome da preferência (por exemplo, "treinador"). */
export interface Preferencia extends Registro {
  valor: unknown
}
