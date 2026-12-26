import { beforeEach, describe, expect, test, vi } from 'vitest'
import { registrosComProblema } from '../dados/backup'
import { exemplos, partida, pastaFalsa } from '../dados/backup.test-util'
import { db } from '../dados/banco'
import { copiasDeAntes } from '../dados/copiaAutomatica'
import { novoRegistro, type Partida, type Transferencia } from '../dados/modelos'
import { partidaImportada, salvarPartidas } from '../dados/partidas'
import { repos } from '../dados/repositorios'
import { encerrarTemporada } from '../dados/temporadas'
import { registrarTransferencia } from '../dados/transferencias'
import { aplicar, prepararPrevia, ultimaImportacao } from './aplicar'
import { doElenco, salvarNaData, tirar, trazer, type Ajuste } from './carreira.test-util'
import { chaveDe, type Escolhas, type Previa } from './comparar'

beforeEach(async () => {
  vi.restoreAllMocks()
  await db.delete()
  await db.open()
})

/** Importa aceitando todas as propostas, como faz quem só confirma. */
async function importar(data: string, ajustar?: Ajuste, escolhas: Partial<Escolhas> = {}): Promise<Previa> {
  const previa = await prepararPrevia(await salvarNaData(data, ajustar))
  await aplicar(previa, {
    transferenciasAceitas: [...previa.propostas, ...previa.propostasDaVolta].map((p) => p.id),
    arquivarPosteriores: false,
    ...escolhas,
  })
  return previa
}

/** Todo o banco, com os arquivados. */
async function fotografia() {
  const tudo: Record<string, unknown[]> = {}
  for (const [nome, repo] of Object.entries(repos)) {
    const lista: { id: string }[] = await repo.listar({ arquivados: true })
    tudo[nome] = lista.sort((a, b) => a.id.localeCompare(b.id))
  }
  return tudo
}

const digitada = (dados: Partial<Partida>): Partida => ({
  ...partida('digitada', '2026-09-01T00:00:00.000Z'),
  chaveSave: null,
  atuacoes: [],
  cartoes: [],
  gols: [],
  lesoes: [],
  sliderVersaoId: null,
  ...dados,
})

const porChave = async (chave: string) => (await repos.partidas.listar()).filter((p) => p.chaveSave === chave)

describe('primeira importação', () => {
  test('grava elenco, base, temporada, verba, fotos, partidas e um 4-4-2 sugerido, sem propor transferências', async () => {
    const previa = await importar('2026-10-15')
    expect(previa).toMatchObject({ primeira: true, saveAntigo: false, propostas: [], mudancas: [], saidas: [] })

    const { dados } = previa.arquivo
    expect((await repos.jogadores.listar()).filter((j) => j.noElenco)).toHaveLength(28)
    expect((await repos.base.obter('base'))?.jogadores).toHaveLength(previa.arquivo.jogadores.length)
    const temporadas = await repos.temporadas.listar()
    expect(temporadas).toMatchObject([
      { inicio: '2026-07-01', encerrada: false, resumo: null, verbaTransferencias: dados.verba },
    ])
    const partidas = await repos.partidas.listar()
    expect(partidas).toHaveLength(dados.partidas.length)
    expect(partidas.every((p) => p.temporadaId === temporadas[0]!.id && p.natureza === 'jogo')).toBe(true)

    // A foto do começo da temporada e a de hoje.
    const fotos = await repos.fotos.listar()
    expect(new Set(fotos.map((f) => f.data))).toEqual(new Set(['2026-07-01', '2026-10-15']))
    expect(fotos).toHaveLength(56)
    const primeiro = dados.inicioTemporada[0]!
    expect(fotos.find((f) => f.jogadorId === primeiro.id && f.data === '2026-07-01')!.jogador).toMatchObject({
      overall: primeiro.overall, atributos: primeiro.atributos,
    })

    const taticas = await repos.taticas.listar()
    expect(taticas).toMatchObject([{ formacao: '4-4-2', ativa: true }])
    const titulares = Object.values(taticas[0]!.titulares)
    expect(titulares.filter((id) => id !== null)).toHaveLength(11)
    expect(new Set(titulares).size).toBe(11)
    expect(await registrosComProblema()).toEqual([])
  })

  test('cada partida ganha um acontecimento de resultado com o placar dela', async () => {
    await importar('2026-09-15')
    const partidas = await repos.partidas.listar()
    const acontecimentos = (await repos.acontecimentos.listar()).filter((a) => a.tipo === 'resultado')
    expect(acontecimentos).toHaveLength(partidas.length)
    for (const p of partidas) {
      expect(acontecimentos.find((a) => a.refId === p.id)).toMatchObject({
        tipo: 'resultado', data: p.data, dados: { golsPro: p.golsPro, golsContra: p.golsContra },
      })
    }
  })

  test('as sequências contam também nos jogos importados, e repetir não muda nada', async () => {
    const ganhar: Ajuste = (r) => {
      for (const p of r.partidas) Object.assign(p, { golsPro: 9, golsContra: 0 })
    }
    await importar('2026-10-15', ganhar)
    const doTipo = async () => (await repos.acontecimentos.listar()).filter((a) => a.tipo === 'sequencia')
    const antes = await doTipo()
    expect(antes).toMatchObject([{ dados: { resultado: 'V', jogos: 3 } }])
    await importar('2026-10-15', ganhar)
    expect(await doTipo()).toEqual(antes)
  })

  test('não toca numa tática que já existe', async () => {
    const { taticas } = exemplos()
    await repos.taticas.salvar(taticas)
    await importar('2026-07-01')
    expect(await repos.taticas.listar()).toEqual([taticas])
  })

  test('partida nova recebe a versão de sliders em uso; a guardada mantém a dela', async () => {
    const { sliders } = exemplos()
    await repos.sliders.salvar([{ ...sliders, id: 'velha', ativa: false }, { ...sliders, id: 'em uso' }])
    await importar('2026-09-01')
    expect(new Set((await repos.partidas.listar()).map((p) => p.sliderVersaoId))).toEqual(new Set(['em uso']))

    await repos.sliders.salvar([{ ...sliders, id: 'em uso', ativa: false }, { ...sliders, id: 'outra' }])
    await importar('2026-10-15')
    for (const p of await repos.partidas.listar()) {
      expect(p.sliderVersaoId).toBe(p.data! <= '2026-09-01' ? 'em uso' : 'outra')
    }
  })

  test('sem versão de sliders em uso, a partida fica sem versão', async () => {
    await importar('2026-09-01')
    expect((await repos.partidas.listar()).every((p) => p.sliderVersaoId === null)).toBe(true)
  })
})

describe('repetir', () => {
  test('a mesma importação duas vezes não muda nada', async () => {
    const previa = await importar('2026-10-15')
    const antes = await fotografia()
    await importar('2026-10-15')
    expect(await fotografia()).toEqual(antes)
    // Nem confirmando de novo a mesma prévia.
    await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })
    expect(await fotografia()).toEqual(antes)
  })

  test('repetir com transferências aceitas não as duplica', async () => {
    await importar('2026-07-01')
    const venda: Ajuste = (r) => tirar(r, doElenco(r, 5), {})
    const previa = await importar('2026-09-01', venda)
    expect(await repos.transferencias.listar()).toHaveLength(1)
    const antes = await fotografia()
    await aplicar(previa, { transferenciasAceitas: previa.propostas.map((p) => p.id), arquivarPosteriores: false })
    await importar('2026-09-01', venda)
    expect(await fotografia()).toEqual(antes)
  })

  test('a base volta quando falta, como depois de restaurar um backup', async () => {
    await importar('2026-07-01')
    await repos.base.remover('base')
    await importar('2026-07-01')
    expect(await repos.base.obter('base')).toBeDefined()
    expect(await repos.importacoes.listar()).toHaveLength(1)
  })
})

describe('jogadores', () => {
  test('contrato digitado aparece na prévia e é substituído; nome corrigido permanece', async () => {
    await importar('2026-07-01')
    const j = (await repos.jogadores.listar())[0]!
    const { contratoAte } = j.jogador
    await repos.jogadores.salvar({ ...j, nomeCorrigido: 'Nome Certo', jogador: { ...j.jogador, contratoAte: 2040 } })

    const previa = await importar('2026-08-01')
    expect(previa.mudancas).toEqual([{ id: j.jogadorId, campo: 'contratoAte', antes: 2040, depois: contratoAte }])
    expect(await repos.jogadores.obter(j.id)).toMatchObject({ nomeCorrigido: 'Nome Certo', jogador: { contratoAte } })
  })

  test('mesmo ID com outro nascimento cria outro jogador, e o histórico fica com o anterior', async () => {
    let id = 0
    await importar('2026-07-01', (r) => void (id = doElenco(r, 0).id))
    const antigo = (await repos.jogadores.listar()).find((j) => j.jogadorId === id)!
    const previa = await importar('2026-10-01', (r) => {
      Object.assign(doElenco(r, 0), { nascimento: '2009-03-03', nome: 'Garoto Novo' })
    })
    expect(previa.propostas).toEqual([])
    expect(previa.chegadas).toMatchObject([{ id, motivo: 'base' }])
    expect(previa.saidas).toMatchObject([{ id, motivo: 'foraDoJogo' }])

    expect(await repos.jogadores.obter(antigo.id)).toMatchObject({ noElenco: false, jogador: antigo.jogador })
    expect(await repos.jogadores.obter(`${id}:2009-03-03`)).toMatchObject({ noElenco: true })
    const fotos = (await repos.fotos.listar()).filter((f) => f.jogadorId === id)
    expect(fotos.filter((f) => f.jogadorChave === antigo.id).map((f) => f.data)).toEqual(['2026-07-01'])
  })

  test('num jogo já guardado, a atuação continua com o antigo dono do ID, sem repetir', async () => {
    let id = 0
    await importar('2026-10-01', (r) => void (id = r.partidas[0]!.atuacoes[0]!.id))
    const [antes] = (await repos.partidas.listar()).sort((a, b) => a.data!.localeCompare(b.data!))
    await importar('2026-10-15', (r) => {
      r.jogadores.find((j) => j.id === id)!.nascimento = '2009-03-03'
    })
    const depois = (await repos.partidas.obter(antes!.id))!
    expect(depois.atuacoes).toEqual(antes!.atuacoes)
  })

  test('save sem nomes mantém os nomes conhecidos', async () => {
    await importar('2026-07-01')
    const antes = await repos.jogadores.listar()
    const previa = await importar('2026-08-01', (r) => r.jogadores.forEach((j) => (j.nome = null)))
    expect(previa.mudancas).toEqual([])
    expect((await repos.jogadores.listar()).map((j) => j.jogador.nome)).toEqual(antes.map((j) => j.jogador.nome))
  })

  test('elenco descartado na leitura não vira saída nem perde o lugar', async () => {
    let id = 0
    await importar('2026-07-01', (r) => void (id = doElenco(r, 3).id))
    const previa = await importar('2026-08-01', (r) => {
      ;(doElenco(r, 3) as { overall: number | null }).overall = null
    })
    expect(previa.arquivo.descartados).toBe(1)
    expect(previa).toMatchObject({ saidas: [], propostas: [] })
    expect((await repos.jogadores.listar()).find((j) => j.jogadorId === id)).toMatchObject({ noElenco: true })
  })

  test('cadastrado à mão continua no elenco', async () => {
    const { jogadores } = exemplos()
    await repos.jogadores.salvar({ ...jogadores, id: '-1:manual', jogadorId: -1, jogador: { ...jogadores.jogador, id: -1 } })
    expect((await importar('2026-07-01')).manuaisNoElenco).toBe(1)
    expect(await repos.jogadores.obter('-1:manual')).toMatchObject({ noElenco: true })
  })

  test('observado também ganha foto e aparece nas mudanças', async () => {
    const primeira = await importar('2026-07-01')
    const j = primeira.arquivo.jogadores.find((x) => x.clubeId === 700200)!
    const ref = { jogadorId: j.id, jogadorChave: chaveDe(j) }
    await repos.observados.salvar({ ...exemplos().observados, ...ref })
    await repos.jogadores.salvar({
      ...novoRegistro('jogo', 'importada'), id: ref.jogadorChave, jogadorId: j.id, jogador: j, noElenco: false, numero: null,
      nomeCorrigido: null,
    })
    const previa = await importar('2026-08-01', (r) => {
      r.jogadores.find((x) => x.id === j.id)!.overall = j.overall + 1
    })
    expect(previa.mudancas).toEqual([{ id: j.id, campo: 'overall', antes: j.overall, depois: j.overall + 1 }])
    expect((await repos.fotos.listar()).filter((f) => f.jogadorId === j.id)).toHaveLength(1)
    expect(await repos.observados.listar()).toHaveLength(1)
  })
})

describe('transferências', () => {
  const chegada = 910002

  test('chegada e saída viram propostas; só a aceita é registrada, com o acontecimento dela', async () => {
    await importar('2026-07-01')
    let origem: string | null = null
    const arquivo = await salvarNaData('2026-09-01', (r) => {
      origem = r.jogadores.find((j) => j.id === chegada)!.clube
      trazer(r, chegada)
      tirar(r, doElenco(r, 4), {})
    })
    const previa = await prepararPrevia(arquivo)
    expect(previa.chegadas).toMatchObject([{ id: chegada, motivo: null }])
    expect(previa.propostas).toMatchObject([
      { jogadorId: chegada, sentido: 'entrada', tipo: 'compra', clube: origem, valor: null, janela: 'verao' },
      { sentido: 'saida', tipo: 'venda', clube: 'Cumbre CF', salario: null },
    ])

    await aplicar(previa, { transferenciasAceitas: [previa.propostas[0]!.id], arquivarPosteriores: false })
    const registradas = await repos.transferencias.listar()
    expect(registradas).toMatchObject([{ jogadorId: chegada, entrada: 'importada', data: '2026-09-01' }])
    expect(registradas[0]!.temporadaId).toBe((await repos.temporadas.listar())[0]!.id)
    expect((await repos.acontecimentos.listar()).filter((a) => a.tipo === 'transferencia')).toMatchObject([
      { refId: registradas[0]!.id },
    ])
  })

  test('jogador livre chega e sai como livre', async () => {
    await importar('2026-07-01')
    const livre = 910006
    const previa = await importar('2026-08-01', (r) => {
      expect(r.jogadores.find((j) => j.id === livre)!.clube).toBeNull()
      trazer(r, livre)
      tirar(r, doElenco(r, 4), { clubeId: null, clube: null, liga: null })
    })
    expect(previa.propostas.map((p) => [p.sentido, p.tipo, p.clube])).toEqual([
      ['entrada', 'livre', null], ['saida', 'livre', null],
    ])
  })

  test('a já registrada, na mesma janela e sentido, não é proposta de novo', async () => {
    await importar('2026-07-01')
    const registrada: Transferencia = {
      ...exemplos().transferencias, jogadorId: chegada, jogadorChave: undefined, sentido: 'entrada',
      data: '2026-07-20', janela: 'verao',
    }
    await repos.transferencias.salvar(registrada)
    const trazida: Ajuste = (r) => void trazer(r, chegada)
    // A importação seguinte só vem no inverno, mas a janela de verão está no intervalo.
    expect((await prepararPrevia(await salvarNaData('2027-02-10', trazida))).propostas).toEqual([])

    await repos.transferencias.salvar({ ...registrada, sentido: 'saida' })
    expect((await prepararPrevia(await salvarNaData('2027-02-10', trazida))).propostas).toHaveLength(1)
  })

  test('digitada para um jogador cadastrado à mão vale pelo nome', async () => {
    await importar('2026-07-01')
    await repos.transferencias.salvar({
      ...exemplos().transferencias, jogadorId: -3, jogadorChave: '-3:manual', nome: 'joão reforço', data: '2026-07-20',
    })
    const previa = await importar('2026-08-01', (r) => void trazer(r, chegada, { nome: 'João Reforço' }))
    expect(previa.propostas).toEqual([])
  })

  test('ida por empréstimo é proposta; a volta não', async () => {
    await importar('2026-07-01')
    const ida = await importar('2026-08-01', (r) => tirar(r, doElenco(r, 4), { donoId: 260 }))
    expect(ida.propostas).toMatchObject([{ sentido: 'saida', tipo: 'emprestimo', clube: 'Cumbre CF' }])
    const volta = await importar('2027-02-01')
    expect(volta.propostas).toEqual([])
    expect(volta.chegadas).toMatchObject([{ motivo: 'voltaDeEmprestimo' }])
  })

  test('vendido enquanto estava emprestado vira proposta de venda', async () => {
    await importar('2026-07-01')
    await importar('2026-08-01', (r) => tirar(r, doElenco(r, 4), { donoId: 260 }))
    const previa = await importar('2027-02-01', (r) => tirar(r, doElenco(r, 4), {}))
    expect(previa.saidas).toEqual([])
    expect(previa.propostas).toMatchObject([{ sentido: 'saida', tipo: 'venda' }])
  })

  test('emprestado recebido: a chegada é empréstimo, o fim não é venda, e a compra depois é compra', async () => {
    await importar('2026-07-01')
    // O 18º do elenco fictício já é emprestado.
    const fim = await prepararPrevia(await salvarNaData('2026-09-01', (r) => tirar(r, doElenco(r, 17), {})))
    expect(fim.propostas).toEqual([])
    expect(fim.saidas).toMatchObject([{ motivo: 'fimDeEmprestimo' }])

    const compra = await prepararPrevia(await salvarNaData('2026-09-01', (r) => void (doElenco(r, 17).donoId = null)))
    expect(compra.propostas).toMatchObject([{ sentido: 'entrada', tipo: 'compra', clube: 'Cumbre CF' }])

    const vinda = await prepararPrevia(
      await salvarNaData('2026-09-01', (r) => void trazer(r, chegada, { donoId: 700200 })),
    )
    expect(vinda.propostas).toMatchObject([{ sentido: 'entrada', tipo: 'emprestimo', clube: 'Cumbre CF' }])
  })

  test('movimento com a base e aposentadoria não são propostos', async () => {
    await importar('2026-07-01')
    const previa = await importar('2027-02-01', (r) => {
      const daBase = r.jogadores.find((j) => j.clube === 'Academia')!
      trazer(r, daBase.id)
      tirar(r, doElenco(r, 4), { clubeId: null, clube: 'Academia' })
      tirar(r, doElenco(r, 5), { aposentado: true })
    })
    expect(previa.propostas).toEqual([])
    expect(previa.chegadas.map((c) => c.motivo)).toEqual(['base'])
    expect(previa.saidas.map((c) => c.motivo).sort()).toEqual(['base', 'foraDoJogo'])
  })
})

describe('partidas', () => {
  test('a digitada com o mesmo adversário e data é unida: placar do save, anotações do usuário', async () => {
    const arquivo = await salvarNaData('2026-09-15')
    const [doSave] = arquivo.dados.partidas
    const cartoes: Partida['cartoes'] = [{ jogadorId: 1, cor: 'amarelo', minuto: 5 }]
    const lesoes: Partida['lesoes'] = [{ jogadorId: 1, descricao: 'coxa' }]
    const minha = digitada({
      // Sem a sigla e com outra caixa, como se digita.
      adversario: doSave!.adversario!.replace(/^(CD|UD|SD|CF) /, '').toUpperCase(),
      data: doSave!.data, mando: doSave!.mando, golsPro: 9, golsContra: 9, cartoes, lesoes, sliderVersaoId: 'v1',
      observacao: 'Estádio cheio',
    })
    await salvarPartidas([minha])
    const [acontecimento] = await repos.acontecimentos.listar()
    await repos.textos.salvar({ ...exemplos().textos, acontecimentoId: acontecimento!.id })

    const previa = await prepararPrevia(arquivo)
    expect(previa.partidas.unidas).toHaveLength(1)
    await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })

    expect(await repos.partidas.listar()).toHaveLength(arquivo.dados.partidas.length)
    const unida = (await repos.partidas.obter('digitada'))!
    expect(unida).toMatchObject({
      chaveSave: doSave!.chave, golsPro: doSave!.golsPro, golsContra: doSave!.golsContra, cartoes, lesoes, observacao: 'Estádio cheio',
      sliderVersaoId: 'v1', rascunho: false, criadoEm: minha.criadoEm,
    })
    expect(unida.atuacoes).toHaveLength(doSave!.atuacoes.length)
    expect(await registrosComProblema()).toEqual([])
    // O texto que citava 9 a 9 fica marcado.
    expect(await repos.textos.listar()).toMatchObject([{ desatualizado: true }])
    expect((await repos.acontecimentos.listar()).filter((a) => a.refId === 'digitada')).toMatchObject([
      { id: acontecimento!.id, dados: { golsPro: doSave!.golsPro } },
    ])
  })

  test('a digitada sem data é unida pelo adversário, mando e tipo; outro mando ou tipo não', async () => {
    const arquivo = await salvarNaData('2026-10-15')
    const naLiga = arquivo.dados.partidas.find((p) => p.tipo === 'liga')!
    const comum = { adversario: naLiga.adversario!, data: null, golsPro: null, golsContra: null }
    await importar('2026-07-01')
    const temporadaId = (await repos.temporadas.listar())[0]!.id
    await repos.partidas.salvar([
      digitada({ ...comum, id: 'certa', temporadaId, mando: naLiga.mando, tipo: 'liga', rascunho: true }),
      digitada({ ...comum, id: 'mando', temporadaId, mando: naLiga.mando === 'casa' ? 'fora' : 'casa', tipo: 'liga' }),
      digitada({ ...comum, id: 'copa', temporadaId, mando: naLiga.mando, tipo: 'copa' }),
    ])
    await importar('2026-10-15')
    expect(await repos.partidas.obter('certa')).toMatchObject({ chaveSave: naLiga.chave, rascunho: false })
    expect(await repos.partidas.obter('mando')).toMatchObject({ chaveSave: null, data: null })
    expect(await repos.partidas.obter('copa')).toMatchObject({ chaveSave: null, data: null })
  })

  test('atuação que o save não traz mais continua guardada, e a nova entra', async () => {
    let chave = ''
    await importar('2026-10-01', (r) => {
      chave = r.partidas[0]!.chave
      r.partidas[0]!.atuacoes = r.partidas[0]!.atuacoes.slice(0, 10)
    })
    const antes = (await porChave(chave))[0]!
    await importar('2026-10-15', (r) => {
      r.partidas[0]!.atuacoes = r.partidas[0]!.atuacoes.slice(6)
      r.partidas[0]!.atuacoesCompletas = false
    })
    const [depois, ...resto] = await porChave(chave)
    expect(resto).toEqual([])
    expect(depois!.id).toBe(antes.id)
    expect(depois!.atuacoes).toHaveLength(16)
    expect(depois!.atuacoes.slice(0, 6)).toEqual(antes.atuacoes.slice(0, 6))
  })

  test('partida que o save não traz mais continua guardada', async () => {
    await importar('2026-10-15')
    const antes = await repos.partidas.listar()
    const previa = await importar('2026-10-20', (r) => (r.partidas = r.partidas.slice(-2)))
    expect((await repos.partidas.listar()).length).toBeGreaterThanOrEqual(antes.length)
    for (const p of antes) expect(await repos.partidas.obter(p.id)).toMatchObject({ arquivado: false })
    expect(previa.jogosFaltando).toBe(0)
  })

  test('nota exata não é trocada pela arredondada nem por nenhuma; a arredondada é trocada pela exata', async () => {
    const comNotas = (notas: [number | null, boolean][]): Ajuste => (r) =>
      notas.forEach(([nota, notaExata], i) => Object.assign(r.partidas[0]!.atuacoes[i]!, { nota, notaExata }))
    let chave = ''
    await importar('2026-10-01', (r) => {
      chave = r.partidas[0]!.chave
      comNotas([[7.4, true], [6.6, true], [8, false]])(r)
    })
    await importar('2026-10-15', comNotas([[7, false], [null, false], [7.9, true]]))
    const [{ atuacoes }] = (await porChave(chave)) as [Partida]
    expect(atuacoes.slice(0, 3).map((a) => [a.nota, a.notaExata])).toEqual([[7.4, true], [6.6, true], [7.9, true]])
  })

  test.each([
    ['placar', (p: { golsContra: number }) => void (p.golsContra += 1)],
    ['mando', (p: { mando: string }) => void (p.mando = p.mando === 'casa' ? 'fora' : 'casa')],
  ])('%s diferente é jogo refeito; ao só completar o histórico, nunca muda', async (_, mudar) => {
    let chave = ''
    const outro: Ajuste = (r) => mudar(r.partidas.find((p) => p.chave === chave)! as never)
    await importar('2026-10-01', (r) => {
      chave = r.partidas[0]!.chave
      r.partidas[0]!.atuacoes = []
    })
    const [antes] = await porChave(chave)
    await importar('2026-09-01', outro)
    const { golsPro, golsContra, mando } = antes!
    expect(await repos.partidas.obter(antes!.id)).toMatchObject({ golsPro, golsContra, mando, arquivado: false })

    expect((await importar('2026-10-01', outro)).partidas.refeitas).toHaveLength(1)
    expect(await repos.partidas.obter(antes!.id)).toMatchObject({ golsPro, golsContra, mando, arquivado: true })
  })

  test('jogo refeito depois de voltar o save: o anterior é arquivado inteiro e o novo vale', async () => {
    let chave = ''
    await importar('2026-10-01', (r) => void (chave = r.partidas.at(-1)!.chave))
    const antes = (await porChave(chave))[0]!
    await repos.partidas.salvar({ ...antes, cartoes: [{ jogadorId: 1, cor: 'vermelho', minuto: 80 }] })
    const refazer: Ajuste = (r) => {
      const p = r.partidas.find((x) => x.chave === chave)!
      p.golsPro += 2
      p.atuacoes[3]!.gols += 2
    }
    const previa = await importar('2026-10-01', refazer)
    expect(previa.partidas.refeitas).toHaveLength(1)
    const [depois, ...resto] = await porChave(chave)
    expect(resto).toEqual([])
    expect(depois).toMatchObject({ golsPro: antes.golsPro! + 2, cartoes: [] })
    expect(await repos.partidas.obter(antes.id)).toMatchObject({ arquivado: true, cartoes: [{ cor: 'vermelho' }] })
    const visiveis = await repos.acontecimentos.listar()
    expect(visiveis.filter((a) => a.refId === antes.id)).toEqual([])
    expect(visiveis.filter((a) => a.refId === depois!.id)).toHaveLength(1)

    const estado = await fotografia()
    await importar('2026-10-01', refazer)
    expect(await fotografia()).toEqual(estado)
  })
})

describe('dado parcial', () => {
  test('buraco entre o guardado e o save: a tabela conta mais jogos da liga', async () => {
    await importar('2026-09-01')
    const previa = await prepararPrevia(
      await salvarNaData('2027-03-01', (r) => (r.partidas = r.partidas.slice(-3))),
    )
    expect(previa.jogosFaltando).toBeGreaterThan(0)
    expect(previa.notasPodemFaltar).toHaveLength(28)
  })

  test('sem buraco, só os incompletos; e deixam de ser quando o guardado cobre', async () => {
    const semUm: Ajuste = (r) => {
      const ultima = r.partidas.at(-1)!
      r.incompletos = [ultima.atuacoes.pop()!.id]
      ultima.atuacoesCompletas = false
      r.avisos = ['Frase do leitor.']
    }
    const previa = await prepararPrevia(await salvarNaData('2026-10-01', semUm))
    expect(previa).toMatchObject({ jogosFaltando: 0, notasPodemFaltar: previa.arquivo.dados.incompletos })
    expect(previa.notasPodemFaltar).toHaveLength(1)

    await importar('2026-10-01', (r) => r.partidas.forEach((p) => (p.atuacoesCompletas = true)))
    expect((await prepararPrevia(await salvarNaData('2026-10-01', semUm))).notasPodemFaltar).toEqual([])
    await importar('2026-10-01', semUm)
    expect((await ultimaImportacao())!).toMatchObject({ avisos: ['Frase do leitor.'] })
  })

  test('save sem estatísticas não apaga partidas nem classificação', async () => {
    await importar('2026-10-01')
    const partidas = await repos.partidas.listar()
    await importar('2026-10-15', (r) => Object.assign(r, { partidas: [], classificacao: [], verba: null }))
    expect(await repos.partidas.listar()).toEqual(partidas)
    expect(await repos.classificacoes.listar()).toHaveLength(1)
    expect((await repos.temporadas.listar())[0]!.verbaTransferencias).not.toBeNull()
  })
})

test('virada de temporada: outra temporada começa e os números da anterior ficam', async () => {
  await importar('2027-05-30')
  const antes = await repos.partidas.listar()
  await importar('2027-07-10', (r) => {
    Object.assign(r, { partidas: [], verba: 5_000_000 })
    for (const l of r.classificacao) l.jogos = 0
  })
  const temporadas = (await repos.temporadas.listar()).sort((a, b) => a.inicio.localeCompare(b.inicio))
  expect(temporadas.map((t) => t.inicio)).toEqual(['2026-07-01', '2027-07-01'])
  expect(temporadas[1]!.verbaTransferencias).toBe(5_000_000)
  expect(temporadas[0]!.verbaTransferencias).not.toBe(5_000_000)
  expect(await repos.partidas.listar()).toEqual(antes)
  expect(antes.every((p) => p.temporadaId === temporadas[0]!.id)).toBe(true)
  // Primeira foto da temporada nova: o começo dela.
  const fotos = (await repos.fotos.listar()).filter((f) => f.temporadaId === temporadas[1]!.id)
  expect(new Set(fotos.map((f) => f.data))).toEqual(new Set(['2027-07-01', '2027-07-10']))
  expect(await registrosComProblema()).toEqual([])
})

describe('save antigo', () => {
  async function comPosteriores() {
    await importar('2026-08-15')
    await importar('2026-10-15')
    const temporadaId = (await repos.temporadas.listar())[0]!.id
    const { lancamentos, metas } = exemplos()
    await repos.lancamentos.salvar({ ...lancamentos, data: '2026-10-01', transferenciaId: null, temporadaId })
    await repos.metas.salvar({ ...metas, temporadaId })
  }

  test('arquivar esconde o que veio depois sem apagar, guarda uma cópia antes e passa a valer', async () => {
    await comPosteriores()
    const total = Object.fromEntries(Object.entries(await fotografia()).map(([n, l]) => [n, l.length]))
    const previa = await prepararPrevia(await salvarNaData('2026-09-01'))
    expect(previa).toMatchObject({ saveAntigo: true, propostas: [] })
    expect(previa.posteriores.partidas).toBeGreaterThan(0)
    expect(await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: true })).toMatchObject({ arquivou: true })

    expect((await repos.partidas.listar()).every((p) => p.data! <= '2026-09-01')).toBe(true)
    expect(await repos.lancamentos.listar()).toEqual([])
    expect(await repos.metas.listar()).toHaveLength(1)
    expect((await ultimaImportacao())!.dataCarreira).toBe('2026-09-01')
    expect((await repos.base.obter('base'))!.dataCarreira).toBe('2026-09-01')
    for (const [nome, lista] of Object.entries(await fotografia())) {
      expect(lista.length, nome).toBeGreaterThanOrEqual(total[nome]!)
    }
    expect(await registrosComProblema()).toEqual([])
    const copia = JSON.parse((await copiasDeAntes())[0]!.texto)
    expect(copia.dados.lancamentos).toMatchObject([{ arquivado: false }])
    expect(copia.dados.importacoes).toHaveLength(2)

    // Confirmar a mesma prévia outra vez não troca a cópia de antes nem muda nada.
    const depois = await fotografia()
    await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: true })
    expect(await fotografia()).toEqual(depois)
  })

  test('voltar para um save já importado põe a base dele de volta', async () => {
    await comPosteriores()
    await importar('2026-08-15', undefined, { arquivarPosteriores: true })
    expect((await repos.base.obter('base'))!.dataCarreira).toBe('2026-08-15')
    expect(await repos.importacoes.listar()).toHaveLength(1)
  })

  test('o que se joga de novo depois de voltar não encosta no arquivado', async () => {
    await comPosteriores()
    await importar('2026-09-01', undefined, { arquivarPosteriores: true })
    const arquivadas = (await repos.partidas.listar({ arquivados: true })).filter((p) => p.arquivado)
    await importar('2026-10-15', (r) => {
      for (const p of r.partidas.filter((x) => x.data > '2026-09-01')) p.golsContra += 1
    })
    for (const p of arquivadas) expect(await repos.partidas.obter(p.id)).toEqual(p)
    const chaves = (await repos.partidas.listar()).map((p) => p.chaveSave)
    expect(new Set(chaves).size).toBe(chaves.length)
    expect(chaves.length).toBeGreaterThan(0)
  })

  /** Um negócio digitado, com a data que o formulário sugere: a do último save. */
  const digitado = async (nome: string, dados: Partial<Transferencia> = {}) => {
    await new Promise((pronto) => setTimeout(pronto, 5))
    const t: Transferencia = {
      ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome, sentido: 'entrada', tipo: 'compra', valor: 500_000, salario: null,
      clube: null, data: '2026-08-15', temporadaId: (await repos.temporadas.listar())[0]?.id ?? 'temporada:2026-07-01',
      janela: 'verao', justificativa: null, ...dados,
    }
    await registrarTransferencia(t)
    await new Promise((pronto) => setTimeout(pronto, 5))
    return t
  }

  test('voltar arquiva também o digitado na mesma data depois daquele save, com o dinheiro, o alerta e os textos', async () => {
    await digitado('Antes do Save')
    await importar('2026-08-15')
    await digitado('Depois do Save')
    await digitado('Mostrado no Save', { naVerbaDoSave: true })
    const { lancamentos } = exemplos()
    const temporadaId = (await repos.temporadas.listar())[0]!.id
    await repos.lancamentos.salvar({
      ...lancamentos, entrada: 'manual', criadoEm: new Date().toISOString(), data: '2026-08-15', transferenciaId: null, temporadaId,
    })
    await repos.partidas.salvar(digitada({ criadoEm: new Date().toISOString(), data: '2026-08-15', adversario: 'Outro', temporadaId }))
    await importar('2026-10-15')

    const previa = await prepararPrevia(await salvarNaData('2026-08-15'))
    const depois = (await repos.partidas.listar()).filter((p) => p.data! > '2026-08-15').length
    expect(previa.posteriores).toEqual({ partidas: depois + 1, transferencias: 1, lancamentos: 1 })
    await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: true })

    const ficam = ['Antes do Save', 'Mostrado no Save']
    expect((await repos.transferencias.listar()).map((t) => t.nome).sort()).toEqual(ficam)
    expect((await repos.lancamentos.listar()).map((l) => l.descricao).sort()).toEqual(ficam)
    expect(await repos.alertas.listar()).toHaveLength(2)
    const doNegocio = (await repos.acontecimentos.listar()).filter((a) => a.tipo === 'transferencia' || a.tipo === 'alerta')
    expect(doNegocio.map((a) => a.dados.nome).sort()).toEqual([...ficam, ...ficam].sort())
    expect(await repos.partidas.obter('digitada')).toMatchObject({ arquivado: true })
    expect((await repos.transferencias.listar({ arquivados: true }))).toHaveLength(3)
    expect(await registrosComProblema()).toEqual([])
  })

  test('na volta a um save que não tinha sido importado, vale o de mesma data', async () => {
    await importar('2026-08-15')
    await digitado('Depois do Save')
    await importar('2026-10-15')
    await importar('2026-08-15', (r) => (r.verba = 77), { arquivarPosteriores: true })
    expect(await repos.transferencias.listar()).toEqual([])
  })

  test('voltar para antes do fim de uma temporada encerrada a reabre', async () => {
    await importar('2027-05-30')
    await importar('2027-07-10', (r) => (r.partidas = []))
    const [primeira] = (await repos.temporadas.listar()).filter((t) => t.inicio === '2026-07-01')
    await repos.temporadas.salvar({ ...primeira!, encerrada: true, fim: '2027-06-30' })
    await importar('2027-02-01', undefined, { arquivarPosteriores: true })
    expect(await repos.temporadas.listar()).toMatchObject([{ id: primeira!.id, encerrada: false, fim: null }])
  })

  test('só completar o histórico não mexe na situação atual nem arquiva', async () => {
    await importar('2026-10-15', (r) => (r.partidas = r.partidas.slice(-2)))
    const antes = await fotografia()
    const previa = await importar('2026-09-01', (r) => {
      doElenco(r, 0).overall = 50
      r.verba = 1
    })
    const depois = await fotografia()
    for (const nome of ['jogadores', 'base', 'importacoes', 'temporadas', 'taticas', 'classificacoes', 'transferencias']) {
      expect(depois[nome], nome).toEqual(antes[nome])
    }
    expect(await repos.partidas.listar()).toHaveLength(2 + previa.arquivo.dados.partidas.length)
    expect((await repos.fotos.listar()).some((f) => f.data === '2026-09-01')).toBe(true)
    expect(await copiasDeAntes()).toEqual([])
    await importar('2026-09-01', (r) => {
      doElenco(r, 0).overall = 50
      r.verba = 1
    })
    expect(await fotografia()).toEqual(depois)
  })
})

describe('temporada encerrada', () => {
  const temporada = async () => (await repos.temporadas.listar()).find((t) => t.inicio === '2026-07-01')!
  const fim = async () => (await repos.acontecimentos.listar()).find((a) => a.tipo === 'fimDeTemporada')

  test('jogo importado depois de encerrar entra no resumo e no texto, sem mexer no que foi digitado', async () => {
    await importar('2027-03-01', (r) => (r.classificacao = []))
    await repos.temporadas.salvar({ ...(await temporada()), posicaoDigitada: 5 })
    await encerrarTemporada((await temporada()).id)
    const antes = await temporada()

    await importar('2027-05-30', (r) => (r.classificacao = []))
    const depois = await temporada()
    const oficiais = (await repos.partidas.listar()).filter((p) => p.tipo !== 'amistoso')
    expect(oficiais.length).toBeGreaterThan(antes.resumo!.jogos)
    expect(depois).toMatchObject({
      encerrada: true, fim: '2027-05-30', posicaoDigitada: 5, resumo: { jogos: oficiais.length, posicao: 5 },
    })
    expect(await fim()).toMatchObject({ data: '2027-05-30', dados: depois.resumo! })
    expect(await registrosComProblema()).toEqual([])

    const tudo = await fotografia()
    await importar('2027-05-30', (r) => (r.classificacao = []))
    expect(await fotografia()).toEqual(tudo)
  })

  test('completar o histórico também atualiza o resumo', async () => {
    await importar('2027-05-30', (r) => (r.partidas = r.partidas.slice(-2)))
    await encerrarTemporada((await temporada()).id)
    expect((await temporada()).resumo!.jogos).toBe(2)
    await importar('2027-03-01')
    expect((await temporada()).resumo!.jogos).toBeGreaterThan(2)
  })

  test('voltar para dentro dela tira o resumo e o texto do encerramento', async () => {
    await importar('2027-02-01')
    await encerrarTemporada((await temporada()).id)
    await importar('2027-07-10', (r) => (r.partidas = []))
    await importar('2027-02-01', undefined, { arquivarPosteriores: true })
    expect(await temporada()).toMatchObject({ encerrada: false, fim: null, resumo: null })
    expect(await fim()).toBeUndefined()
  })
})

describe('voltar e as transferências', () => {
  const venda: Ajuste = (r) => tirar(r, doElenco(r, 4), {})
  const voltar = { arquivarPosteriores: true }

  test('a venda arquivada, que já tinha acontecido na data do save, é proposta de novo com o valor digitado', async () => {
    await importar('2026-07-10')
    await importar('2026-10-15', venda)
    const [registrada] = await repos.transferencias.listar()
    await repos.transferencias.salvar({ ...registrada!, valor: 750_000, justificativa: 'proposta boa' })

    const previa = await importar('2026-09-01', venda, voltar)
    expect(previa.propostasDaVolta).toMatchObject([{ sentido: 'saida', tipo: 'venda', valor: 750_000, data: '2026-09-01' }])
    expect(await repos.transferencias.listar()).toMatchObject([
      { sentido: 'saida', clube: 'Cumbre CF', valor: 750_000, justificativa: 'proposta boa', data: '2026-09-01' },
    ])
    expect(await repos.transferencias.obter(registrada!.id)).toMatchObject({ arquivado: true })
    // E não volta a ser proposta depois.
    expect((await importar('2026-10-15', venda)).propostas).toEqual([])
    expect(await registrosComProblema()).toEqual([])
  })

  test('a que ainda não tinha acontecido não é proposta, e a desmarcada não é registrada', async () => {
    await importar('2026-07-10')
    await importar('2026-10-15', venda)
    expect((await prepararPrevia(await salvarNaData('2026-09-01'))).propostasDaVolta).toEqual([])
    await importar('2026-09-01', venda, { ...voltar, transferenciasAceitas: [] })
    expect(await repos.transferencias.listar()).toEqual([])
  })

  test('chegada: a origem vem do registro arquivado; sem ele, fica sem clube', async () => {
    const chega: Ajuste = (r) => void trazer(r, 910002)
    await importar('2026-07-10')
    const ida = await importar('2026-10-15', chega)
    const comRegistro = await prepararPrevia(await salvarNaData('2026-09-01', chega))
    expect(comRegistro.propostasDaVolta).toMatchObject([
      { sentido: 'entrada', tipo: 'compra', clube: ida.propostas[0]!.clube },
    ])
    await repos.transferencias.remover((await repos.transferencias.listar()).map((t) => t.id))
    const semRegistro = await prepararPrevia(await salvarNaData('2026-09-01', chega))
    expect(semRegistro.propostasDaVolta).toMatchObject([{ sentido: 'entrada', tipo: 'compra', clube: null }])
  })

  test('sem importação que sobreviva, não há com o que comparar', async () => {
    await importar('2026-10-15')
    expect((await prepararPrevia(await salvarNaData('2026-09-01', venda))).propostasDaVolta).toEqual([])
  })

  test('segunda venda na mesma janela, depois da recompra, é proposta', async () => {
    await importar('2026-07-10')
    await importar('2026-07-25', venda)
    await importar('2026-08-10')
    await importar('2026-08-25', venda)
    expect((await repos.transferencias.listar()).map((t) => t.sentido).sort()).toEqual(['entrada', 'saida', 'saida'])
  })

  test('venda depois de ir e voltar de empréstimo na mesma janela é proposta', async () => {
    await importar('2026-07-10')
    await importar('2026-07-25', (r) => tirar(r, doElenco(r, 4), { donoId: 260 }))
    await importar('2026-08-10')
    expect((await importar('2026-08-25', venda)).propostas).toMatchObject([{ tipo: 'venda' }])
  })

  test('cada volta guarda a sua cópia; ficam as três últimas', async () => {
    await importar('2026-07-10')
    for (let i = 1; i <= 4; i++) {
      await importar('2026-10-15', (r) => (r.verba = i))
      await importar('2026-09-01', (r) => (r.verba = 10 + i), voltar)
    }
    const copias = await copiasDeAntes()
    expect(copias).toHaveLength(3)
    const verbas = copias.map((c) => JSON.parse(c.texto).dados.temporadas[0].verbaTransferencias)
    expect(verbas).toEqual([4, 3, 2])
  })
})

describe('fim de temporada nunca importado', () => {
  const vazia: Ajuste = (r) => {
    r.partidas = []
    for (const l of r.classificacao) l.jogos = 0
  }
  const naTabela = (jogos: number): Ajuste => (r) => {
    r.classificacao.find((l) => l.clubeId === 260)!.jogos = jogos
  }
  const marcas = async () =>
    (await repos.temporadas.listar()).sort((a, b) => a.inicio.localeCompare(b.inicio)).map((t) => t.fimNaoImportado ?? false)

  test('avisa uma vez e marca a temporada que ficou para trás', async () => {
    await importar('2027-02-01')
    const previa = await importar('2027-07-10', vazia)
    expect(previa.temporadasSemFim).toEqual(['2026/27'])
    expect(await marcas()).toEqual([true, false])
    expect(await registrosComProblema()).toEqual([])
    expect((await importar('2027-08-10', vazia)).temporadasSemFim).toEqual([])
    expect(await marcas()).toEqual([true, false])
  })

  test('com a liga inteira na tabela, não há o que avisar', async () => {
    await importar('2027-06-05', naTabela(42))
    expect((await importar('2027-07-10', vazia)).temporadasSemFim).toEqual([])
    expect(await marcas()).toEqual([false, false])
  })

  test('completar o histórico com um save do fim tira a marca; voltar para dentro dela também', async () => {
    await importar('2027-02-01')
    await importar('2027-07-10', vazia)
    await importar('2027-06-05', naTabela(42))
    expect(await marcas()).toEqual([false, false])

    await importar('2027-07-20', vazia)
    await importar('2027-03-01', undefined, { arquivarPosteriores: true })
    expect(await marcas()).toEqual([false])
  })
})

describe('chave provisória', () => {
  test('quem jogou e não estava no save recebe a chave completa quando ele volta a aparecer', async () => {
    let id = 0
    let chave = ''
    await importar('2026-10-01', (r) => {
      id = r.partidas[0]!.atuacoes[0]!.id
      chave = r.partidas[0]!.chave
      r.jogadores = r.jogadores.filter((j) => j.id !== id)
    })
    const [antes] = await porChave(chave)
    expect(antes!.atuacoes[0]!.jogadorChave).toBe(`${id}:manual`)
    const provisoria = { jogadorId: id, jogadorChave: `${id}:manual` }
    await repos.partidas.salvar({
      ...antes!,
      cartoes: [{ ...provisoria, cor: 'amarelo', minuto: 1 }],
      lesoes: [{ ...provisoria, descricao: null }],
      gols: [{ ...provisoria, assistenciaId: id, assistenciaChave: `${id}:manual`, minuto: 2 }],
      escalacao: { formacao: '4-4-2', titulares: { gol: id }, jogadorChaves: { gol: `${id}:manual`, le: null } },
    })
    await repos.transferencias.salvar({ ...exemplos().transferencias, ...provisoria, sentido: 'saida', data: '2026-08-01' })

    const previa = await importar('2026-10-15')
    const completa = chaveDe(previa.arquivo.jogadores.find((j) => j.id === id)!)
    const [depois, ...resto] = await porChave(chave)
    expect(resto).toEqual([])
    expect(depois!.atuacoes).toHaveLength(antes!.atuacoes.length)
    expect(JSON.stringify(depois)).not.toContain(`${id}:manual`)
    expect(depois!.atuacoes[0]!.jogadorChave).toBe(completa)
    expect((await repos.transferencias.listar())[0]!.jogadorChave).toBe(completa)
  })
})

test('a importada é achada pela data e pelo adversário, para não digitar o jogo outra vez', async () => {
  await importar('2026-09-15')
  const [p] = (await repos.partidas.listar()).sort((a, b) => a.data!.localeCompare(b.data!))
  const semSigla = p!.adversario.replace(/^(CD|UD|SD|CF) /, '').toLowerCase()
  expect((await partidaImportada({ data: p!.data!, adversario: semSigla }))?.id).toBe(p!.id)
  expect(await partidaImportada({ data: p!.data!, adversario: 'Outro Time' })).toBeUndefined()
  expect(await partidaImportada({ data: '2026-07-02', adversario: p!.adversario })).toBeUndefined()
  await repos.partidas.salvar({ ...p!, arquivado: true })
  expect(await partidaImportada({ data: p!.data!, adversario: p!.adversario })).toBeUndefined()
})

describe('falhas', () => {
  test('falha no meio da gravação não deixa nada pela metade', async () => {
    await importar('2026-08-15')
    const antes = await fotografia()
    const previa = await prepararPrevia(await salvarNaData('2026-10-15'))
    // A base é a última a ser gravada.
    const falha = vi.spyOn(repos.base, 'salvar').mockRejectedValueOnce(new Error('falhou'))
    await expect(aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })).rejects.toThrow('falhou')
    expect(falha).toHaveBeenCalled()
    falha.mockRestore()
    expect(await fotografia()).toEqual(antes)
  })

  test('falha ao voltar a carreira desfaz também o arquivamento', async () => {
    await importar('2026-08-15')
    await importar('2026-10-15')
    const antes = await fotografia()
    const previa = await prepararPrevia(await salvarNaData('2026-09-01'))
    vi.spyOn(repos.base, 'salvar').mockRejectedValueOnce(new Error('falhou'))
    await expect(aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: true })).rejects.toThrow('falhou')
    vi.restoreAllMocks()
    expect(await fotografia()).toEqual(antes)
  })

  test('outra importação feita depois da prévia é percebida', async () => {
    const previa = await prepararPrevia(await salvarNaData('2026-08-15'))
    await importar('2026-10-15')
    const antes = await fotografia()
    await expect(aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })).rejects.toMatchObject({
      codigo: 'mudou',
    })
    expect(await fotografia()).toEqual(antes)
  })
})

describe('cópia na pasta vinculada', () => {
  // O IndexedDB dos testes não guarda funções: a pasta falsa entra na leitura do estado.
  function vincular(pasta: ReturnType<typeof pastaFalsa>) {
    const obter = repos.preferencias.obter
    vi.spyOn(repos.preferencias, 'obter').mockImplementation(async (id) =>
      id === 'backup:estado' ? { ...exemplos().preferencias, id, valor: { ultimoEm: null, pasta } } : obter(id),
    )
    vi.spyOn(repos.preferencias, 'salvar').mockResolvedValue()
  }
  const aplicarPrimeira = async () =>
    aplicar(await prepararPrevia(await salvarNaData('2026-07-01')), { transferenciasAceitas: [], arquivarPosteriores: false })

  test('é feita quando a permissão vale', async () => {
    const pasta = pastaFalsa()
    vincular(pasta)
    expect(await aplicarPrimeira()).toMatchObject({ copiaNaPasta: 'gravada' })
    expect(pasta.arquivos.size).toBe(1)
    vi.restoreAllMocks()
  })

  test('sem permissão, não pede; se falhar, a importação continua valendo', async () => {
    const pasta = { ...pastaFalsa(), queryPermission: async () => 'prompt' as const, requestPermission: vi.fn() }
    vincular(pasta as never)
    expect(await aplicarPrimeira()).toMatchObject({ copiaNaPasta: 'semPermissao' })
    expect(pasta.requestPermission).not.toHaveBeenCalled()
    vi.restoreAllMocks()

    const cheia = pastaFalsa()
    cheia.falharAoGravar = true
    vincular(cheia)
    expect(await aplicarPrimeira()).toMatchObject({ copiaNaPasta: 'falhou' })
    vi.restoreAllMocks()
    expect(await repos.importacoes.listar()).toHaveLength(1)
  })
})
