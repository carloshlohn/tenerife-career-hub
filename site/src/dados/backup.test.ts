import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { ATRIBUTOS } from '../contrato/arquivoSave'
import {
  baixavel,
  conferirBackup,
  copiasDeSeguranca,
  ErroBackup,
  exportar,
  formatoDoBackup,
  gravarNaPasta,
  LIMITE_BACKUP,
  registrarBackup,
  registrosComProblema,
  restaurar,
  situacaoBackup,
  VERSAO_ESQUEMA,
  vincularArquivo,
  type Pasta,
} from './backup'
import arquivoV1 from './backup-v1.json?raw'
import { exemplos, partida, pastaFalsa } from './backup.test-util'
import { db } from './banco'
import { novoRegistro, type Registro } from './modelos'
import { repos, type Repositorio } from './repositorios'

type Nome = keyof typeof repos

async function gravarTudo() {
  for (const [nome, registro] of Object.entries(exemplos())) await (repos[nome as Nome] as unknown as Repositorio<Registro>).salvar(registro as Registro)
}

async function fotografia() {
  const tudo: Record<string, unknown[]> = {}
  for (const nome of Object.keys(repos) as Nome[]) {
    if (nome === 'base') continue
    const lista = await (repos[nome] as unknown as Repositorio<Registro>).listar({ arquivados: true })
    tudo[nome] = lista.filter((r) => !r.id.startsWith('backup:')).sort((a, b) => a.id.localeCompare(b.id))
  }
  return tudo
}

const conteudo = async (b: Blob) => JSON.parse(await b.text())
const arquivoDe = (valor: unknown) => new Blob([typeof valor === 'string' ? valor : JSON.stringify(valor)])

beforeEach(async () => {
  await db.delete()
  await db.open()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

test('exporta todos os repositórios menos a base, com a versão', async () => {
  await gravarTudo()
  const json = await conteudo(await exportar())
  expect(VERSAO_ESQUEMA).toBe(3)
  expect(json).toMatchObject({ formato: 'tenerife-backup', versao: 3 })
  expect(Object.keys(json.dados).sort()).toEqual(Object.keys(repos).filter((n) => n !== 'base').sort())
  for (const lista of Object.values(json.dados)) expect((lista as unknown[]).length).toBeGreaterThan(0)
})

test('exportar, limpar e restaurar devolve tudo igual, inclusive os arquivados; a base não entra', async () => {
  await gravarTudo()
  await repos.metas.salvar({ ...exemplos().metas, id: 'velha', arquivado: true })
  await repos.preferencias.salvar({ ...exemplos().preferencias, id: 'moeda', valor: '€' })
  const antes = await fotografia()
  const copia = await exportar()
  await db.delete()
  await db.open()

  await restaurar(copia)

  expect(await fotografia()).toEqual(antes)
  expect(await repos.base.listar()).toEqual([])
  expect(await repos.partidas.obter('p1')).toMatchObject({ atuacoesCompletas: false })
  expect(await repos.importacoes.obter('i1')).toMatchObject({
    incompletos: [7],
    avisos: ['Estatísticas incompletas.'],
  })
  expect((await repos.preferencias.obter('moeda'))?.valor).toBe('€')
})

test('restaurar substitui tudo, mantém a base e guarda uma cópia do que havia', async () => {
  const copiaVazia = await exportar()
  await gravarTudo()
  await repos.base.salvar({ ...novoRegistro('jogo', 'importada'), id: 'base', dataCarreira: '2026-07-01', jogadores: [] })
  const antes = await fotografia()

  await restaurar(copiaVazia)

  expect(Object.values(await fotografia()).flat()).toEqual([])
  expect(await repos.base.listar()).toHaveLength(1)
  await restaurar((await copiasDeSeguranca())[0]!.arquivo)
  expect(await fotografia()).toEqual(antes)
})

describe('arquivo recusado não muda o banco', () => {
  const casos: [string, (json: any) => unknown, ErroBackup['codigo']][] = [
    ['versão mais nova', (j) => ({ ...j, versao: 4, dados: { outra: 'forma' } }), 'versao'],
    ['outro formato', (j) => ({ ...j, formato: 'outro' }), 'formato'],
    ['texto que não é JSON', () => 'isto não é JSON', 'formato'],
    ['sem uma das listas', (j) => (delete j.dados.metas, j), 'invalido'],
    ['lista que não é lista', (j) => ((j.dados.metas = {}), j), 'invalido'],
    ['lista a mais', (j) => ((j.dados.base = []), j), 'invalido'],
    ['moeda desconhecida', (j) => (j.dados.preferencias.push({ ...j.dados.preferencias[0], id: 'moeda', valor: 'R$' }), j), 'invalido'],
    ['último registro inválido', (j) => (j.dados.preferencias.push({ id: 'x' }), j), 'invalido'],
    ['id repetido', (j) => (j.dados.metas.push(j.dados.metas[0]), j), 'invalido'],
    ['tipo errado dentro do jogador', (j) => ((j.dados.jogadores[0].jogador.overall = 'muito'), j), 'invalido'],
  ]

  test.each(casos)('%s', async (_, estragar, codigo) => {
    await gravarTudo()
    const json = await conteudo(await exportar())
    await repos.metas.salvar({ ...exemplos().metas, id: 'nova' })
    const antes = await fotografia()

    const arquivo = arquivoDe(estragar(json))
    await expect(conferirBackup(arquivo)).rejects.toMatchObject({ codigo })
    await expect(restaurar(arquivo)).rejects.toMatchObject({ codigo })

    expect(await fotografia()).toEqual(antes)
    expect(await copiasDeSeguranca()).toEqual([])
  })

  test('grande demais, sem nem ser lido', async () => {
    const arquivo = arquivoDe('{}')
    Object.defineProperty(arquivo, 'size', { value: LIMITE_BACKUP + 1 })
    const ler = vi.spyOn(arquivo, 'text')
    await expect(restaurar(arquivo)).rejects.toMatchObject({ codigo: 'grande' })
    expect(ler).not.toHaveBeenCalled()
  })

  test('falha ao gravar no meio desfaz tudo', async () => {
    await gravarTudo()
    const copia = await exportar()
    await repos.metas.salvar({ ...exemplos().metas, id: 'nova' })
    const antes = await fotografia()
    vi.spyOn(repos.textos, 'salvar').mockRejectedValue(new Error('falhou'))

    await expect(restaurar(copia)).rejects.toThrow('falhou')

    expect(await fotografia()).toEqual(antes)
    expect(await copiasDeSeguranca()).toEqual([])
  })
})

test.each([
  ['no registro', (j: any) => (j.dados.metas[0].intruso = 'x')],
  ['no jogador', (j: any) => (j.dados.jogadores[0].jogador.intruso = 'x')],
  ['nos atributos', (j: any) => (j.dados.jogadores[0].jogador.atributos.intruso = 1)],
  ['numa atuação', (j: any) => (j.dados.partidas[0].atuacoes[0].intruso = 1)],
  ['na escalação', (j: any) => (j.dados.partidas[0].escalacao.intruso = 1)],
  ['na tabela', (j: any) => (j.dados.classificacoes[0].linhas[0].intruso = 1)],
  ['na filosofia', (j: any) => (j.dados.preferencias[0].valor.intruso = 1)],
  ['no topo do arquivo', (j: any) => (j.intruso = 1)],
])('campo desconhecido %s é recusado', async (_, estragar) => {
  await gravarTudo()
  const json = await conteudo(await exportar())
  estragar(json)
  await expect(restaurar(arquivoDe(json))).rejects.toMatchObject({ codigo: 'invalido' })
})

test('registros internos vindos do arquivo são ignorados', async () => {
  await gravarTudo()
  const json = await conteudo(await exportar())
  json.dados.preferencias.push({ ...json.dados.preferencias[0], id: 'backup:estado', valor: { ultimoEm: 'x' } })

  await restaurar(arquivoDe(json))

  expect((await repos.preferencias.obter('backup:estado'))?.valor).toEqual({ ultimoEm: json.geradoEm })
})

test('as marcas dos sliders voltam, e um valor torto é recusado', async () => {
  const marcas = { conjunto: ['ajuste:duracao', 'velocidade:cpu'] }
  await repos.preferencias.salvar({ ...exemplos().preferencias, id: 'sliders-conferidos', valor: marcas })
  const json = await conteudo(await exportar())
  await restaurar(arquivoDe(json))
  expect((await repos.preferencias.obter('sliders-conferidos'))?.valor).toEqual(marcas)

  json.dados.preferencias[0].valor = { conjunto: 'tudo' }
  await expect(restaurar(arquivoDe(json))).rejects.toMatchObject({ codigo: 'invalido' })
})

describe('registro que impediria restaurar', () => {
  test('nada a avisar nos dados comuns', async () => {
    await gravarTudo()
    expect(await registrosComProblema()).toEqual([])
  })

  test.each([
    ['texto longo demais', 'observados', { anotacao: 'a'.repeat(20_001) }, /Observados.*o1.*anotacao/],
    ['número que não é número', 'observados', { preco: Number.NaN }, /Observados.*o1.*preco/],
    ['campo que o backup não conhece', 'metas', { sobra: 1 }, /Metas.*Subir.*sobra/],
  ] as const)('%s: a cópia sai e o registro é apontado', async (_, nome, mudanca, esperado) => {
    await gravarTudo()
    const repo = repos[nome] as unknown as Repositorio<Registro>
    await repo.salvar({ ...(exemplos()[nome] as Registro), ...mudanca })

    expect((await exportar()).size).toBeGreaterThan(0)
    expect(await registrosComProblema()).toEqual([expect.stringMatching(esperado)])
  })
})

describe('cópias de antes da restauração', () => {
  const nomes = async (arquivo: Blob) => (await conteudo(arquivo)).dados.metas.map((m: Registro) => m.id)
  const metaUnica = async (id: string) => {
    await repos.metas.remover((await repos.metas.listar()).map((m) => m.id))
    await repos.metas.salvar({ ...exemplos().metas, id })
  }

  test('ficam as três últimas, da mais nova para a mais antiga', async () => {
    const vazia = await exportar()
    for (const id of ['um', 'dois', 'três', 'quatro']) {
      await metaUnica(id)
      await restaurar(vazia)
    }
    const copias = await copiasDeSeguranca()
    expect(await Promise.all(copias.map((c) => nomes(c.arquivo)))).toEqual([['quatro'], ['três'], ['dois']])
    expect((await situacaoBackup()).copiasDeSeguranca).toEqual(copias.map((c) => c.em))
  })

  test('restaurar de novo sem ter mudado nada não cria outra', async () => {
    await metaUnica('arquivo')
    const arquivo = await exportar()
    await metaUnica('original')

    await restaurar(arquivo)
    await restaurar(arquivo)
    await restaurar(arquivo)

    const copias = await copiasDeSeguranca()
    expect(await Promise.all(copias.map((c) => nomes(c.arquivo)))).toEqual([['original']])
  })

  test('um site sem dados não gera cópia', async () => {
    await restaurar(await exportar())
    expect(await copiasDeSeguranca()).toEqual([])
  })
})

describe('formato', () => {
  // Se este teste quebrar, o formato do backup mudou: suba VERSAO_ESQUEMA, trate a versão anterior
  // na leitura e acrescente aqui o resumo novo. Não troque o resumo de uma versão já publicada.
  const RESUMOS: Record<number, string> = { 1: 'd1c7a87b0e5336f1', 2: '7ea4de86470e5428', 3: 'a53d8a4ca4cf9559' }

  test('não muda sem subir a versão', async () => {
    const bytes = new TextEncoder().encode(formatoDoBackup())
    const resumo = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    expect(Array.from(resumo.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')).toBe(
      RESUMOS[VERSAO_ESQUEMA],
    )
  })

  test('um arquivo da versão 1 continua restaurando', async () => {
    await restaurar(arquivoDe(arquivoV1))

    const gravado = await fotografia()
    for (const [nome, lista] of Object.entries(JSON.parse(arquivoV1).dados)) {
      expect(gravado[nome], nome).toEqual(lista)
    }
  })
})

test('um arquivo da versão 2, sem o que o save traz a mais, restaura igual', async () => {
  const v1 = JSON.parse(arquivoV1) as { versao: number; dados: { jogadores: object[] } }
  const v2 = { ...v1, versao: 2, dados: { ...v1.dados, jogadores: v1.dados.jogadores.map((j) => ({ ...j, apelidos: ['Antigo'] })) } }
  await restaurar(arquivoDe(JSON.stringify(v2)))
  const gravado = await fotografia()
  for (const [nome, lista] of Object.entries(v2.dados)) expect(gravado[nome], nome).toEqual(lista)
})

test('conta as partidas registradas desde o último backup, sem rascunhos', async () => {
  await repos.partidas.salvar([
    partida('a', '2026-01-01T00:00:00.000Z'),
    partida('b', '2026-03-01T00:00:00.000Z'),
    { ...partida('c', '2026-03-01T00:00:00.000Z'), rascunho: true },
  ])
  expect(await situacaoBackup()).toMatchObject({ ultimoEm: null, jogosDesde: 2, pasta: null })
  await registrarBackup('2026-02-01T00:00:00.000Z')
  expect(await situacaoBackup()).toMatchObject({ ultimoEm: '2026-02-01T00:00:00.000Z', jogosDesde: 1 })
  expect((await conteudo(await exportar())).dados.preferencias).toEqual([])
})

test('o nome do arquivo baixado leva a data', () => {
  expect(baixavel(new Date(2026, 11, 25, 19, 13))).toBe('tenerife-backup-2026-12-25.json')
})

describe('cópias numa pasta', () => {
  test('grava e mantém só as cinco mais novas, sem tocar em outros arquivos', async () => {
    const pasta = pastaFalsa({ 'foto.png': 'x', 'tenerife-backup-2020-01-01.json': 'baixado à mão' })
    for (let dia = 1; dia <= 7; dia++) await gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, dia)))

    expect([...pasta.arquivos.keys()].sort()).toEqual([
      'foto.png',
      'tenerife-backup-2020-01-01.json',
      ...[3, 4, 5, 6, 7].map((dia) => `tenerife-copia-2026-01-0${dia}T00-00-00-000Z.json`),
    ])
    expect(JSON.parse(pasta.arquivos.get('tenerife-copia-2026-01-07T00-00-00-000Z.json')!).versao).toBe(VERSAO_ESQUEMA)
  })

  test('falha ao gravar não apaga as cópias antigas', async () => {
    const pasta = pastaFalsa()
    for (let dia = 1; dia <= 5; dia++) await gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, dia)))
    pasta.falharAoGravar = true
    await expect(gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, 6)))).rejects.toMatchObject({ codigo: 'pasta' })
    expect(pasta.arquivos.size).toBe(5)
  })

  test('falha ao abrir a escrita não deixa arquivo vazio para trás', async () => {
    const pasta = pastaFalsa()
    for (let dia = 1; dia <= 5; dia++) await gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, dia)))
    pasta.falharAoAbrir = true
    await expect(gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, 6)))).rejects.toMatchObject({ codigo: 'pasta' })
    expect(pasta.arquivos.size).toBe(5)
  })

  test('arquivo vazio não conta entre as cinco', async () => {
    const vazias = Object.fromEntries([8, 9].map((dia) => [`tenerife-copia-2026-01-0${dia}T00-00-00-000Z.json`, '']))
    const pasta = pastaFalsa(vazias)
    for (let dia = 1; dia <= 6; dia++) await gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, dia)))
    const cheias = [...pasta.arquivos].filter(([, texto]) => texto !== '').map(([nome]) => nome.slice(15, 25))
    expect(cheias.sort()).toEqual([2, 3, 4, 5, 6].map((dia) => `2026-01-0${dia}`))
  })

  test('com o relógio atrasado, a cópia recém-gravada fica', async () => {
    const pasta = pastaFalsa()
    for (let dia = 2; dia <= 6; dia++) await gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, dia)))
    await gravarNaPasta(pasta, new Date(Date.UTC(2025, 0, 1)))
    expect([...pasta.arquivos.keys()].map((n) => n.slice(15, 25)).sort()).toEqual(
      ['2025-01-01', '2026-01-03', '2026-01-04', '2026-01-05', '2026-01-06'],
    )
  })

  test('não conseguir apagar uma antiga não é falha de gravação', async () => {
    const pasta = pastaFalsa()
    for (let dia = 1; dia <= 5; dia++) await gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, dia)))
    pasta.removeEntry = async () => {
      throw new DOMException('preso', 'NoModificationAllowedError')
    }
    await gravarNaPasta(pasta, new Date(Date.UTC(2026, 0, 6)))
    expect(pasta.arquivos.size).toBe(6)
  })

  test('sem permissão, não grava', async () => {
    const pasta: Pasta = { ...pastaFalsa(), queryPermission: async () => 'prompt', requestPermission: async () => 'denied' }
    await expect(gravarNaPasta(pasta)).rejects.toMatchObject({ codigo: 'permissao' })
  })

  test('vincular escolhe a pasta, grava a primeira cópia e anota o backup', async () => {
    const pasta = pastaFalsa()
    const escolher = vi.fn(async () => pasta)
    vi.stubGlobal('showDirectoryPicker', escolher)
    // O navegador sabe guardar a pasta de verdade; a falsa tem funções, que o banco de teste não copia.
    const salvar = repos.preferencias.salvar
    vi.spyOn(repos.preferencias, 'salvar').mockImplementation((r) => salvar(JSON.parse(JSON.stringify(r)) as never))

    await vincularArquivo()

    expect(escolher).toHaveBeenCalledWith(expect.objectContaining({ mode: 'readwrite' }))
    expect(pasta.arquivos.size).toBe(1)
    const situacao = await situacaoBackup()
    expect(situacao).toMatchObject({ pasta: 'Cópias', jogosDesde: 0 })
    expect(situacao.ultimoEm).not.toBeNull()
  })

  test('onde o navegador não oferece pastas, vincular explica', async () => {
    await expect(vincularArquivo()).rejects.toMatchObject({ codigo: 'semPasta' })
  })
})

test('o exemplo de jogador tem todos os atributos', () => {
  expect(Object.keys(exemplos().jogadores.jogador.atributos)).toHaveLength(ATRIBUTOS.length)
})
