// Os conjuntos prontos, transcritos das fontes. Valor que a fonte não confirma é null.

export interface Slider {
  chave: string
  /** Tradução nossa: os nomes do menu em português não foram conferidos no jogo. */
  nome: string
  /** Nome como está nas fontes. */
  ingles: string
  /** O jogo não tem este controle para a CPU. */
  soUsuario?: boolean
}

export interface ValorSlider {
  usuario: number | null
  cpu: number | null
}

export interface Conjunto {
  id: string
  nome: string
  autor: string
  fonte: string
  /** AAAA-MM-DD da publicação. */
  data: string
  dificuldade: string
  duracao: string
  /** null quando a fonte dá um intervalo. */
  minutosPorTempo: number | null
  /** Ajustes de fora das listas de usuário e CPU. */
  ajustes: { chave: string; nome: string; valor: string }[]
  observacoes: string[]
  valores: Record<string, ValorSlider>
}

// Cada linha: chave, nome, inglês, V5 Classe Mundial, V5 Lendário, Operation Sports V2.0 (usuário/CPU).
type Linha = [string, string, string, string, string, string]

const TABELA: [grupo: string, linhas: Linha[]][] = [
  ['Velocidade', [
    ['sprintSpeed', 'Velocidade de pique', 'Sprint Speed', '36/36', '36/36', '34/45'],
    ['acceleration', 'Aceleração', 'Acceleration', '49/49', '49/49', '50/52'],
  ]],
  ['Finalização', [
    ['regularShotError', 'Erro de chute normal', 'Regular Shot Error', '60/60', '60/61', '65/55'],
    ['regularShotSpeed', 'Velocidade de chute normal', 'Regular Shot Speed', '49/49', '49/49', '49/49'],
    ['finesseShotError', 'Erro de chute colocado', 'Finesse Shot Error', '62/62', '62/65', '65/50'],
    ['finesseShotSpeed', 'Velocidade de chute colocado', 'Finesse Shot Speed', '48/48', '48/48', '52/52'],
    ['chipShotError', 'Erro de cavadinha', 'Chip Shot Error', '65/65', '65/68', '55/55'],
    ['chipShotHeight', 'Altura da cavadinha', 'Chip Shot Height', '50/50', '50/50', '40/40'],
    ['lowDrivenShotError', 'Erro de chute rasteiro forte', 'Low Driven Shot Error', '58/58', '58/60', '60/50'],
    ['lowDrivenShotSpeed', 'Velocidade de chute rasteiro forte', 'Low Driven Shot Speed', '50/50', '50/50', '50/50'],
    ['powerShotError', 'Erro de chute potente', 'Power Shot Error', '55/55', '55/57', '60/55'],
    ['powerShotSpeed', 'Velocidade de chute potente', 'Power Shot Speed', '50/50', '50/50', '50/50'],
    ['headerShotError', 'Erro de cabeceio a gol', 'Header Shot Error', '40/40', '40/40', '65/55'],
  ]],
  ['Passes e cruzamentos', [
    ['normalGroundPassError', 'Erro de passe rasteiro', 'Normal Ground Pass Error', '55/60', '55/60', '65/45'],
    ['normalGroundPassSpeed', 'Velocidade de passe rasteiro', 'Normal Ground Pass Speed', '45/45', '45/45', '42/45'],
    ['headerPassError', 'Erro de passe de cabeça', 'Header Pass Error', '80/80', '80/80', '70/60'],
    ['throughGroundPassError', 'Erro de passe rasteiro em profundidade', 'Through Ground Pass Error', '58/58', '58/61', '62/40'],
    ['throughGroundPassSpeed', 'Velocidade de passe rasteiro em profundidade', 'Through Ground Pass Speed', '38/38', '38/38', '52/52'],
    ['lobbedThroughPassError', 'Erro de passe alto em profundidade', 'Lobbed Through Pass Error', '58/58', '58/61', '65/40'],
    ['lobbedThroughPassHeight', 'Altura de passe alto em profundidade', 'Lobbed Through Pass Height', '44/44', '44/44', '38/38'],
    ['regularLobPassError', 'Erro de passe por cobertura', 'Regular Lob Pass Error', '58/58', '58/60', '65/40'],
    ['regularLobPassHeight', 'Altura de passe por cobertura', 'Regular Lob Pass Height', '44/44', '44/44', '38/38'],
    ['crossError', 'Erro de cruzamento', 'Cross Error', '40/40', '40/40', '55/30'],
    ['crossHeight', 'Altura de cruzamento', 'Cross Height', '50/50', '50/50', '42/42'],
  ]],
  ['Posicionamento da equipe', [
    ['marking', 'Marcação', 'Marking', '58/60', '58/58', '75/75'],
    ['runFrequency', 'Frequência de corridas', 'Run Frequency', '45/45', '45/45', '—/—'],
    ['lineHeight', 'Altura da linha', 'Line Height', '58/58', '58/58', '85/85'],
    ['lineLength', 'Comprimento da linha', 'Line Length', '38/38', '38/38', '25/25'],
    ['lineWidth', 'Largura da linha', 'Line Width', '50/50', '50/50', '48/48'],
    ['fullbackPositioning', 'Posicionamento dos laterais', 'Fullback Positioning', '70/70', '70/70', '75/75'],
  ]],
  ['Lesões e goleiro', [
    ['injuryFrequency', 'Frequência de lesões', 'Injury Frequency', '75/75', '75/75', '68/68'],
    ['injurySeverity', 'Gravidade das lesões', 'Injury Severity', '30/30', '30/30', '40/40'],
    ['goalkeeperAbility', 'Habilidade do goleiro', 'Goalkeeper Ability', '50/50', '50/50', '40/45'],
    ['gkDeflectionError', 'Erro de desvio do goleiro', 'GK Deflection Error', '92/92', '92/92', '5/5'],
  ]],
  ['Domínio, drible e defesa', [
    ['powerBar', 'Barra de força', 'Power Bar', '50/—', '50/—', '—/—'],
    ['firstTouchControlError', 'Erro no primeiro toque', 'First-Touch Control Error', '72/75', '72/75', '80/62'],
    ['interceptError', 'Erro de interceptação', 'Intercept Error', '90/90', '90/90', '80/50'],
    ['ballDeflectionError', 'Erro de desvio da bola', 'Ball Deflection Error', '98/98', '98/98', '80/50'],
    ['jogDribbling', 'Drible em trote', 'Jog Dribbling', '50/50', '50/50', '45/45'],
    ['sprintDribbling', 'Drible em pique', 'Sprint Dribbling', '50/50', '50/50', '50/50'],
    ['controlledSprintDribbling', 'Drible em pique controlado', 'Controlled Sprint Dribbling', '50/50', '50/50', '45/45'],
    ['tackleAssistance', 'Assistência de desarme', 'Tackle Assistance', '42/45', '42/45', '55/55'],
    ['physicalityImpact', 'Impacto do físico', 'Physicality Impact', '70/70', '70/70', '85/85'],
    ['regularJockeySpeed', 'Velocidade de contenção', 'Regular Jockey Speed', '50/50', '50/50', '50/50'],
    ['sprintJockeySpeed', 'Velocidade de contenção em pique', 'Sprint Jockey Speed', '52/52', '52/52', '50/50'],
  ]],
]

export const GRUPOS: { nome: string; sliders: Slider[] }[] = TABELA.map(([nome, linhas]) => ({
  nome,
  sliders: linhas.map(([chave, nome, ingles]) => ({
    chave,
    nome,
    ingles,
    ...(chave === 'powerBar' && { soUsuario: true }),
  })),
}))

export const SLIDERS: Slider[] = GRUPOS.flatMap((g) => g.sliders)

const numero = (texto: string) => (texto === '—' ? null : Number(texto))

function valores(coluna: 3 | 4 | 5): Record<string, ValorSlider> {
  return Object.fromEntries(
    TABELA.flatMap(([, linhas]) => linhas).map((linha) => {
      const [usuario, cpu] = linha[coluna].split('/') as [string, string]
      return [linha[0], { usuario: numero(usuario), cpu: numero(cpu) }]
    }),
  )
}

const PERSONALIZADO = { chave: 'tipoDeJogabilidade', nome: 'Tipo de jogabilidade (para liberar os sliders)', valor: 'Personalizado' }

const V5 = {
  autor: 'Andreas Wilsdorf, produtor do modo carreira (não é um conjunto oficial da EA)',
  fonte: 'https://www.moddingway.com/news/10225/ea-fc-27-career-mode-producer-shares-authentic-sliders-v5',
  data: '2026-09-19',
  duracao: '6 minutos',
  minutosPorTempo: 6,
  observacoes: ['Testado no PS5: no PC a sensação pode ser outra.'],
}

const ajustesV5 = (dificuldade: string): Conjunto['ajustes'] => [
  PERSONALIZADO,
  { chave: 'dificuldade', nome: 'Dificuldade', valor: dificuldade },
  { chave: 'duracao', nome: 'Duração de cada tempo', valor: '6 minutos' },
  { chave: 'comportamentoDaIa', nome: 'Comportamento da IA', valor: 'Tático' },
  { chave: 'dificuldadeNoJogador', nome: 'Dificuldade baseada no jogador', valor: 'Ligada' },
  { chave: 'modoCompetidor', nome: 'Modo competidor', valor: 'Desligado' },
  { chave: 'geralErroDeChute', nome: 'Todos os erros de chute', valor: '50' },
  { chave: 'geralVelocidadeDeChute', nome: 'Velocidade/altura de chute', valor: '50' },
  { chave: 'geralErroDePasse', nome: 'Todos os erros de passe', valor: '50' },
  { chave: 'geralVelocidadeDePasse', nome: 'Velocidade/altura de passe', valor: '50' },
]

export const CONJUNTOS: Conjunto[] = [
  {
    ...V5,
    id: 'v5-classe-mundial',
    nome: 'V5 Classe Mundial',
    dificuldade: 'Classe Mundial',
    ajustes: ajustesV5('Classe Mundial'),
    valores: valores(3),
  },
  {
    ...V5,
    id: 'v5-lendario',
    nome: 'V5 Lendário',
    dificuldade: 'Lendário',
    ajustes: ajustesV5('Lendário'),
    valores: valores(4),
  },
  {
    id: 'os-v2-profissional',
    nome: 'Operation Sports V2.0 Profissional',
    autor: 'Matt10 e testadores do Discord da Operation Sports, em artigo de AJ Churchill (Outsider Gaming)',
    fonte: 'https://outsidergaming.com/fc-27-sliders/',
    data: '2026-12-07',
    dificuldade: 'Profissional',
    duracao: '10 a 15 minutos',
    minutosPorTempo: null,
    ajustes: [
      PERSONALIZADO,
      { chave: 'dificuldade', nome: 'Dificuldade', valor: 'Profissional' },
      { chave: 'duracao', nome: 'Duração de cada tempo', valor: '10 a 15 minutos' },
      { chave: 'clima', nome: 'Efeitos de clima', valor: 'Desligados' },
    ],
    observacoes: [
      'Frequência de corridas e barra de força ficaram sem valor: a fonte não os confirma.',
      'A fonte tem uma variação para tempos de 6 a 8 minutos, que não está aqui.',
    ],
    valores: valores(5),
  },
]
