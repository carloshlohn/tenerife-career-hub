// O que o leitor novo puxa a mais: calendário, lesões, propostas, negócios e contas. Tudo inventado.
import { beforeEach, describe, expect, test } from 'vitest'
import arquivoV1 from '../dados/backup-v1.json?raw'
import { exportar, registrosComProblema, restaurar } from '../dados/backup'
import { db } from '../dados/banco'
import { novoRegistro, type Transferencia } from '../dados/modelos'
import { repos } from '../dados/repositorios'
import { lerFontesDaVerba, mudarTransferencia, registrarTransferencia } from '../dados/transferencias'
import { verbaDaTemporada } from '../dominio/financas'
import { aplicar, prepararPrevia } from './aplicar'
import { doElenco, salvarNaData, tirar, trazer, type Ajuste } from './carreira.test-util'
import type { Previa } from './comparar'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const JOGO = {
  data: '2026-08-21', competicao: 'C54', competicaoNome: null, tipo: 'liga', rodada: null, mando: 'casa',
  adversarioId: 701001, adversario: 'SD Peñasco',
} as const
const CONTAS = {
  totais: [{ codigo: 16, categoria: 'salarios', tipo: 'despesa', valor: 6000 }, { codigo: 19, categoria: null, tipo: null, valor: 50 }],
  movimentos: [{ data: null, codigo: 13, categoria: null, tipo: 'receita', valor: 90 }],
  movimentosCompletos: false,
} as const
const extras: Ajuste = (r) => void Object.assign(r, {
  proximosJogos: [JOGO], lesoes: [{ id: r.elencoIds[5], inicio: null, retorno: '2027-01-09' }],
  propostas: [{ id: r.elencoIds[6], tipo: 'venda', clubeId: 700200, clube: 'Cumbre CF', valor: 80_000, data: '2026-07-12', estado: null }],
  negocios: [], contas: CONTAS,
})
const juntos = (...ajustes: Ajuste[]): Ajuste => (r) => ajustes.forEach((a) => a(r))

const aceitar = (p: Previa) => aplicar(p, { transferenciasAceitas: p.propostas.map((x) => x.id), arquivarPosteriores: false })
async function importar(data: string, ajuste?: Ajuste) {
  const previa = await prepararPrevia(await salvarNaData(data, ajuste))
  await aceitar(previa)
  return previa
}

describe('campos novos', () => {
  test('contas sem totais lidos e com nome que o site não conhece são aceitas', async () => {
    const { dados } = await salvarNaData('2026-08-17', (r) => Object.assign(r, {
      contas: { totais: null, movimentos: [{ data: '2026-08-01', codigo: 3, categoria: 'nomeNovo', tipo: 'receita', valor: 9 }], movimentosCompletos: true },
    }))
    expect(dados.contas).toMatchObject({ totais: null, movimentos: [{ categoria: null, valor: 9 }] })
  })

  test('são guardados na importação; ausente continua ausente, nulo continua nulo e o que saiu do contrato é ignorado', async () => {
    const arquivo = await salvarNaData('2026-08-17', juntos(extras, (r) => Object.assign(r, { condicaoFisica: [{ id: 1, condicao: 3 }] })))
    expect(arquivo.dados).toMatchObject({ proximosJogos: [JOGO], contas: CONTAS })
    expect(arquivo.dados).not.toHaveProperty('condicaoFisica')
    expect((await salvarNaData('2026-08-17')).dados.lesoes).toBeUndefined()
    expect((await salvarNaData('2026-08-17', (r) => Object.assign(r, { lesoes: null }))).dados.lesoes).toBeNull()

    await aceitar(await prepararPrevia(arquivo))
    const [importacao] = await repos.importacoes.listar()
    expect(importacao).toMatchObject({ proximosJogos: [JOGO], negocios: [], contas: CONTAS })
    expect(importacao!.propostas![0]).toMatchObject({ valor: 80_000, estado: null })
    expect(await registrosComProblema()).toEqual([])
    await restaurar(await exportar())
    expect(await repos.importacoes.listar()).toEqual([importacao])
  })

  test('reimportar o mesmo save acrescenta só o que faltava, sem duplicar, e a prévia diz o quê', async () => {
    const semNome: Ajuste = (r) => r.partidas.forEach((p) => { if (p.tipo === 'amistoso') p.competicaoNome = null })
    await importar('2026-08-17', semNome)
    const [antes] = await repos.importacoes.listar()
    // O leitor novo também passou a dizer o nome do torneio: continua sendo o mesmo save.
    const previa = await importar('2026-08-17', extras)
    expect(previa).toMatchObject({ repetida: true, acrescenta: ['proximosJogos', 'lesoes', 'propostas', 'negocios', 'contas'] })
    const importacoes = await repos.importacoes.listar()
    expect(importacoes).toHaveLength(1)
    expect(importacoes[0]).toMatchObject({ id: antes!.id, criadoEm: antes!.criadoEm, proximosJogos: [JOGO] })

    expect((await importar('2026-08-17', extras)).acrescenta).toEqual([])
    // O arquivo antigo, importado por engano depois, não tira nada.
    await importar('2026-08-17', semNome)
    expect(await repos.importacoes.listar()).toMatchObject([{ proximosJogos: [JOGO], contas: CONTAS }])
  })

  test('o save mais antigo, reimportado só para o histórico, também recebe o que faltava', async () => {
    await importar('2026-07-01')
    await importar('2026-08-17')
    expect((await importar('2026-07-01', extras)).acrescenta).toContain('contas')
    const importacoes = await repos.importacoes.listar()
    expect(importacoes).toHaveLength(2)
    expect(importacoes.find((i) => i.dataCarreira === '2026-07-01')).toMatchObject({ contas: CONTAS })
    expect(importacoes.find((i) => i.dataCarreira === '2026-08-17')).not.toHaveProperty('contas')
  })

  test('backup de versão publicada, sem os campos, abre e recebe o que falta', async () => {
    await restaurar(new Blob([arquivoV1]))
    expect(await registrosComProblema()).toEqual([])
  })
})

describe('negócios', () => {
  const vendido: Ajuste = (r) => tirar(r, doElenco(r, 5), {})
  const comNegocio = (mudanca: object = {}): Ajuste => (r) => {
    const id = 900006
    vendido(r)
    Object.assign(r, { negocios: [{ id, tipo: 'venda', clubeId: 700200, clube: 'Cumbre CF', valor: 80_000, data: '2026-07-12', salarioNovo: 3000, ...mudanca }] })
  }
  const saida = async () => (await repos.transferencias.listar())[0]!

  test('a venda sem valor é completada na reimportação, com o dinheiro e a data, e a verba não muda', async () => {
    await importar('2026-07-01')
    await importar('2026-08-17', vendido)
    expect(await saida()).toMatchObject({ valor: null, data: '2026-08-17' })
    const previa = await importar('2026-08-17', comNegocio())
    expect(previa.propostas).toEqual([])
    expect(previa.negociosCompletos).toMatchObject([{ antes: { valor: null }, depois: { valor: 80_000, data: '2026-07-12' } }])
    const t = await saida()
    expect(t).toMatchObject({ entrada: 'importada', valor: 80_000, data: '2026-07-12', clube: 'Cumbre CF', janela: 'verao' })
    expect(await repos.lancamentos.listar()).toMatchObject([{ transferenciaId: t.id, tipo: 'venda', valor: 80_000, data: '2026-07-12', entrada: 'importada' }])
    expect(await repos.acontecimentos.obter(`transferencia:${t.id}`)).toMatchObject({ data: '2026-07-12', dados: { valor: 80_000 } })
    expect((await repos.temporadas.listar())[0]!.verbaTransferencias).toBe(2_350_000)
    expect(await registrosComProblema()).toEqual([])

    expect((await importar('2026-08-17', comNegocio())).negociosCompletos).toEqual([])
    expect(await repos.transferencias.listar()).toHaveLength(1)
    expect(await repos.lancamentos.listar()).toHaveLength(1)
  })

  test('valor e data corrigidos à mão vencem', async () => {
    await importar('2026-07-01')
    await importar('2026-08-17', vendido)
    await mudarTransferencia({ ...(await saida()), valor: 95_000, data: '2026-07-20' })
    expect((await importar('2026-08-17', comNegocio())).negociosCompletos).toEqual([])
    expect(await saida()).toMatchObject({ valor: 95_000, data: '2026-07-20' })
  })

  test('sem valor nem data no save, nada é inventado', async () => {
    await importar('2026-07-01')
    await importar('2026-08-17', vendido)
    const previa = await importar('2026-08-17', comNegocio({ valor: null, data: null }))
    expect(previa).toMatchObject({ negociosCompletos: [], propostas: [] })
    expect(await saida()).toMatchObject({ valor: null, data: '2026-08-17' })
  })

  test('valor já guardado não é apagado por um save posterior sem ele, nem por um que perdeu a proposta', async () => {
    await importar('2026-07-01')
    await importar('2026-08-17', comNegocio())
    const antes = await saida()
    expect(antes).toMatchObject({ valor: 80_000 })
    await importar('2026-08-25', comNegocio({ valor: null, data: null, salarioNovo: null, clube: null }))
    expect(await saida()).toEqual(antes)
    await importar('2026-09-25', juntos(vendido, (r) => Object.assign(r, { negocios: [] })))
    expect(await repos.transferencias.listar()).toEqual([antes])
    expect(await repos.lancamentos.listar()).toMatchObject([{ valor: 80_000 }])
  })

  test('vendido, recomprado e vendido de novo: cada venda recebe o valor dela', async () => {
    await importar('2026-07-01')
    await importar('2026-08-05', vendido)
    const primeira = await saida()
    await importar('2026-08-17', vendido)
    await repos.transferencias.salvar({ ...primeira, id: 'segunda', data: '2026-08-17', criadoEm: '2999-01-01T00:00:00.000Z' })
    await importar('2026-08-17', juntos(comNegocio(), (r) => {
      const [n] = r.negocios!
      r.negocios!.push({ ...n!, valor: 99_000, data: '2026-08-10' })
    }))
    const valores = new Map((await repos.transferencias.listar()).map((t) => [t.id, [t.valor, t.data]]))
    expect(valores.get(primeira.id)).toEqual([80_000, '2026-07-12'])
    expect(valores.get('segunda')).toEqual([99_000, '2026-08-10'])
  })

  test('a proposta nova já vem com valor, data e salário', async () => {
    await importar('2026-07-01')
    await importar('2026-08-17', juntos(comNegocio(), (r) => {
      trazer(r, 910002, { salario: 700 })
      r.negocios!.push({ id: 910002, tipo: 'compra', clubeId: 700201, clube: 'Deportivo Faro Alto', valor: null, data: '2026-08-02', salarioNovo: 700 })
    }))
    const registros = await repos.transferencias.listar()
    expect(registros.find((t) => t.sentido === 'saida')).toMatchObject({ valor: 80_000, data: '2026-07-12' })
    expect(registros.find((t) => t.sentido === 'entrada')).toMatchObject({ tipo: 'compra', valor: null, data: '2026-08-02', salario: 700 })
  })

  test('negócio de antes da primeira importação é proposto uma vez; recusado, não volta', async () => {
    const arquivo = await salvarNaData('2026-08-17', comNegocio())
    const previa = await prepararPrevia(arquivo)
    expect(previa).toMatchObject({ primeira: true, propostas: [{ sentido: 'saida', tipo: 'venda', valor: 80_000, data: '2026-07-12' }] })
    await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })
    expect((await prepararPrevia(arquivo)).propostas).toEqual([])
    expect((await prepararPrevia(await salvarNaData('2026-08-25', comNegocio()))).propostas).toEqual([])
  })

  test('o digitado sem valor recebe o do save e passa a contar como já na verba', async () => {
    await importar('2026-07-01')
    const [temporada] = await repos.temporadas.listar()
    const j = (await repos.jogadores.listar()).find((x) => x.jogadorId === 900006)!
    const digitada: Transferencia = {
      ...novoRegistro('jogo', 'manual'), jogadorId: 900006, jogadorChave: j.id, nome: 'Digitado', sentido: 'saida', tipo: 'venda',
      valor: null, salario: null, clube: null, data: '2026-07-15', temporadaId: temporada!.id, janela: 'verao', justificativa: 'motivo',
    }
    await registrarTransferencia(digitada)
    await importar('2026-08-17', comNegocio())
    expect(await repos.transferencias.listar()).toMatchObject([
      { id: digitada.id, valor: 80_000, data: '2026-07-15', clube: 'Cumbre CF', justificativa: 'motivo', naVerbaDoSave: true },
    ])
  })
})

test('jogo marcado à mão que o save traz jogado em outra data vira o resultado, sem duplicar', async () => {
  await importar('2026-07-01')
  const [temporada] = await repos.temporadas.listar()
  const marcado = {
    ...novoRegistro('jogo', 'manual'), chaveSave: null, atuacoes: [], atuacoesCompletas: false, temporadaId: temporada!.id,
    adversario: 'UD Ventisca', mando: 'casa' as const, competicao: 'Liga', tipo: 'liga' as const, data: '2026-08-05', rodada: null,
    golsPro: null, golsContra: null, escalacao: null, gols: [], lesoes: [], cartoes: [], sliderVersaoId: null, observacao: 'nota', rascunho: true,
  }
  await repos.partidas.salvar(marcado)
  await importar('2026-08-17', (r) => {
    r.partidas = r.partidas.slice(0, 1).map((p) => ({ ...p, tipo: 'liga', mando: 'casa', adversario: 'UD Ventisca', data: '2026-08-09', chave: 'x' }))
  })
  expect(await repos.partidas.listar()).toMatchObject([{ id: marcado.id, data: '2026-08-09', rascunho: false, observacao: 'nota' }])
})

test('I4: a primeira tática guarda o titular lesionado, que volta ao time quando se recupera', async () => {
  await importar('2026-08-17')
  const melhor = Object.values((await repos.taticas.listar())[0]!.titulares)
  await db.delete()
  await db.open()
  const lesionado = melhor[2]!
  await importar('2026-08-17', (r) => Object.assign(r, { lesoes: [{ id: lesionado, inicio: null, retorno: '2026-08-30' }] }))
  expect(Object.values((await repos.taticas.listar())[0]!.titulares)).toEqual(melhor)
})

describe('I3: voltar a carreira', () => {
  const comVenda: Ajuste = (r) => {
    tirar(r, doElenco(r, 5), {})
    Object.assign(r, { negocios: [{ id: 900006, tipo: 'venda', clubeId: 700200, clube: 'Cumbre CF', valor: 80_000, data: '2026-07-12', salarioNovo: null }] })
  }
  test('a venda já concluída num save anterior ao primeiro importado é proposta na volta', async () => {
    await importar('2026-08-17', (r) => tirar(r, doElenco(r, 5), {}))
    const previa = await prepararPrevia(await salvarNaData('2026-08-10', comVenda))
    expect(previa.propostas).toEqual([])
    expect(previa.propostasDaVolta).toMatchObject([{ jogadorId: 900006, valor: 80_000, data: '2026-07-12' }])
    await aplicar(previa, { transferenciasAceitas: previa.propostasDaVolta.map((p) => p.id), arquivarPosteriores: true })
    expect(await repos.transferencias.listar()).toMatchObject([{ jogadorId: 900006, valor: 80_000, data: '2026-07-12' }])
    await importar('2026-08-17', comVenda)
    expect(await repos.transferencias.listar()).toHaveLength(1)
    expect(await registrosComProblema()).toEqual([])
  })

  test('com um save mais antigo que sobrevive, a venda não é proposta duas vezes', async () => {
    await importar('2026-07-01')
    await importar('2026-08-17', comVenda)
    await repos.transferencias.salvar({ ...(await repos.transferencias.listar())[0]!, data: '2026-08-17' })
    const previa = await prepararPrevia(await salvarNaData('2026-08-10', comVenda))
    expect(previa.propostasDaVolta).toHaveLength(1)
  })
})

describe('I2: negócio digitado só pelo nome', () => {
  const NOME = 'Nilo Portobrás'
  const semEle: Ajuste = (r) => {
    const j = r.jogadores.find((x) => x.id === 900006)!
    j.nome = NOME
    tirar(r, j, {})
  }
  const comVenda: Ajuste = (r) => {
    semEle(r)
    Object.assign(r, { negocios: [{ id: 900006, tipo: 'venda', clubeId: 700200, clube: 'Cumbre CF', valor: 80_000, data: '2026-07-12', salarioNovo: null }] })
  }
  const comNome: Ajuste = (r) => void (r.jogadores.find((x) => x.id === 900006)!.nome = NOME)
  async function digitar(mudanca: Partial<Transferencia> = {}) {
    const [temporada] = await repos.temporadas.listar()
    const t: Transferencia = {
      ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: NOME, sentido: 'saida', tipo: 'venda', valor: null, salario: null, clube: null,
      data: '2026-07-15', temporadaId: temporada!.id, janela: 'verao', justificativa: 'motivo', ...mudanca,
    }
    await registrarTransferencia(t)
    return t
  }
  const restante = async () => verbaDaTemporada((await repos.temporadas.listar())[0]!, await lerFontesDaVerba()).restante

  test('sem valor, recebe valor, clube e jogador, com aviso na prévia', async () => {
    await importar('2026-07-01', comNome)
    const t = await digitar()
    const previa = await importar('2026-08-17', comVenda)
    expect(previa.propostas).toEqual([])
    expect(previa.negociosCompletos).toMatchObject([{ antes: { id: t.id, valor: null }, depois: { jogadorId: 900006, valor: 80_000, clube: 'Cumbre CF' } }])
    expect(await repos.transferencias.listar()).toMatchObject([
      { id: t.id, jogadorId: 900006, nome: NOME, valor: 80_000, clube: 'Cumbre CF', data: '2026-07-15', justificativa: 'motivo' },
    ])
    expect(await repos.lancamentos.listar()).toHaveLength(1)
    expect((await importar('2026-08-17', comVenda)).negociosCompletos).toEqual([])
    expect(await registrosComProblema()).toEqual([])
  })

  test('digitado depois do save como fora da verba: o negócio provado vence, e a venda não soma outra vez', async () => {
    await importar('2026-07-01', comNome)
    await importar('2026-08-17', comVenda)
    // Só o digitado existe: a proposta foi apagada pelo usuário.
    await repos.transferencias.remover((await repos.transferencias.listar()).map((t) => t.id))
    await repos.lancamentos.remover((await repos.lancamentos.listar()).map((l) => l.id))
    await new Promise((pronto) => setTimeout(pronto, 5))
    await digitar({ valor: 85_000, naVerbaDoSave: false })
    expect(await restante()).toBe(2_435_000)
    const previa = await importar('2026-08-17', comVenda)
    expect(previa.negociosCompletos).toHaveLength(1)
    expect(await repos.transferencias.listar()).toMatchObject([{ valor: 85_000, naVerbaDoSave: true }])
    expect(await restante()).toBe(2_350_000)
  })

  test('identificado e com valor, marcado como fora da verba: o negócio provado também vence', async () => {
    await importar('2026-07-01', comNome)
    const chave = (await repos.jogadores.listar()).find((j) => j.jogadorId === 900006)!.id
    await importar('2026-08-17', semEle)
    await repos.transferencias.remover((await repos.transferencias.listar()).map((t) => t.id))
    await new Promise((pronto) => setTimeout(pronto, 5))
    await digitar({ jogadorId: 900006, jogadorChave: chave, valor: 80_000, naVerbaDoSave: false })
    await importar('2026-08-17', comVenda)
    expect(await restante()).toBe(2_350_000)
  })

  test.each([
    ['só o sobrenome coincide', [{ nome: 'Tito Portobrás' }]],
    ['dois registros servem', [{}, { data: '2026-07-20' }]],
  ])('na dúvida (%s), a prévia pergunta e só completa se o usuário marcar', async (_, registros) => {
    await importar('2026-07-01', comNome)
    await importar('2026-08-17', comVenda)
    await repos.transferencias.remover((await repos.transferencias.listar()).map((t) => t.id))
    await repos.lancamentos.remover((await repos.lancamentos.listar()).map((l) => l.id))
    await new Promise((pronto) => setTimeout(pronto, 5))
    for (const r of registros) await digitar({ valor: 80_000, naVerbaDoSave: false, ...r })
    const previa = await prepararPrevia(await salvarNaData('2026-08-17', comVenda))
    expect(previa.negociosCompletos).toEqual([])
    expect(previa.propostas).toHaveLength(1)
    const [p] = previa.propostas
    expect(previa.ligacoes[p!.id]).toMatchObject({ certa: false })
    const antes = await repos.transferencias.listar()
    await aplicar(previa, { transferenciasAceitas: [], arquivarPosteriores: false })
    expect(await repos.transferencias.listar()).toEqual(antes)
    const outra = await prepararPrevia(await salvarNaData('2026-08-17', comVenda))
    await aceitar(outra)
    const depois = await repos.transferencias.listar()
    expect(depois).toHaveLength(registros.length)
    expect(depois.filter((t) => t.naVerbaDoSave)).toMatchObject([{ jogadorId: 900006 }])
  })
})

describe('I1: jogos remarcados do mesmo adversário', () => {
  const copa = { tipo: 'copa' as const, mando: 'casa' as const, adversario: 'UD Ventisca' }
  async function marcar(datas: string[]) {
    await importar('2026-07-01')
    const [temporada] = await repos.temporadas.listar()
    await repos.partidas.salvar(datas.map((data) => ({
      ...novoRegistro('jogo', 'manual'), chaveSave: null, atuacoes: [], atuacoesCompletas: false, temporadaId: temporada!.id, ...copa,
      competicao: 'Copa', data, rodada: null, golsPro: null, golsContra: null, escalacao: null, gols: [], lesoes: [], cartoes: [],
      sliderVersaoId: null, observacao: `nota de ${data}`, rascunho: true,
    })))
  }
  const jogados = (...datas: string[]): Ajuste => (r) => {
    const [modelo] = r.partidas
    r.partidas = datas.map((data) => ({ ...modelo!, ...copa, competicao: 'C44', data, chave: `${data}:C44:${modelo!.adversarioId}` }))
  }
  const notas = async () => Object.fromEntries((await repos.partidas.listar()).map((p) => [p.data, p.observacao ?? null]))

  test('o de data exata fica com o seu jogo, mesmo que outro venha antes', async () => {
    await marcar(['2026-08-12'])
    await importar('2026-08-17', jogados('2026-08-05', '2026-08-12'))
    expect(await notas()).toEqual({ '2026-08-05': null, '2026-08-12': 'nota de 2026-08-12' })
  })

  test('entre os remarcados, cada jogo fica com o mais próximo', async () => {
    await marcar(['2026-08-12', '2026-08-05'])
    await importar('2026-08-17', jogados('2026-08-06', '2026-08-13'))
    expect(await notas()).toEqual({ '2026-08-06': 'nota de 2026-08-05', '2026-08-13': 'nota de 2026-08-12' })
  })

  test('o que o calendário do save ainda marca para aquele dia não é gasto por outro jogo', async () => {
    await marcar(['2026-08-20'])
    await importar('2026-08-17', (r) => {
      jogados('2026-08-10')(r)
      Object.assign(r, { proximosJogos: [{ ...JOGO, ...copa, competicao: 'C44', data: '2026-08-20' }] })
    })
    expect(await notas()).toEqual({ '2026-08-10': null, '2026-08-20': 'nota de 2026-08-20' })
  })
})
