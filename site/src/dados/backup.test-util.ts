// Um registro inventado de cada repositório, com os campos opcionais preenchidos.
import { ATRIBUTOS, type Atributos, type JogadorSave } from '../contrato/arquivoSave'
import type { Pasta } from './backup'
import { LIMITES_PADRAO, novoRegistro, type Partida } from './modelos'

const registro = (id: string) => ({ ...novoRegistro('jogo', 'manual', 'inventada'), id })
const ref = { jogadorId: 7, jogadorChave: '7:2000-01-01' }

const jogador: JogadorSave = {
  id: 7, nome: 'Inventado Sete', nascimento: '2000-01-01', genero: 'M', aposentado: false, nacionalidadeId: 45,
  posicoes: ['CDM'], overall: 60, potencial: 70,
  atributos: Object.fromEntries(ATRIBUTOS.map((a, i) => [a, i % 2 ? 50 : null])) as Atributos,
  playstyles: ['Interceptação'], playstylesPlus: [], pe: 'direito', altura: 180, salario: 1000, clausula: null,
  contratoAte: 2028, clubeId: 260, clube: 'Clube Inventado', liga: 'Liga Inventada', donoId: null,
}

export const partida = (id: string, criadoEm: string): Partida => ({
  ...registro(id),
  criadoEm,
  chaveSave: '2026-08-20:C54:1',
  atuacoes: [
    { ...ref, minutos: 90, gols: 1, assistencias: 0, semSofrerGol: false, nota: 7.4, notaExata: true, posicao: 10 },
  ],
  atuacoesCompletas: false,
  temporadaId: 't1',
  adversario: 'Rival',
  mando: 'casa',
  competicao: 'Liga',
  tipo: 'liga',
  data: '2026-08-20',
  rodada: 1,
  golsPro: 1,
  golsContra: 0,
  escalacao: { formacao: '4-4-2', titulares: { gol: 7, ataque: null }, jogadorChaves: { gol: ref.jogadorChave } },
  gols: [{ ...ref, assistenciaId: 8, assistenciaChave: '8:x', minuto: 10 }],
  lesoes: [{ ...ref, descricao: null }],
  cartoes: [{ ...ref, cor: 'amarelo', minuto: 30 }],
  sliderVersaoId: 's1',
  observacao: 'virada no fim',
  rascunho: false,
})

export function exemplos() {
  const temporada = { temporadaId: 't1', data: '2026-08-20' }
  return {
    jogadores: {
      ...registro(ref.jogadorChave),
      jogadorId: 7,
      jogador: { ...jogador, idadeInformada: null },
      noElenco: true,
      numero: 7,
      nomeCorrigido: 'Sete',
    },
    fotos: { ...registro('f1'), ...ref, ...temporada, jogador },
    classificacoes: {
      ...registro('c1'),
      ...temporada,
      linhas: [
        { clubeId: 260, clube: null, posicao: 1, jogos: 1, vitorias: 1, empates: 0, derrotas: 0, golsPro: 1, golsContra: 0, pontos: 3 },
      ],
    },
    importacoes: {
      ...registro('i1'),
      dataCarreira: '2026-08-20',
      geradoEm: '2026-08-20T10:00:00-03:00',
      sha256: 'a'.repeat(64),
      temporadaId: 't1',
      descartados: 0,
      incompletos: [7], jogosNaoLidos: [{ data: '2026-08-20', tipo: 'liga' }], estatisticasLidas: true, cedidos: [],
      avisos: ['Estatísticas incompletas.'],
      verba: 1_000_000, verbaInicial: null, verbaSalarial: 19_000,
      proximosJogos: [{
        data: '2026-08-28', competicao: 'C54', competicaoNome: null, tipo: 'liga' as const, rodada: null, mando: 'fora' as const,
        adversarioId: 9, adversario: 'Rival B',
      }],
      lesoes: [{ id: 7, inicio: null, retorno: '2026-09-02' }],
      propostas: [{ id: 7, tipo: 'venda' as const, clubeId: 9, clube: null, valor: 5, data: '2026-08-01', estado: null }],
      negocios: [{ id: 7, tipo: 'compra' as const, clubeId: 9, clube: null, valor: null, data: null, salarioNovo: null }],
      contas: {
        totais: null, movimentosCompletos: false,
        movimentos: [{ data: null, codigo: 13, categoria: null, tipo: 'receita' as const, valor: 90 }],
      },
    },
    temporadas: {
      ...registro('t1'),
      inicio: '2026-07-01',
      fim: null,
      encerrada: false,
      resumo: { jogos: 1, vitorias: 1, empates: 0, derrotas: 0, golsPro: 1, golsContra: 0, posicao: null },
      posicaoDigitada: null,
      verbaTransferencias: 2_000_000,
      fimNaoImportado: true,
    },
    partidas: partida('p1', '2026-08-20T10:00:00.000Z'),
    taticas: { ...registro('ta1'), nome: 'Base', formacao: '4-4-2' as const, titulares: { gol: 7 }, ativa: true },
    observados: { ...registro('o1'), ...ref, prioridade: 'alta' as const, preco: null, precoMaximo: 10, anotacao: 'ver' },
    transferencias: {
      ...registro('tr1'),
      ...ref,
      ...temporada,
      nome: null,
      sentido: 'entrada' as const,
      tipo: 'compra' as const,
      valor: 10,
      salario: null,
      clube: null,
      janela: 'verao' as const,
      justificativa: null,
    },
    lancamentos: { ...registro('l1'), ...temporada, tipo: 'outro' as const, valor: -5, descricao: null, transferenciaId: 'tr1' },
    alertas: {
      ...registro('a1'),
      ...temporada,
      regra: 'saldo' as const,
      mensagem: 'Saldo negativo',
      dados: { saldo: -5, nomes: ['x'] },
      transferenciaId: null,
      justificativa: null,
    },
    metas: { ...registro('m1'), temporadaId: 't1', descricao: 'Subir', situacao: 'aberta' as const },
    sliders: {
      ...registro('s1'),
      nome: 'Meu',
      conjuntoId: 'padrao',
      dificuldade: 'Lenda',
      minutosPorTempo: 6,
      valores: { velocidade: { usuario: 50, cpu: null } },
      ativa: true,
    },
    acontecimentos: { ...registro('ac1'), ...temporada, tipo: 'resultado' as const, refId: 'p1', dados: { gols: 1 } },
    textos: { ...registro('tx1'), acontecimentoId: 'ac1', modeloId: 'm1', texto: 'Vitória.', desatualizado: false },
    preferencias: { ...registro('filosofia'), valor: LIMITES_PADRAO },
  }
}

/** Uma pasta em memória com a parte da File System Access que o backup usa. */
export function pastaFalsa(iniciais: Record<string, string> = {}) {
  const arquivos = new Map(Object.entries(iniciais))
  const pasta = {
    name: 'Cópias',
    arquivos,
    falharAoGravar: false,
    falharAoAbrir: false,
    queryPermission: async () => 'granted' as const,
    requestPermission: async () => 'granted' as const,
    // Como no navegador, o arquivo passa a existir, vazio, antes da primeira escrita.
    getFileHandle: async (nome: string, opcoes?: { create: boolean }) => {
      if (!arquivos.has(nome)) {
        if (!opcoes?.create) throw new DOMException('não existe', 'NotFoundError')
        arquivos.set(nome, '')
      }
      return {
        getFile: async () => ({ size: arquivos.get(nome)!.length }),
        createWritable: async () => {
          if (pasta.falharAoAbrir) throw new DOMException('negado', 'NotAllowedError')
          let texto = ''
          return {
            write: async (dados: Blob) => {
              if (pasta.falharAoGravar) throw new DOMException('cheio', 'QuotaExceededError')
              texto = await dados.text()
            },
            close: async () => void arquivos.set(nome, texto),
            abort: async () => {},
          }
        },
      }
    },
    removeEntry: async (nome: string) => void arquivos.delete(nome),
    async *keys() {
      yield* [...arquivos.keys()]
    },
  } satisfies Pasta & Record<string, unknown>
  return pasta
}
