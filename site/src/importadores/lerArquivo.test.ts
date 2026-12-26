// @vitest-environment node
import { gunzipSync, gzipSync } from 'node:zlib'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { gerarArquivoFicticio, gerarCarreiraFicticia, montarArquivo } from '../../scripts/gerar-ficticio.mjs'
import { POSICOES } from '../contrato/arquivoSave'
import { ErroImportacao, lerArquivo, LIMITE_DESCOMPACTADO, LIMITES } from './lerArquivo'

const blob = (bytes: Uint8Array) => new Blob([new Uint8Array(bytes)])

/** Arquivo com os dados ou o cabeçalho alterados e, se o cabeçalho não disser outra coisa, hash correto. */
function arquivo(dados: unknown, cabecalho: Record<string, unknown> = {}) {
  return blob(montarArquivo(dados, cabecalho))
}

async function codigoDe(entrada: Blob) {
  const erro = await lerArquivo(entrada).then(
    () => null,
    (e: unknown) => e,
  )
  expect(erro).toBeInstanceOf(ErroImportacao)
  return (erro as ErroImportacao).codigo
}

/** Os dados fictícios com um campo do primeiro jogador trocado. */
function comJogador(campo: string, valor: unknown) {
  const dados = gerarCarreiraFicticia()
  dados.linhas[0]![dados.colunas.indexOf(campo)] = valor
  return dados
}

/** 200 jogadores, com `quantos` deles sem o campo dado. */
function semCampo(nomeDoCampo: string, quantos: number) {
  const dados = gerarCarreiraFicticia()
  dados.linhas.length = 200
  for (let i = 0; i < quantos; i++) dados.linhas[i]![dados.colunas.indexOf(nomeDoCampo)] = null
  return dados
}

describe('lerArquivo', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  test.each(['id', 'nascimento', 'overall', 'potencial'])(
    'linha sem %s é descartada e contada, até 1% das linhas',
    async (nomeDoCampo) => {
      const lido = await lerArquivo(arquivo(semCampo(nomeDoCampo, 2)))
      expect(lido.descartados).toBe(2)
      expect(lido.jogadores).toHaveLength(198)
      expect(lido.dados.linhas).toHaveLength(200)
    },
  )

  test('mais de 1% das linhas descartadas dá formato', async () => {
    expect(await codigoDe(arquivo(semCampo('overall', 3)))).toBe('formato')
  })

  test('linha descartada com tipo errado continua dando formato', async () => {
    const dados = semCampo('overall', 1)
    dados.linhas[0]![dados.colunas.indexOf('altura')] = 'alto'
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test('aceita pé, altura e nacionalidade sem dado', async () => {
    const dados = comJogador('pe', null)
    dados.linhas[0]![dados.colunas.indexOf('altura')] = null
    dados.linhas[0]![dados.colunas.indexOf('nacionalidadeId')] = null
    const lido = await lerArquivo(arquivo(dados))
    expect(lido.jogadores[0]).toMatchObject({ pe: null, altura: null, nacionalidadeId: null })
    expect(lido.descartados).toBe(0)
  })

  test.each(['DecompressionStream', 'crypto'])('navegador sem %s dá navegador', async (api) => {
    const entrada = blob(gerarArquivoFicticio())
    vi.stubGlobal(api, undefined)
    expect(await codigoDe(entrada)).toBe('navegador')
  })

  test('arquivo que o navegador não consegue ler dá navegador', async () => {
    const falha = () => new DOMException('sem acesso', 'NotReadableError')
    const noComeco = blob(gerarArquivoFicticio())
    noComeco.slice = () => {
      throw falha()
    }
    expect(await codigoDe(noComeco)).toBe('navegador')

    const noMeio = blob(gerarArquivoFicticio())
    noMeio.stream = () => new ReadableStream({ pull: (controle) => controle.error(falha()) })
    expect(await codigoDe(noMeio)).toBe('navegador')
  })

  test.each([
    ['overall', 100],
    ['overall', -1],
    ['potencial', 100],
    ['altura', 0],
    ['salario', -1],
    ['clausula', -1],
  ])('%s igual a %d dá formato', async (nomeDoCampo, valor) => {
    expect(await codigoDe(arquivo(comJogador(nomeDoCampo, valor)))).toBe('formato')
  })

  test.each([100, -1])('atributo igual a %d dá formato', async (valor) => {
    const dados = gerarCarreiraFicticia()
    const atributos = dados.linhas[0]![dados.colunas.indexOf('atributos')] as Record<string, number>
    atributos.finishing = valor
    expect(await codigoDe(arquivo(dados))).toBe('formato')

    const inicio = gerarCarreiraFicticia()
    inicio.inicioTemporada[0]!.atributos.finishing = valor
    expect(await codigoDe(arquivo(inicio))).toBe('formato')
  })

  test.each(Object.entries(LIMITES))('lista %s acima do limite dá formato', async (lista, limite) => {
    const daVenda = { id: 1, tipo: 'venda' as const, clubeId: 2, clube: null, valor: 3, data: '2026-07-02' }
    const dados = gerarCarreiraFicticia({ incompleta: true, ajustar: (r) => Object.assign(r, {
      proximosJogos: [{ data: '2026-11-01', competicao: 'C54', competicaoNome: null, tipo: 'liga', rodada: null, mando: 'casa', adversarioId: 2, adversario: null }],
      lesoes: [{ id: 1, inicio: null, retorno: '2026-11-01' }],
      propostas: [{ ...daVenda, estado: null }], negocios: [{ ...daVenda, salarioNovo: null }],
    }) })
    const itens: unknown[] = dados[lista as keyof typeof LIMITES]!
    const repetir = (tamanho: number) => Array.from({ length: tamanho }, (_, i) => itens[i % itens.length])
    // Itens inválidos: o limite tem de barrar antes de olhar um por um.
    const grande = { ...dados, [lista]: new Array(limite + 1).fill(0) }
    const erro = await lerArquivo(arquivo(grande)).catch((e: ErroImportacao) => e)
    expect(erro).toMatchObject({ codigo: 'formato' })
    expect((erro as ErroImportacao).cause).toBe(`lista ${lista} acima do limite`)

    if (lista !== 'colunas') {
      // Partidas não podem repetir a chave.
      const cheia = repetir(limite).map((item, i) =>
        lista === 'partidas' ? { ...(item as object), chave: String(i) } : item,
      )
      await expect(lerArquivo(arquivo({ ...dados, [lista]: cheia }))).resolves.toBeDefined()
    }
  })

  test('arquivo válido devolve cabeçalho, dados e jogadores', async () => {
    const dados = gerarCarreiraFicticia()
    const lido = await lerArquivo(blob(gerarArquivoFicticio()))

    expect(lido.cabecalho).toMatchObject({ formato: 'tenerife-save', versao: 2, edicao: 'FC27' })
    expect(lido.dados).toEqual(dados)
    expect(lido.jogadores).toHaveLength(dados.linhas.length)
    expect(lido.jogadores[0]).toEqual(
      Object.fromEntries(dados.colunas.map((coluna, i) => [coluna, dados.linhas[0]![i]])),
    )
  })

  test('usa o nome das colunas, não a ordem, e ignora coluna que não conhece', async () => {
    const dados = gerarCarreiraFicticia()
    const invertido = {
      ...dados,
      colunas: ['novidade', ...[...dados.colunas].reverse()],
      linhas: dados.linhas.map((linha) => ['x', ...[...linha].reverse()]),
    }
    const lido = await lerArquivo(arquivo(invertido))
    expect(lido.jogadores).toEqual((await lerArquivo(arquivo(dados))).jogadores)
  })

  test('um byte trocado no arquivo dá corrompido', async () => {
    const bytes = Uint8Array.from(gerarArquivoFicticio())
    const meio = Math.floor(bytes.length / 2)
    bytes[meio] = bytes[meio]! ^ 0xff
    expect(await codigoDe(blob(bytes))).toBe('corrompido')
  })

  test('um byte trocado nos dados, com gzip íntegro, dá corrompido', async () => {
    const texto = gunzipSync(gerarArquivoFicticio())
    const posicao = texto.indexOf('CD Tenerife')
    texto[posicao] = 'X'.charCodeAt(0)
    expect(await codigoDe(blob(gzipSync(texto)))).toBe('corrompido')
  })

  test('arquivo cortado dá corrompido', async () => {
    const bytes = gerarArquivoFicticio()
    expect(await codigoDe(blob(bytes.subarray(0, bytes.length - 20)))).toBe('corrompido')
  })

  test('o hash cobre todos os bytes depois da primeira quebra de linha', async () => {
    const texto = gunzipSync(gerarArquivoFicticio())
    expect(await codigoDe(blob(gzipSync(Buffer.concat([texto, Buffer.from('\n')]))))).toBe('corrompido')
  })

  test.each([1, 3])('versão %d dá versao, mesmo com cabeçalho diferente', async (versao) => {
    expect(await codigoDe(arquivo(gerarCarreiraFicticia(), { versao, sha256: undefined }))).toBe('versao')
  })

  test('outra edição do jogo dá versao', async () => {
    expect(await codigoDe(arquivo(gerarCarreiraFicticia(), { edicao: 'FC28' }))).toBe('versao')
  })

  test('clube 472 dá clube', async () => {
    expect(await codigoDe(arquivo({ ...gerarCarreiraFicticia(), clubeId: 472 }))).toBe('clube')
  })

  test('mais de 60 MB descompactados dá grande e interrompe a leitura', async () => {
    // O fim está cortado: quem lesse tudo antes de medir acharia o erro e diria "corrompido".
    const bytes = gzipSync(Buffer.alloc(LIMITE_DESCOMPACTADO * 2, 'a'), { level: 1 })
    expect(await codigoDe(blob(bytes.subarray(0, bytes.length - 20)))).toBe('grande')
  })

  test.each([
    ['não é gzip', blob(Buffer.from('isto é um texto qualquer'))],
    ['vazio', blob(new Uint8Array())],
    ['sem segunda linha', blob(gzipSync('{"formato":"tenerife-save"}'))],
    ['cabeçalho que não é JSON', blob(gzipSync('oi\n{}'))],
    ['outro formato', arquivo(gerarCarreiraFicticia(), { formato: 'outro' })],
    ['cabeçalho sem data', arquivo(gerarCarreiraFicticia(), { geradoEm: undefined })],
  ])('%s dá formato', async (_nome, entrada) => {
    expect(await codigoDe(entrada)).toBe('formato')
  })

  test.each([
    ['dados que não são um objeto', null],
    ['lista faltando', { ...gerarCarreiraFicticia(), partidas: undefined }],
    ['data da carreira inválida', { ...gerarCarreiraFicticia(), dataCarreira: '2026-13-40' }],
    ['coluna faltando', { ...gerarCarreiraFicticia(), colunas: gerarCarreiraFicticia().colunas.slice(1) }],
    ['linha curta', { ...gerarCarreiraFicticia(), linhas: [[1, 'a']] }],
    ['posição desconhecida', comJogador('posicoes', ['XX'])],
    ['overall em texto', comJogador('overall', '80')],
  ])('%s dá formato', async (_nome, dados) => {
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test.each([
    ['nota', 10.1], ['nota', -1], ['gols', -1], ['assistencias', -1], ['minutos', -1], ['gols', 1.5],
  ])('atuação com %s igual a %d dá formato', async (nomeDoCampo, valor) => {
    const dados = gerarCarreiraFicticia()
    Object.assign(dados.partidas[0]!.atuacoes[0]!, { [nomeDoCampo]: valor })
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test.each([['golsPro', -1], ['golsContra', -1], ['tipo', 'outro'], ['data', '2026-02-30'], ['mando', 'neutro']])(
    'partida com %s igual a %s dá formato',
    async (nomeDoCampo, valor) => {
      const dados = gerarCarreiraFicticia()
      Object.assign(dados.partidas[0]!, { [nomeDoCampo]: valor })
      expect(await codigoDe(arquivo(dados))).toBe('formato')
    },
  )

  test('aceita nota 0 e 10 e verba preenchida', async () => {
    const dados = gerarCarreiraFicticia()
    dados.partidas[0]!.atuacoes[0]!.nota = 0
    dados.partidas[0]!.atuacoes[1]!.nota = 10
    const lido = await lerArquivo(arquivo({ ...dados, verba: 1_500_000 }))
    expect(lido.dados.verba).toBe(1_500_000)
  })

  test('mais de 40 atuações numa partida dá formato, antes de olhar uma por uma', async () => {
    const dados = gerarCarreiraFicticia()
    const uma = dados.partidas[0]!.atuacoes[0]!
    dados.partidas[0]!.atuacoes = Array.from({ length: 40 }, (_, i) => ({ ...uma, id: i + 1 }))
    await expect(lerArquivo(arquivo(dados))).resolves.toBeDefined()

    dados.partidas[0]!.atuacoes = new Array(41).fill(0)
    await expect(lerArquivo(arquivo(dados))).rejects.toMatchObject({
      codigo: 'formato',
      cause: 'lista atuacoes acima do limite',
    })
  })

  test.each([
    ['gols', 30, 31], ['assistencias', 30, 31], ['minutos', 150, 151],
  ])('atuação com %s vai até %d', async (nomeDoCampo, teto, acima) => {
    const dados = gerarCarreiraFicticia()
    Object.assign(dados.partidas[0]!.atuacoes[0]!, { [nomeDoCampo]: teto })
    await expect(lerArquivo(arquivo(dados))).resolves.toBeDefined()
    Object.assign(dados.partidas[0]!.atuacoes[0]!, { [nomeDoCampo]: acima })
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test.each(['golsPro', 'golsContra'] as const)('%s de uma partida vai até 50', async (nomeDoCampo) => {
    const dados = gerarCarreiraFicticia()
    dados.partidas[0]![nomeDoCampo] = 50
    await expect(lerArquivo(arquivo(dados))).resolves.toBeDefined()
    dados.partidas[0]![nomeDoCampo] = 51
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test('partida com chave repetida dá formato', async () => {
    const dados = gerarCarreiraFicticia()
    dados.partidas[1]!.chave = dados.partidas[0]!.chave
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test('jogador repetido na mesma partida dá formato', async () => {
    const dados = gerarCarreiraFicticia()
    dados.partidas[0]!.atuacoes[1]!.id = dados.partidas[0]!.atuacoes[0]!.id
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test.each(['verba', 'verbaInicial', 'verbaSalarial'] as const)(
    '%s: ausente vira null, e negativa ou em texto dá formato',
    async (nomeDoCampo) => {
      const dados = gerarCarreiraFicticia()
      expect((await lerArquivo(arquivo({ ...dados, [nomeDoCampo]: undefined }))).dados[nomeDoCampo]).toBeNull()
      expect((await lerArquivo(arquivo({ ...dados, [nomeDoCampo]: 0 }))).dados[nomeDoCampo]).toBe(0)
      expect(await codigoDe(arquivo({ ...dados, [nomeDoCampo]: -1 }))).toBe('formato')
      expect(await codigoDe(arquivo({ ...dados, [nomeDoCampo]: '10' }))).toBe('formato')
    },
  )

  test('sem os campos de dado parcial, nada é tratado como completo', async () => {
    const dados = gerarCarreiraFicticia()
    const antigo = {
      ...dados,
      incompletos: undefined,
      avisos: undefined,
      partidas: dados.partidas.map((partida) => ({ ...partida, atuacoesCompletas: undefined })),
    }
    const lido = await lerArquivo(arquivo(antigo))
    expect(lido.dados.incompletos).toEqual([])
    expect(lido.dados.avisos).toEqual([])
    expect(lido.dados.partidas.every((p) => p.atuacoesCompletas === false)).toBe(true)
  })

  test('entrega os jogadores incompletos, os avisos e as partidas incompletas', async () => {
    const dados = gerarCarreiraFicticia({ incompleta: true })
    const lido = await lerArquivo(arquivo(dados))
    expect(lido.dados.incompletos).toEqual(dados.incompletos)
    expect(lido.dados.avisos).toEqual(dados.avisos)
    expect(lido.dados.partidas.at(-1)!.atuacoesCompletas).toBe(false)
  })

  test('aviso vai até 200 caracteres', async () => {
    const dados = gerarCarreiraFicticia()
    await expect(lerArquivo(arquivo({ ...dados, avisos: ['a'.repeat(200)] }))).resolves.toBeDefined()
    expect(await codigoDe(arquivo({ ...dados, avisos: ['a'.repeat(201)] }))).toBe('formato')
  })

  test.each([['incompletos', ['1']], ['avisos', [1]], ['avisos', 'um aviso']])(
    '%s com tipo errado dá formato',
    async (nomeDoCampo, valor) => {
      expect(await codigoDe(arquivo({ ...gerarCarreiraFicticia(), [nomeDoCampo]: valor }))).toBe('formato')
    },
  )

  test('sem os números das camisas, a lista vem vazia', async () => {
    const lido = await lerArquivo(arquivo({ ...gerarCarreiraFicticia(), numeros: undefined }))
    expect(lido.dados.numeros).toEqual([])
  })

  test.each([0, 100, 1.5])('camisa %d dá formato', async (numero) => {
    const dados = gerarCarreiraFicticia()
    dados.numeros[0]!.numero = numero
    expect(await codigoDe(arquivo(dados))).toBe('formato')
  })

  test.each([1, 99])('camisa %d é aceita', async (numero) => {
    const dados = gerarCarreiraFicticia()
    dados.numeros[0]!.numero = numero
    expect((await lerArquivo(arquivo(dados))).dados.numeros[0]!.numero).toBe(numero)
  })

  test('jogos não lidos: ausente vira lista vazia', async () => {
    const lido = await lerArquivo(arquivo({ ...gerarCarreiraFicticia(), jogosNaoLidos: undefined }))
    expect(lido.dados.jogosNaoLidos).toEqual([])
  })

  test('jogos não lidos aceitam tipo desconhecido e recusam o que não é jogo', async () => {
    const dados = gerarCarreiraFicticia()
    const jogo = { data: '2026-09-01', tipo: null }
    expect((await lerArquivo(arquivo({ ...dados, jogosNaoLidos: [jogo] }))).dados.jogosNaoLidos).toEqual([jogo])
    for (const errado of [{ data: 'ontem', tipo: null }, { data: '2026-09-01', tipo: 'outro' }, { tipo: null }]) {
      expect(await codigoDe(arquivo({ ...dados, jogosNaoLidos: [errado] }))).toBe('formato')
    }
  })

  test('estatísticas lidas: ausente vale false', async () => {
    expect((await lerArquivo(arquivo(gerarCarreiraFicticia()))).dados.estatisticasLidas).toBe(true)
    const lido = await lerArquivo(arquivo({ ...gerarCarreiraFicticia(), estatisticasLidas: undefined }))
    expect(lido.dados.estatisticasLidas).toBe(false)
    expect(await codigoDe(arquivo({ ...gerarCarreiraFicticia(), estatisticasLidas: 'sim' }))).toBe('formato')
  })

  test('a mensagem de erro é em português e diz o que fazer', async () => {
    await expect(lerArquivo(blob(new Uint8Array()))).rejects.toThrow(/Escolha/)
  })

  test('texto com HTML permanece texto', async () => {
    const nome = '<img src=x onerror="alert(1)"> & &amp;'
    const lido = await lerArquivo(arquivo(comJogador('nome', nome)))
    expect(lido.jogadores[0]!.nome).toBe(nome)
  })

  test('aceita campos sem dado: nome, clube, gênero, salário, atributo e jogos da tabela', async () => {
    const dados = comJogador('nome', null)
    for (const campo of ['genero', 'salario', 'clausula', 'contratoAte', 'clubeId', 'clube', 'liga', 'donoId']) {
      dados.linhas[0]![dados.colunas.indexOf(campo)] = null
    }
    const atributos = dados.linhas[0]![dados.colunas.indexOf('atributos')] as Record<string, number | null>
    atributos.finishing = null
    dados.classificacao[0]!.clube = null
    dados.verba = null
    Object.assign(dados.partidas[0]!, { competicaoNome: null, rodada: null, adversario: null })
    Object.assign(dados.partidas[0]!.atuacoes[0]!, { minutos: null, nota: null, notaExata: false, posicao: null })

    const lido = await lerArquivo(arquivo(dados))
    expect(lido.jogadores[0]).toMatchObject({ nome: null, clube: null, salario: null })
    expect(lido.jogadores[0]!.atributos.finishing).toBeNull()
    expect(lido.dados.classificacao[0]!.clube).toBeNull()
    expect(lido.dados.partidas[0]!.atuacoes[0]).toMatchObject({ minutos: null, nota: null, posicao: null })
    expect(lido.dados.verba).toBeNull()
  })

  test('aceita todas as posições que o leitor pode gravar', async () => {
    const lido = await lerArquivo(arquivo(comJogador('posicoes', [...POSICOES])))
    expect(lido.jogadores[0]!.posicoes).toHaveLength(28)
  })
})
