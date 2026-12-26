// Um arquivo do mesmo save, ou de outro mais novo, com os nomes que o leitor não trazia antes.
import { beforeEach, expect, test } from 'vitest'
import { registrosComProblema } from '../dados/backup'
import { db } from '../dados/banco'
import { novoRegistro, type Transferencia } from '../dados/modelos'
import { repos } from '../dados/repositorios'
import { lerBaseDaVerba, registrarTransferencia } from '../dados/transferencias'
import { deduzirNaVerba } from '../dominio/negocios'
import { carregarHistoria, escreverCronica } from '../funcionalidades/historia/dadosHistoria'
import { aplicar, prepararPrevia } from './aplicar'
import { doElenco, salvarNaData, tirar, trazer, type Ajuste } from './carreira.test-util'
import { chaveDe } from './comparar'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

/** `geradoEm`: quando o leitor fez o arquivo. */
async function importar(data: string, ajustar?: Ajuste, geradoEm?: string) {
  const arquivo = await salvarNaData(data, ajustar)
  if (geradoEm) arquivo.cabecalho.geradoEm = geradoEm
  const previa = await prepararPrevia(arquivo)
  const aceitas = previa.propostas.filter((p) => previa.ligacoes[p.id]?.certa !== false).map((p) => p.id)
  await aplicar(previa, { transferenciasAceitas: aceitas, arquivarPosteriores: false })
  return previa
}

/** Como o leitor antigo: ninguém do elenco tem nome, e quem é de fora vem com o nome comprido. */
const nomesVelhos: Ajuste = (r) => {
  for (const j of r.jogadores) j.nome = r.elencoIds.includes(j.id) || j.nome === null ? null : `${j.nome} Comprido`
}
const semMais = { mudancas: [], chegadas: [], saidas: [], propostas: [], partidas: { novas: [], unidas: [], completadas: [], refeitas: [] } }

const negocio = (dados: Partial<Transferencia>): Transferencia => ({
  ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome: null, sentido: 'saida', tipo: 'venda', valor: 100, salario: null,
  clube: 'Cumbre CF', data: '2026-10-15', temporadaId: '', janela: 'verao', justificativa: null, ...dados,
})

test('o mesmo save com nomes novos troca os nomes em tudo, sem repetir importação, jogo nem negócio', async () => {
  const primeira = await importar('2026-10-15', nomesVelhos)
  const [corrigido, vendido] = primeira.arquivo.dados.elencoIds.map((id) => primeira.arquivo.jogadores.find((j) => j.id === id)!)
  await repos.jogadores.salvar({ ...(await repos.jogadores.obter(chaveDe(corrigido!)))!, nomeCorrigido: 'Nome do Usuário' })
  const temporadaId = (await repos.temporadas.listar())[0]!.id
  const quem = (j: typeof corrigido) => ({ jogadorId: j!.id, jogadorChave: chaveDe(j!), nome: `Jogador ${j!.id}`, temporadaId })
  await registrarTransferencia(negocio({ ...quem(vendido), id: 'venda' }))
  await registrarTransferencia(negocio({ ...quem(corrigido), id: 'outra' }))
  await escreverCronica()
  expect((await repos.textos.listar()).some((t) => t.texto.includes(`Jogador ${vendido!.id}`))).toBe(true)
  const [importacao] = await repos.importacoes.listar()
  const partidas = await repos.partidas.listar()

  const segunda = await prepararPrevia(await salvarNaData('2026-10-15'))
  expect(segunda).toMatchObject({ repetida: true, ...semMais })
  const comNome = segunda.arquivo.jogadores.filter((j) => j.nome !== null)
  expect(segunda.nomes).toEqual({ total: comNome.length - 1, elenco: 27 })
  await aplicar(segunda, { transferenciasAceitas: [], arquivarPosteriores: false })

  // O registro é o mesmo: o que foi digitado depois dele continua depois.
  const { sha256, geradoEm } = segunda.arquivo.cabecalho
  expect(await repos.importacoes.listar()).toEqual([{ ...importacao, sha256, geradoEm }])
  expect(await repos.partidas.listar()).toEqual(partidas)
  expect((await repos.base.obter('base'))!.jogadores).toEqual(segunda.arquivo.jogadores)
  const novo = segunda.arquivo.jogadores.find((j) => j.id === vendido!.id)!.nome!
  expect((await repos.jogadores.obter(chaveDe(vendido!)))!.jogador.nome).toBe(novo)
  expect(await repos.transferencias.listar()).toHaveLength(2)
  expect((await repos.transferencias.obter('venda'))!.nome).toBe(novo)
  expect((await repos.transferencias.obter('outra'))!.nome).toBe('Nome do Usuário')
  expect((await repos.lancamentos.obter('lancamento:venda'))!.descricao).toBe(novo)

  const { cronica, faltaEscrever } = await carregarHistoria()
  expect(faltaEscrever).toBe(false)
  expect(cronica.filter((e) => e.desatualizado)).toEqual([])
  expect(cronica.filter((e) => /Jogador \d/.test(e.texto.texto))).toEqual([])
  expect(cronica.find((e) => e.acontecimento.refId === 'venda')).toMatchObject({
    acontecimento: { dados: { nome: novo } }, texto: { texto: expect.stringContaining(novo) },
  })
  // Os autores dos gols, que não tinham nome, entram no texto do jogo.
  const comGols = partidas.find((p) => p.atuacoes.some((a) => a.gols > 0))!
  const autor = comGols.atuacoes.find((a) => a.gols > 0)!
  const nomeDoAutor = autor.jogadorId === corrigido!.id ? 'Nome do Usuário' : segunda.arquivo.jogadores.find((j) => j.id === autor.jogadorId)!.nome!
  expect(cronica.find((e) => e.acontecimento.tipo === 'resultado' && e.acontecimento.refId === comGols.id)!.texto.texto).toContain(nomeDoAutor)
  expect(await registrosComProblema()).toEqual([])

  expect(await prepararPrevia(await salvarNaData('2026-10-15'))).toMatchObject({ repetida: true, nomes: { total: 0, elenco: 0 }, ...semMais })
}, 20_000)

test('um save mais novo troca os nomes sem propor trocas de quem só mudou de nome', async () => {
  await importar('2026-10-15', nomesVelhos)
  const segunda = await importar('2026-11-15')
  expect(segunda).toMatchObject({ repetida: false, chegadas: [], saidas: [], propostas: [], mudancas: [], nomes: { elenco: 28 } })
  expect((await repos.jogadores.listar()).filter((j) => j.noElenco && j.jogador.nome === null)).toEqual([])
  expect(await repos.importacoes.listar()).toHaveLength(2)
})

test('a mesma data com outra verba ou outro elenco é outro save', async () => {
  await importar('2026-10-15', nomesVelhos)
  const comVerba = await prepararPrevia(await salvarNaData('2026-10-15', (r) => void (r.verba = 77)))
  expect(comVerba.repetida).toBe(false)
  const semUm = await prepararPrevia(await salvarNaData('2026-10-15', (r) => tirar(r, doElenco(r, 4), {})))
  expect(semUm).toMatchObject({ repetida: false, propostas: [{ sentido: 'saida' }] })
})

test('o negócio digitado com o nome antigo ainda é reconhecido quando o save traz o novo', async () => {
  const vendido = 6
  await importar('2026-10-15', (r) => void (doElenco(r, vendido).nome = 'Teodoro Antigo'))
  await registrarTransferencia(negocio({ nome: 'Teodoro', id: 'digitada', temporadaId: (await repos.temporadas.listar())[0]!.id }))
  const previa = await prepararPrevia(await salvarNaData('2026-11-15', (r) => {
    const j = doElenco(r, vendido)
    j.nome = 'Téo'
    tirar(r, j, {})
  }))
  expect(previa.propostas.map((p) => previa.ligacoes[p.id])).toEqual([{ id: 'digitada', nome: 'Teodoro', certa: true }])
})

test('o alerta e o texto editado: o nome do titular troca, e o que o usuário escreveu fica', async () => {
  await importar('2026-10-15', nomesVelhos)
  const [t] = await repos.jogadores.listar()
  const temporadaId = (await repos.temporadas.listar())[0]!.id
  const antigo = `Jogador ${t!.jogadorId}`
  await repos.alertas.salvar({
    ...novoRegistro('jogo', 'manual'), id: 'a', regra: 'encaixe', transferenciaId: null, temporadaId, data: '2026-10-15',
    mensagem: `Aos 30 anos, o encaixe de 60,0 é menor que o de ${antigo}, 70,0.`, dados: { titular: antigo }, justificativa: null,
  })
  await repos.alertas.salvar({
    ...novoRegistro('jogo', 'manual'), id: 'b', regra: 'vendaProtegida', transferenciaId: null, temporadaId, data: '2026-10-15',
    mensagem: `${antigo} está entre os que o clube quer segurar na primeira temporada.`, dados: {}, justificativa: null,
  })
  const texto = {
    ...novoRegistro('ficcao', 'manual'), acontecimentoId: 'x', modeloId: 'marco:0', texto: `Eu escrevi ${antigo}.`, desatualizado: false,
  }
  await repos.textos.salvar([{ ...texto, id: 'meu' }, { ...texto, id: 'gerado', entrada: 'gerada', desatualizado: true }])
  await importar('2026-10-15')
  const novo = (await repos.jogadores.obter(t!.id))!.jogador.nome!
  expect(await repos.alertas.obter('a')).toMatchObject({
    mensagem: `Aos 30 anos, o encaixe de 60,0 é menor que o de ${novo}, 70,0.`, dados: { titular: novo },
  })
  expect((await repos.alertas.obter('b'))!.mensagem).toBe(`${novo} está entre os que o clube quer segurar na primeira temporada.`)
  expect((await repos.textos.obter('meu'))!.texto).toBe(`Eu escrevi ${antigo}.`)
  expect((await repos.textos.obter('gerado'))!.texto).toBe(`Eu escrevi ${novo}.`)
})

test('o negócio digitado pelo sobrenome antigo ainda é reconhecido depois da troca, com aviso', async () => {
  const nomear = (nome: string): Ajuste => (r) => void (doElenco(r, 6).nome = nome)
  await importar('2026-10-15', nomear('Teodoro Antigo'))
  await importar('2026-10-15', nomear('Téo'))
  await registrarTransferencia(negocio({ nome: 'Antigo', id: 'digitada', temporadaId: (await repos.temporadas.listar())[0]!.id }))
  // A venda digitada é dele, que ainda está no elenco: a verba do save não a conta.
  expect((await repos.transferencias.obter('digitada'))!.naVerbaDoSave).toBe(false)
  const previa = await prepararPrevia(await salvarNaData('2026-11-15', (r) => {
    const j = doElenco(r, 6)
    j.nome = 'Téo'
    tirar(r, j, {})
  }))
  expect(previa.propostas.map((p) => previa.ligacoes[p.id])).toEqual([{ id: 'digitada', nome: 'Antigo', certa: false }])
  expect(await registrosComProblema()).toEqual([])
})

test('o nome antigo de quem era de fora também fica guardado, mesmo depois de outro save', async () => {
  const alvo = (await salvarNaData('2026-10-15')).jogadores.find((j) => j.clube === 'Cumbre CF')!
  const nomear = (nome: string): Ajuste => (r) => void (r.jogadores.find((j) => j.id === alvo.id)!.nome = nome)
  await importar('2026-10-15', nomear('Teodoro Antigo'))
  await importar('2026-10-15', nomear('Téo'))
  await importar('2026-11-15', nomear('Téo'))
  await importar('2026-12-15', (r) => {
    nomear('Téo')(r)
    trazer(r, alvo.id)
  })
  const chegada = { id: '', jogadorId: 0, nome: 'Teodoro Antigo', sentido: 'entrada', tipo: 'compra' } as const
  await repos.transferencias.remover((await repos.transferencias.listar()).map((t) => t.id))
  expect(deduzirNaVerba(chegada, await lerBaseDaVerba())).toMatchObject({ sim: true })
  expect(await registrosComProblema()).toEqual([])
})

test('um arquivo feito antes, pelo leitor antigo, não traz de volta os nomes velhos', async () => {
  const velho = '2026-12-01T00:00:00Z'
  const comprido: Ajuste = (r) => { for (const j of r.jogadores) j.nome = `${j.nome ?? 'Alguém'} Comprido` }
  await importar('2026-10-15', comprido, velho)
  await importar('2026-11-15')
  const arquivo = await salvarNaData('2026-10-15', comprido)
  arquivo.cabecalho.geradoEm = velho
  await aplicar(await prepararPrevia(arquivo), { transferenciasAceitas: [], arquivarPosteriores: true })
  const comNome = (await salvarNaData('2026-10-15')).jogadores.filter((j) => j.nome !== null)
  const naBase = new Map((await repos.base.obter('base'))!.jogadores.map((j) => [j.id, j.nome]))
  expect(comNome.filter((j) => naBase.get(j.id) !== j.nome)).toEqual([])
  expect((await repos.jogadores.listar()).filter((j) => j.jogador.nome!.endsWith('Comprido'))).toEqual([])
})

test('a justificativa escrita pelo usuário não muda dentro do texto gerado', async () => {
  await importar('2026-10-15', nomesVelhos)
  const antigo = `Jogador ${(await repos.jogadores.listar())[0]!.jogadorId}`
  await repos.textos.salvar({
    ...novoRegistro('ficcao', 'gerada'), id: 't', acontecimentoId: 'x', modeloId: 'alerta:0', desatualizado: true,
    texto: `Sobre ${antigo}. Justificativa registrada: "${antigo} pediu".`,
  })
  await importar('2026-10-15')
  expect((await repos.textos.obter('t'))!.texto).toMatch(new RegExp(`^Sobre (?!Jogador).*Justificativa registrada: "${antigo} pediu"\\.$`))
})
