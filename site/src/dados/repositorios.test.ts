import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { JogadorSave } from '../contrato/arquivoSave'
import { db, VERSAO_BANCO } from './banco'
import {
  chaveJogador,
  LIMITES_PADRAO,
  novoRegistro,
  type Base,
  type Classificacao,
  type Importacao,
  type Jogador,
  type Meta,
  type Partida,
  type Preferencia,
  type ValoresPreferencia,
} from './modelos'
import { emTransacao, ErroArmazenamento, repos } from './repositorios'

const meta = (id: string, descricao = 'Subir'): Meta => ({
  ...novoRegistro('jogo', 'manual'),
  id,
  temporadaId: 't1',
  descricao,
  situacao: 'aberta',
})

const preferencia = (id: string, valor: unknown): Preferencia => ({ ...novoRegistro('jogo', 'manual'), id, valor })

const inventado = (id: number): JogadorSave => ({
  id, nome: `Inventado ${id}`, nascimento: '2000-01-01', genero: 'M', aposentado: false, nacionalidadeId: null,
  posicoes: ['CDM'], overall: 60, potencial: 70, atributos: { acceleration: null } as JogadorSave['atributos'],
  playstyles: [], playstylesPlus: [], pe: null, altura: null, salario: null, clausula: null, contratoAte: null,
  clubeId: null, clube: null, liga: null, donoId: null,
})

const base = (jogadores: JogadorSave[]): Base => ({
  ...novoRegistro('jogo', 'importada', 'save'),
  id: 'base',
  dataCarreira: '2026-07-01',
  jogadores,
})

const nada = async () => {
  expect(await repos.metas.listar({ arquivados: true })).toEqual([])
  expect(await repos.preferencias.listar({ arquivados: true })).toEqual([])
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(() => vi.restoreAllMocks())

test('há um repositório para cada conjunto de registros', () => {
  expect(Object.keys(repos).sort()).toEqual(
    ['jogadores', 'fotos', 'classificacoes', 'base', 'importacoes', 'temporadas', 'partidas', 'taticas',
      'observados', 'transferencias', 'lancamentos', 'alertas', 'metas', 'sliders', 'acontecimentos', 'textos',
      'preferencias'].sort(),
  )
  expect(db.name).toBe('tenerife-career-hub')
})

test('salva, lê, substitui e remove', async () => {
  const m = meta('m1')
  await repos.metas.salvar(m)
  expect(await repos.metas.obter('m1')).toEqual(m)
  await repos.metas.salvar({ ...m, situacao: 'cumprida' })
  expect(await repos.metas.listar()).toEqual([{ ...m, situacao: 'cumprida' }])
  await repos.metas.remover('m1')
  expect(await repos.metas.obter('m1')).toBeUndefined()
})

test('salva e remove vários de uma vez', async () => {
  await repos.metas.salvar([meta('a'), meta('b'), meta('c')])
  await repos.metas.remover(['a', 'c'])
  expect((await repos.metas.listar()).map((m) => m.id)).toEqual(['b'])
})

test('arquivado nasce false e só aparece quando pedido', async () => {
  const { arquivado: _, ...semCampo } = meta('nova')
  await repos.metas.salvar(semCampo)
  await repos.metas.salvar({ ...meta('velha'), arquivado: true })
  expect((await repos.metas.listar()).map((m) => m.id)).toEqual(['nova'])
  expect((await repos.metas.listar({ arquivados: true })).map((m) => m.id)).toEqual(['nova', 'velha'])
  expect((await repos.metas.obter('nova'))?.arquivado).toBe(false)
  expect((await repos.metas.obter('velha'))?.arquivado).toBe(true)
})

test('mesmo ID do jogo com outro nascimento é outro jogador', async () => {
  const jogador = (nascimento: string): Jogador => ({
    ...novoRegistro('jogo', 'importada'),
    id: chaveJogador(7, nascimento),
    jogadorId: 7,
    jogador: { ...inventado(7), nascimento },
    noElenco: true, numero: null,
    nomeCorrigido: null,
  })
  await repos.jogadores.salvar([jogador('2000-01-01'), jogador('2009-05-05')])
  expect((await repos.jogadores.listar()).map((j) => j.jogadorId)).toEqual([7, 7])
})

test('cadastrado à mão mantém a chave quando o nascimento é preenchido depois', () => {
  expect(chaveJogador(-1, null)).toBe('-1:manual')
  expect(chaveJogador(-1, '2001-02-03')).toBe('-1:manual')
  expect(chaveJogador(7, '2001-02-03')).toBe('7:2001-02-03')
})

test('pesos por função e limites da filosofia cabem nas preferências', async () => {
  const pesos: ValoresPreferencia['pesos'] = {
    goleiro: { gk_reflexes: 25 }, zagueiro: {}, lateral: {}, volante: {}, meiaCentral: {}, meiaAberto: {},
    meiaOfensivo: {}, atacante: {},
  }
  await repos.preferencias.salvar([preferencia('pesos', pesos), preferencia('filosofia', LIMITES_PADRAO)])
  expect((await repos.preferencias.obter('pesos'))?.valor).toEqual(pesos)
  expect((await repos.preferencias.obter('filosofia'))?.valor).toEqual({
    maximoEmprestados: 3,
    maximoReforcos30: 2,
    exigirSaldoNaoNegativo: true,
    protegidos: [277683, 72427],
  })
})

test('guarda uma classificação por importação e as atuações da partida', async () => {
  const linha = {
    clubeId: 260, clube: null, posicao: 1, jogos: 1, vitorias: 1, empates: 0, derrotas: 0, golsPro: 2,
    golsContra: 0, pontos: 3,
  }
  const classificacao = (id: string, data: string): Classificacao => ({
    ...novoRegistro('jogo', 'importada', 'save'),
    id,
    data,
    temporadaId: 't1',
    linhas: [linha],
  })
  await repos.classificacoes.salvar([classificacao('i1', '2026-08-01'), classificacao('i2', '2026-09-01')])
  expect(await repos.classificacoes.obter('i2')).toMatchObject({ data: '2026-09-01', linhas: [linha] })
  expect(await repos.classificacoes.listar()).toHaveLength(2)

  const partida: Partida = {
    ...novoRegistro('jogo', 'importada', 'save'),
    chaveSave: '2026-08-15:C54:700100',
    atuacoes: [
      { jogadorId: 7, jogadorChave: chaveJogador(7, '2000-01-01'), minutos: 90, gols: 1, assistencias: 0, semSofrerGol: true, nota: 7.4, notaExata: true, posicao: 10 },
    ],
    temporadaId: 't1', adversario: 'Atlético Brumal', mando: 'casa', competicao: 'C54', tipo: 'liga',
    data: '2026-08-15', rodada: 1, golsPro: 2, golsContra: 0, escalacao: null, gols: [], lesoes: [], cartoes: [],
    sliderVersaoId: null, rascunho: false, atuacoesCompletas: false,
  }
  await repos.partidas.salvar(partida)
  expect(await repos.partidas.obter(partida.id)).toEqual(partida)

  const importacao: Importacao = {
    ...novoRegistro('jogo', 'importada', 'save'),
    dataCarreira: '2026-09-01', geradoEm: '2026-12-25T12:00:00Z', sha256: 'a', temporadaId: 't1', descartados: 0,
    incompletos: [7], jogosNaoLidos: [{ data: '2026-08-20', tipo: 'liga' }], estatisticasLidas: true, cedidos: [], avisos: ['Faltam partidas de 1 jogador.'],
  }
  await repos.importacoes.salvar(importacao)
  expect(await repos.importacoes.obter(importacao.id)).toEqual(importacao)
})

describe('base de busca', () => {
  test('é um registro só, compactado, substituído a cada importação', async () => {
    const primeira = base(Array.from({ length: 500 }, (_, i) => inventado(i + 1)))
    await repos.base.salvar(primeira)
    expect(await repos.base.obter('base')).toEqual(primeira)

    const guardado = (await db.table('base').toArray()) as { jogadores: Uint8Array }[]
    expect(guardado).toHaveLength(1)
    expect(guardado[0]!.jogadores.byteLength).toBeLessThan(JSON.stringify(primeira.jogadores).length / 5)

    const segunda = base([inventado(999)])
    await repos.base.salvar(segunda)
    expect(await repos.base.listar()).toEqual([segunda])
    await repos.base.remover('base')
    expect(await repos.base.listar()).toEqual([])
    expect(await repos.base.obter('base')).toBeUndefined()
  })

  test('arquivada só aparece quando pedida', async () => {
    await repos.base.salvar({ ...base([]), arquivado: true })
    expect(await repos.base.listar()).toEqual([])
    expect(await repos.base.listar({ arquivados: true })).toHaveLength(1)
  })

  test('grava e lê dentro de uma transação, sem encerrá-la antes da hora', async () => {
    await emTransacao(async () => {
      await repos.metas.salvar(meta('antes'))
      await repos.base.salvar(base([inventado(1)]))
      expect((await repos.base.obter('base'))?.jogadores).toHaveLength(1)
      await repos.metas.salvar(meta('depois'))
    })
    expect(await repos.metas.listar()).toHaveLength(2)
    expect(await repos.base.listar()).toHaveLength(1)
  })

  test('volta atrás junto com o resto, mantendo a anterior', async () => {
    const anterior = base([inventado(1)])
    await repos.base.salvar(anterior)
    await expect(
      emTransacao(async () => {
        await repos.base.salvar(base([inventado(2)]))
        throw new Error('falhou')
      }),
    ).rejects.toThrow('falhou')
    expect(await repos.base.obter('base')).toEqual(anterior)
  })
})

describe('emTransacao', () => {
  test('devolve o resultado e grava em vários conjuntos', async () => {
    const resultado = await emTransacao(async () => {
      await repos.metas.salvar(meta('m'))
      await repos.preferencias.salvar(preferencia('treinador', 'Fulano'))
      return 42
    })
    expect(resultado).toBe(42)
    expect(await repos.metas.listar()).toHaveLength(1)
    expect(await repos.preferencias.listar()).toHaveLength(1)
  })

  test('erro no meio não deixa nada gravado, e o erro chega como foi lançado', async () => {
    const erro = new Error('deu errado')
    await expect(
      emTransacao(async () => {
        await repos.metas.salvar(meta('m'))
        await repos.preferencias.salvar(preferencia('treinador', 'Fulano'))
        throw erro
      }),
    ).rejects.toBe(erro)
    await nada()
  })

  test('aninhada: erro fora desfaz o que a de dentro gravou', async () => {
    await expect(
      emTransacao(async () => {
        await emTransacao(async () => {
          await repos.metas.salvar(meta('dentro'))
        })
        await repos.preferencias.salvar(preferencia('fora', 1))
        throw new Error('fora')
      }),
    ).rejects.toThrow('fora')
    await nada()
  })

  test('aninhada: erro dentro desfaz tudo, mesmo que o de fora o ignore', async () => {
    await expect(
      emTransacao(async () => {
        await repos.preferencias.salvar(preferencia('antes', 1))
        await emTransacao(async () => {
          await repos.metas.salvar(meta('dentro'))
          throw new Error('dentro')
        }).catch(() => {})
      }),
    ).rejects.toThrow()
    await nada()
  })

  test('um registro inválido desfaz a lista inteira', async () => {
    const semChave = { ...meta('x'), id: undefined as unknown as string }
    await expect(repos.metas.salvar([meta('boa'), semChave])).rejects.toThrow()
    await nada()
  })
})

describe('armazenamento cheio ou bloqueado', () => {
  const cheio = () => new DOMException('quota', 'QuotaExceededError')

  test('sem espaço vira ErroArmazenamento com texto claro e nada fica pela metade', async () => {
    const original = IDBObjectStore.prototype.put
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'preferencias') throw cheio()
      return original.apply(this, args)
    })
    const gravacao = emTransacao(async () => {
      await repos.metas.salvar(meta('m'))
      await repos.preferencias.salvar(preferencia('p', 1))
    })
    await expect(gravacao).rejects.toBeInstanceOf(ErroArmazenamento)
    await expect(gravacao).rejects.toMatchObject({ codigo: 'cheio', message: expect.stringContaining('espaço') })
    vi.restoreAllMocks()
    await nada()
  })

  test('erro que o Dexie embrulha também é reconhecido', async () => {
    vi.spyOn(db.table('metas'), 'bulkPut').mockImplementation(() =>
      Dexie.Promise.reject(Object.assign(new Error('abortada'), { name: 'AbortError', inner: cheio() })),
    )
    await expect(repos.metas.salvar(meta('m'))).rejects.toMatchObject({ codigo: 'cheio' })
  })

  test('falha dentro de um BulkError real também é reconhecida', async () => {
    for (const metodo of ['bulkPut', 'bulkDelete'] as const) {
      vi.spyOn(db.table('metas'), metodo).mockImplementation(() =>
        Dexie.Promise.reject(new Dexie.BulkError('falhou', { 0: cheio() })),
      )
    }
    await expect(repos.metas.salvar(meta('m'))).rejects.toMatchObject({ codigo: 'cheio' })
    await expect(repos.metas.remover(['m'])).rejects.toMatchObject({ codigo: 'cheio' })
  })

  test.each(['InvalidStateError', 'UnknownError'])('%s não é chamado de bloqueio', async (nome) => {
    vi.spyOn(db.table('metas'), 'bulkPut').mockImplementation(() =>
      Dexie.Promise.reject(new DOMException('x', nome)),
    )
    await expect(repos.metas.salvar(meta('m'))).rejects.toMatchObject({
      codigo: 'falha',
      message: expect.not.stringContaining('anônima'),
    })
  })

  test('navegador que bloqueia o banco vira ErroArmazenamento', async () => {
    db.close({ disableAutoOpen: false })
    vi.spyOn(indexedDB, 'open').mockImplementation(() => {
      throw new DOMException('bloqueado', 'SecurityError')
    })
    await expect(repos.metas.listar()).rejects.toMatchObject({ name: 'ErroArmazenamento', codigo: 'bloqueado' })
    await expect(emTransacao(() => repos.metas.listar())).rejects.toMatchObject({ codigo: 'bloqueado' })
  })
})

describe('dados salvos por uma versão mais nova do site', () => {
  const versaoNova = () => {
    const novo = new Dexie(db.name)
    novo.version(VERSAO_BANCO + 1).stores({ metas: 'id' })
    return novo
  }
  const recusado = { name: 'ErroArmazenamento', codigo: 'versao', message: expect.stringContaining('versão mais nova') }

  const recusaTudo = async () => {
    await expect(repos.metas.listar()).rejects.toMatchObject(recusado)
    await expect(repos.metas.salvar(meta('velha'))).rejects.toMatchObject(recusado)
    await expect(emTransacao(() => repos.metas.salvar(meta('velha')))).rejects.toMatchObject(recusado)
  }

  test('é recusado ao abrir o site', async () => {
    db.close()
    const novo = versaoNova()
    await novo.open()
    novo.close()
    db.close({ disableAutoOpen: false })
    await recusaTudo()
    await novo.open()
    expect(await novo.table('metas').count()).toBe(0)
    novo.close()
  })

  test('a aba antiga para de gravar quando outra atualiza o banco', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    await repos.metas.salvar(meta('antes'))
    const novo = versaoNova()
    await novo.open()
    await recusaTudo()
    expect((await novo.table('metas').toArray()).map((m: Meta) => m.id)).toEqual(['antes'])
    novo.close()
  })
})

test('emTransacao aceita uma função comum que devolve o resultado de outra assíncrona', async () => {
  const ler = async () => {
    for (let i = 0; i < 12; i++) await repos.metas.listar()
    return repos.metas.listar()
  }
  await expect(emTransacao(() => ler())).resolves.toEqual([])
})
