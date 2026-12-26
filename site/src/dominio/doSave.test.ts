import { describe, expect, test } from 'vitest'
import type { Contas, ProximoJogo } from '../contrato/arquivoSave'
import { partida } from '../dados/backup.test-util'
import { novoRegistro, type Importacao, type Partida } from '../dados/modelos'
import { necessidades, sugerir } from './busca'
import { resumirContas } from './contas'
import { ausenciaLonga, ausenciasLongas, lesionadosEm, observarDisponiveis, titularesDisponiveis, ultimoConhecido } from './disponiveis'
import { fimDaJanela } from './calendario'
import { atributos, jogador } from './fabrica.test-util'
import { FORMACOES } from './formacoes'
import { PERFIS } from './perfis'
import { lerPropostas } from './propostas'
import { proximosJogos } from './proximos'

const importacao = (dataCarreira: string, mudanca: Partial<Importacao>): Importacao => ({
  ...novoRegistro('jogo', 'importada'), dataCarreira, geradoEm: '', sha256: '', temporadaId: 't1', descartados: 0, incompletos: [],
  jogosNaoLidos: [], estatisticasLidas: true, cedidos: [], avisos: [], ...mudanca,
})

test('vale a área do save mais novo que a trouxe', () => {
  const antigo = importacao('2030-08-01', { lesoes: [{ id: 1, inicio: null, retorno: '2030-10-01' }], propostas: [] })
  const novo = importacao('2030-08-20', { lesoes: null })
  expect(ultimoConhecido([novo, antigo], 'lesoes')).toHaveLength(1)
  expect(ultimoConhecido([novo, antigo], 'propostas')).toEqual([])
  expect(ultimoConhecido([novo, antigo], 'contas')).toBeNull()
})

describe('lesões', () => {
  test('no dia do retorno já não conta como lesionado', () => {
    const saves = [importacao('2030-08-01', { lesoes: [{ id: 1, inicio: null, retorno: '2030-08-10' }] })]
    expect([...lesionadosEm(saves, '2030-08-09').keys()]).toEqual([1])
    expect(lesionadosEm(saves, '2030-08-10').size).toBe(0)
  })

  test('ausência longa: volta depois do fim da janela aberta ou em mais de 60 dias', () => {
    expect([fimDaJanela('2030-07-01'), fimDaJanela('2030-08-31'), fimDaJanela('2030-09-01'), fimDaJanela('2031-01-15')])
      .toEqual(['2030-08-31', '2030-08-31', null, '2031-01-31'])
    const longa = (hoje: string, retorno: string) => ausenciaLonga({ id: 1, inicio: null, retorno }, hoje)
    expect(longa('2030-08-20', '2030-08-31')).toBe(false)
    expect(longa('2030-08-20', '2030-09-01')).toBe(true)
    expect(longa('2030-10-01', '2030-11-30')).toBe(false)
    expect(longa('2030-10-01', '2030-12-01')).toBe(true)
    expect(longa('2030-07-01', '2030-08-30')).toBe(false)
  })

  // Dois zagueiros titulares e um reserva; o melhor deles se machuca.
  const vagas = FORMACOES['4-4-2']
  const zagueiros = vagas.filter((v) => v.posicao === 'CB')
  const [A, B] = [zagueiros[0]!.chave, zagueiros[1]!.chave]
  const zagueiro = (id: number, nivel: number, mudanca = {}) =>
    jogador(id, { nome: `Zagueiro ${id}`, posicoes: ['CB'], atributos: atributos(nivel), overall: nivel, contratoAte: 2035, salario: 1000, ...mudanca })
  const elenco = [zagueiro(1, 72), zagueiro(2, 66), zagueiro(3, 60)]
  const titulares = { [A]: 1, [B]: 2 }
  const hoje = '2030-08-17'
  const longe = new Map([[1, { id: 1, inicio: '2030-07-25', retorno: '2031-01-09' }]])
  const ctx = { hoje, elencoIds: new Set([1, 2, 3]), pesos: PERFIS, lesionados: longe, verba: 3_000_000 }

  test('a escalação põe no lugar dele o melhor disponível e não mexe no resto', () => {
    expect(titularesDisponiveis(vagas, titulares, elenco, longe, PERFIS)).toMatchObject({ [A]: 3, [B]: 2 })
    // Quem saiu do clube também abre a vaga; a que o usuário deixou vazia continua vazia.
    expect(titularesDisponiveis(vagas, { [A]: 99, [B]: null }, elenco, new Map(), PERFIS)).toMatchObject({ [A]: 1, [B]: null })
  })

  test('titular fora por muito tempo gera a necessidade de cobrir, com os três caminhos', () => {
    const [primeira, ...outras] = necessidades(elenco, titulares, vagas, ctx)
    expect(primeira).toMatchObject({ tipo: 'cobertura', posicao: 'CB', referencia: { id: 1 }, retorno: '2031-01-09' })
    expect(primeira!.motivo).toBe('Zagueiro 1 está lesionado desde 25 de julho e só volta em 9 de janeiro de 2031. Sem ele, 2 jogam ali, para 2 vagas.')
    expect(outras.filter((n) => n.posicao === 'CB' && n.tipo !== 'sucessao')).toEqual([])

    const deFora = { clubeId: 50, clube: 'Clube Inventado', nascimento: '2009-01-01', liga: 'Liga' }
    // Dezoito melhores no clube do jovem: ele pode ser emprestado.
    const colegas = Array.from({ length: 18 }, (_, i) => jogador(200 + i, { ...deFora, clubeId: 51, posicoes: ['ST'], overall: 80, contratoAte: 2034 }))
    const base = [
      zagueiro(11, 71, { ...deFora, potencial: 71, nascimento: '2002-01-01', overall: 66 }),
      zagueiro(12, 70, { ...deFora, clubeId: null, clube: null, contratoAte: null, nascimento: '2002-01-01' }),
      zagueiro(13, 69, { ...deFora, clubeId: 51, contratoAte: 2034 }),
      ...colegas,
    ]
    const { sugestoes, faltas } = sugerir(base, primeira!, null, ctx)
    expect(sugestoes.map((s) => s.caminho)).toEqual(['verba', 'livre', 'emprestimo'])
    expect(faltas).toEqual([])
  })

  test('depois que a escalação é refeita sem ele, a necessidade continua', () => {
    expect(ausenciasLongas(elenco, { [A]: 3, [B]: 2 }, vagas, longe, hoje, PERFIS)).toMatchObject([{ jogador: { id: 1 }, vaga: { posicao: 'CB' } }])
  })

  test('reserva fora, ou titular que volta logo, não pede cobertura; e mesmo assim não conta como opção', () => {
    const reserva = new Map([[3, { id: 3, inicio: null, retorno: '2031-01-09' }]])
    expect(ausenciasLongas(elenco, titulares, vagas, reserva, hoje, PERFIS)).toEqual([])
    const curta = new Map([[1, { id: 1, inicio: null, retorno: '2030-08-25' }]])
    expect(ausenciasLongas(elenco, titulares, vagas, curta, hoje, PERFIS)).toEqual([])
    const so = observarDisponiveis([elenco[0]!, elenco[1]!], { titulares } as never, hoje, vagas, PERFIS, curta)
    expect(so.some((o) => o.mensagem === 'Só um jogador atua como zagueiro: Zagueiro 2.')).toBe(true)
  })
})

describe('propostas recebidas', () => {
  const vagas = FORMACOES['4-4-2']
  const meia = (id: number, nivel: number, mudanca = {}) =>
    jogador(id, { posicoes: ['CM'], atributos: atributos(nivel), overall: nivel, contratoAte: 2033, nascimento: '2004-01-01', potencial: nivel, ...mudanca })
  const elenco = [meia(1, 70), meia(2, 66), meia(3, 62), meia(4, 60)]
  const chaves = vagas.filter((v) => v.posicao === 'CM').map((v) => v.chave)
  const titulares = { [chaves[0]!]: 1, [chaves[1]!]: 2 }
  const de = (id: number, valor: number, mudanca = {}) =>
    ({ id, tipo: 'venda' as const, clubeId: 9, clube: 'Clube Inventado', valor, data: '2030-08-01', estado: null, ...mudanca })
  const ler = (propostas: ReturnType<typeof de>[], lesionados = new Map()) =>
    lerPropostas(propostas, { elenco, titulares, vagas, pesos: PERFIS, hoje: '2030-08-17', lesionados, moeda: '$' })

  test('só de quem está no elenco e não foi vendido, da mais nova à mais antiga', () => {
    expect(ler([de(1, 5), de(2, 5, { data: '2030-08-09' }), de(77, 5), de(3, 5, { estado: 'aceita' }), de(4, 5, { tipo: 'compra' })]).map((p) => p.jogador.id))
      .toEqual([2, 1])
  })

  test('lê o valor contra a faixa estimada e diz por quê', () => {
    const preco = ler([de(1, 1)])[0]!.preco!
    expect(ler([de(1, preco.maximo * 1.1)])[0]).toMatchObject({ leitura: 'acima', motivo: expect.stringMatching(/^Passa do topo da estimativa, de \$ /) })
    expect(ler([de(1, preco.minimo * 0.9)])[0]).toMatchObject({ leitura: 'abaixo', motivo: expect.stringMatching(/^Não chega ao piso da estimativa, de \$ /) })
    expect(ler([de(1, preco.valor * 1.2)])[0]).toMatchObject({ leitura: 'dentro', motivo: expect.stringMatching(/^20% acima do meio da estimativa, de \$ /) })
  })

  test('sem como estimar, não há leitura', () => {
    elenco.push(meia(5, 60, { contratoAte: null }))
    expect(ler([de(5, 10)])[0]).toMatchObject({ preco: null, leitura: null, motivo: 'Falta dado no save para estimar o preço.' })
    elenco.pop()
  })

  test('diz o papel do jogador no time', () => {
    const papel = (id: number, lesionados = new Map()) => ler([de(id, 5)], lesionados)[0]!.papel
    expect(papel(1)).toBe('Titular como meia central')
    expect(papel(3)).toBe('Primeiro reserva de meia central')
    expect(papel(4)).toBe('Segundo reserva de meia central')
    expect(papel(3, new Map([[1, { id: 1, inicio: null, retorno: '2030-09-30' }]]))).toBe('Titular como meia central enquanto Inventado 1 não volta')
  })
})

describe('próximos jogos', () => {
  const T = { id: 't1', inicio: '2030-07-01' }
  const jogo = (data: string, mudanca: Partial<ProximoJogo> = {}): ProximoJogo => ({
    data, competicao: 'C54', competicaoNome: 'Liga Inventada', tipo: 'liga', rodada: null, mando: 'casa', adversarioId: 9, adversario: 'Rival', ...mudanca,
  })
  const jogada = (mudanca: Partial<Partida>): Partida => ({ ...partida('p1', ''), chaveSave: null, atuacoes: [], data: '2030-08-22', ...mudanca })
  const marcados = (lista: ProximoJogo[], partidas: Partida[] = [], hoje = '2030-08-17') =>
    proximosJogos([importacao('2030-08-17', { proximosJogos: lista })], partidas, T, hoje)

  test('vêm do save, em ordem, só da temporada e a partir de hoje', () => {
    const lista = marcados([jogo('2030-08-28', { mando: 'fora' }), jogo('2030-08-17', { adversario: null, tipo: 'copa', competicaoNome: null, competicao: 'C9' }), jogo('2030-08-16'), jogo('2031-08-01')])
    expect(lista.map((j) => [j.data, j.adversario, j.competicao])).toEqual([
      ['2030-08-17', 'Adversário sem nome', 'Copa C9'], ['2030-08-28', 'Rival', 'Liga Inventada'],
    ])
  })

  test('o que já foi jogado sai, mesmo em outra data; o do outro turno fica', () => {
    const turno = [jogo('2030-08-21'), jogo('2031-02-21', { mando: 'fora' })]
    expect(marcados(turno, [jogada({ data: '2030-08-24' })]).map((j) => j.data)).toEqual(['2031-02-21'])
    expect(marcados(turno, [jogada({ data: '2030-08-20', chaveSave: '2030-08-20:C54:9', adversario: 'Outro nome' })]).map((j) => j.data)).toEqual(['2031-02-21'])
    // Na copa, os mesmos times podem se cruzar outra vez meses depois.
    const copa = [jogo('2030-12-01', { tipo: 'copa', competicao: 'C9' })]
    expect(marcados(copa, [jogada({ data: '2030-08-20', tipo: 'copa' })])).toHaveLength(1)
  })

  test('M1: um jogo já contado no save não esconde o próximo contra o mesmo clube', () => {
    const copa = { tipo: 'copa' as const, competicao: 'C9' }
    const jogado = jogada({ data: '2030-08-10', tipo: 'copa', chaveSave: '2030-08-10:C9:9' })
    expect(marcados([jogo('2030-08-24', copa)], [jogado])).toHaveLength(1)
    // O jogo do dia do save, registrado depois dele, sai.
    expect(marcados([jogo('2030-08-17', copa), jogo('2030-08-24', copa)], [jogada({ data: '2030-08-17', tipo: 'copa' })]).map((j) => j.data)).toEqual(['2030-08-24'])
  })

  test('o marcado à mão que ficou para trás continua na lista', () => {
    const lista = marcados([jogo('2030-08-17')], [jogada({ id: 'antigo', data: '2030-08-17', golsPro: null, golsContra: null })], '2030-08-20')
    expect(lista.map((j) => j.partidaId)).toEqual(['antigo'])
  })

  test('dois marcados à mão contra o mesmo clube se juntam cada um ao seu', () => {
    const vazio = { golsPro: null, golsContra: null, tipo: 'copa' as const }
    const copa = { tipo: 'copa' as const, competicao: 'C9' }
    const lista = marcados([jogo('2030-08-21', copa), jogo('2030-08-28', copa)], [
      jogada({ id: 'b', data: '2030-08-28', ...vazio }), jogada({ id: 'a', data: '2030-08-20', ...vazio }),
    ])
    expect(lista.map((j) => [j.data, j.partidaId])).toEqual([['2030-08-21', 'a'], ['2030-08-28', 'b']])
  })

  test('o marcado à mão se junta ao do save, com a data do save; os outros continuam', () => {
    const vazio = { golsPro: null, golsContra: null }
    const lista = marcados([jogo('2030-08-21')], [
      jogada({ id: 'mao', data: '2030-08-19', ...vazio }), jogada({ id: 'so-meu', data: null, adversario: 'Terceiro', ...vazio }),
    ])
    expect(lista.map((j) => [j.partidaId, j.data])).toEqual([['mao', '2030-08-21'], ['so-meu', null]])
  })
})

test('as contas somam por categoria, e o que não tem nome vai para Outros', () => {
  const contas: Contas = {
    totais: [
      { codigo: 16, categoria: 'salarios', tipo: 'despesa', valor: 600 }, { codigo: 11, categoria: null, tipo: 'despesa', valor: 7000 },
      { codigo: 18, categoria: null, tipo: 'despesa', valor: 20 }, { codigo: 14, categoria: 'premios', tipo: 'receita', valor: 5 },
      { codigo: 15, categoria: 'premios', tipo: 'receita', valor: 6 }, { codigo: 0, categoria: 'vendaDeJogadores', tipo: 'receita', valor: 40 },
      { codigo: 19, categoria: null, tipo: null, valor: 300 },
    ],
    movimentos: [], movimentosCompletos: true,
  }
  expect(resumirContas(contas)).toEqual({
    receitas: [{ nome: 'Venda de jogadores', valor: 40 }, { nome: 'Prêmios de competições', valor: 11 }],
    despesas: [{ nome: 'Salários', valor: 600 }, { nome: 'Outros, sem nome no save', valor: 7020 }],
    semTipo: 300,
  })
  expect(resumirContas({ ...contas, totais: null })).toBeNull()
})
