import { beforeEach, expect, test, vi } from 'vitest'
import { atributos, jogador } from '../dominio/fabrica.test-util'
import { exportar, registrosComProblema, restaurar } from './backup'
import publicado from './backup-v1.json?raw'
import { db } from './banco'
import { chaveJogador, LIMITES_PADRAO, novoRegistro, type DadosJogador, type Importacao, type Transferencia } from './modelos'
import { salvarFilosofia } from './preferencias'
import { repos } from './repositorios'
import {
  alertasDaTransferencia, apagarTransferencia, mudarTransferencia, registrarTransferencia,
} from './transferencias'

const T = 'temporada:2026-07-01'
const chave = (j: DadosJogador) => chaveJogador(j.id, j.nascimento)

beforeEach(async () => {
  await db.delete()
  await db.open()
})

const guardar = (j: DadosJogador, noElenco = true) =>
  repos.jogadores.salvar({
    ...novoRegistro('jogo', 'importada'), id: chave(j), jogadorId: j.id, jogador: j, noElenco, numero: null, nomeCorrigido: null,
  })

const negocio = (j: DadosJogador, dados: Partial<Transferencia> = {}): Transferencia => ({
  ...novoRegistro('jogo', 'manual'), jogadorId: j.id, jogadorChave: chave(j), nome: j.nome, sentido: 'entrada',
  tipo: 'compra', valor: null, salario: null, clube: null, data: '2026-07-10', temporadaId: T, janela: 'verao',
  justificativa: null, arquivado: false, ...dados,
})

const regrasDe = async () => (await repos.alertas.listar()).map((a) => a.regra).sort()

test('a compra grava o negócio, o dinheiro, o alerta e os acontecimentos, e o backup aceita', async () => {
  const novo = jogador(10, { salario: 9000, clubeId: 9 })
  await guardar(jogador(1, { salario: 5000 }))

  const t = negocio(novo, { valor: 100, salario: 9000, justificativa: 'Vale o risco' })
  expect((await alertasDaTransferencia(t, { jogador: novo })).map((a) => a.regra).sort()).toEqual(['salario', 'saldo'])
  expect(await repos.transferencias.listar()).toEqual([])

  await registrarTransferencia(t, { jogador: novo })

  expect(await regrasDe()).toEqual(['salario', 'saldo'])
  expect(await repos.lancamentos.listar()).toMatchObject([{ tipo: 'compra', valor: 100, transferenciaId: t.id }])
  expect((await repos.acontecimentos.listar()).map((a) => a.tipo).sort()).toEqual(['alerta', 'alerta', 'transferencia'])
  expect(await repos.acontecimentos.obter(`alerta:${t.id}:saldo`)).toMatchObject({
    refId: `${t.id}:saldo`, dados: { regra: 'saldo', justificativa: 'Vale o risco' },
  })
  expect((await repos.temporadas.listar()).map((x) => x.id)).toEqual([T])
  expect(await repos.jogadores.obter(chave(novo))).toMatchObject({ noElenco: false })
  expect(await registrosComProblema()).toEqual([])
})

test('falha no alerta não deixa a transferência pela metade', async () => {
  const gravar = vi.spyOn(repos.alertas, 'salvar').mockRejectedValue(new Error('sem espaço'))
  await expect(registrarTransferencia(negocio(jogador(10), { valor: 100 }))).rejects.toThrow('sem espaço')
  gravar.mockRestore()
  expect(await repos.transferencias.listar()).toEqual([])
  expect(await repos.acontecimentos.listar()).toEqual([])
  expect(await repos.lancamentos.listar()).toEqual([])
})

test('temporada encerrada recusa o que é digitado', async () => {
  await repos.temporadas.salvar({
    ...novoRegistro('jogo', 'manual'), id: T, inicio: '2026-07-01', fim: null, encerrada: true, resumo: null,
    posicaoDigitada: null, verbaTransferencias: null,
  })
  await expect(registrarTransferencia(negocio(jogador(10)))).rejects.toThrow('encerrada')
  expect(await repos.transferencias.listar()).toEqual([])
})

test('o quarto emprestado conta os do save e os registrados depois dele', async () => {
  for (const id of [1, 2]) await guardar(jogador(id, { donoId: 9 }))
  const [terceiro, quarto] = [jogador(3, { clubeId: 9 }), jogador(4, { clubeId: 9 })]
  await registrarTransferencia(negocio(terceiro, { tipo: 'emprestimo' }), { jogador: terceiro })
  expect(await regrasDe()).toEqual([])
  await registrarTransferencia(negocio(quarto, { tipo: 'emprestimo' }), { jogador: quarto })
  expect(await regrasDe()).toEqual(['emprestados'])
})

test('o terceiro veterano da temporada avisa; o encaixe compara com o titular', async () => {
  const titular = jogador(1, { posicoes: ['CM'], atributos: atributos(70) })
  await guardar(titular)
  const veterano = (id: number) => jogador(id, { nascimento: '1996-07-10', posicoes: ['CM'], atributos: atributos(80), clubeId: 9 })
  for (const id of [2, 3]) await registrarTransferencia(negocio(veterano(id)), { jogador: veterano(id) })
  expect(await regrasDe()).toEqual([])
  const fraco = jogador(4, { nascimento: '1996-07-10', posicoes: ['CM'], atributos: atributos(40), clubeId: 9 })
  const alertas = await registrarTransferencia(negocio(fraco), { jogador: fraco })
  expect(alertas.map((a) => a.regra)).toEqual(['veteranos', 'encaixe'])
})

test('os limites do usuário valem', async () => {
  await salvarFilosofia({ ...LIMITES_PADRAO, maximoEmprestados: 0 })
  expect((await alertasDaTransferencia(negocio(jogador(3), { tipo: 'emprestimo' }))).map((a) => a.regra)).toEqual(['emprestados'])
})

test('completar o valor refaz o dinheiro e o alerta de saldo, sem tocar no resto', async () => {
  await guardar(jogador(1, { salario: 5000 }))
  const t = negocio(jogador(10, { clubeId: 9 }), { salario: 6000 })
  await registrarTransferencia(t)
  expect(await regrasDe()).toEqual(['salario'])

  // O elenco mudou depois: o alerta de salário do dia do registro continua.
  await guardar(jogador(2, { salario: 90_000 }))
  await mudarTransferencia({ ...t, valor: 200, justificativa: 'Fechado' })
  expect(await regrasDe()).toEqual(['salario', 'saldo'])
  expect(await repos.lancamentos.listar()).toMatchObject([{ valor: 200 }])
  expect(await repos.acontecimentos.obter(`transferencia:${t.id}`)).toMatchObject({ dados: { valor: 200 } })
  expect((await repos.alertas.listar()).map((a) => a.justificativa)).toEqual(['Fechado', 'Fechado'])

  await mudarTransferencia({ ...t, valor: null })
  expect(await regrasDe()).toEqual(['salario'])
  expect(await repos.lancamentos.listar()).toEqual([])
  expect(await repos.acontecimentos.obter(`alerta:${t.id}:saldo`)).toBeUndefined()
  expect(await registrosComProblema()).toEqual([])
})

test('apagar leva junto o dinheiro, os alertas e os acontecimentos', async () => {
  const t = negocio(jogador(10), { valor: 100 })
  await registrarTransferencia(t)
  await apagarTransferencia(t.id)
  for (const repo of [repos.transferencias, repos.lancamentos, repos.alertas, repos.acontecimentos]) {
    expect(await repo.listar({ arquivados: true })).toEqual([])
  }
})

test('o backup da versão publicada restaura, aceita um negócio novo e volta a restaurar', async () => {
  // O arquivo é o do formato publicado: sem as verbas na importação.
  const antigo = JSON.parse(publicado).dados.importacoes[0] as Importacao
  expect(Object.keys(antigo)).not.toEqual(expect.arrayContaining(['verba', 'verbaSalarial']))
  await restaurar(new Blob([publicado]))
  expect(await repos.importacoes.obter(antigo.id)).toEqual(antigo)

  await registrarTransferencia(negocio(jogador(10), { valor: 100, data: '2026-08-21' }))
  expect(await registrosComProblema()).toEqual([])
  const copia = await exportar()
  await restaurar(copia)
  expect(await repos.transferencias.listar()).toHaveLength(2)
})

const encerrar = async () => {
  const [t] = await repos.temporadas.listar()
  await repos.temporadas.salvar({ ...t!, encerrada: true })
}

test('temporada encerrada não deixa mudar nem apagar o que há nela', async () => {
  const t = negocio(jogador(10), { valor: 100 })
  await registrarTransferencia(t)
  await encerrar()
  await expect(mudarTransferencia({ ...t, valor: 900 })).rejects.toThrow('encerrada')
  await expect(apagarTransferencia(t.id)).rejects.toThrow('encerrada')
  expect(await repos.transferencias.listar()).toMatchObject([{ valor: 100 }])
  expect(await repos.lancamentos.listar()).toHaveLength(1)
})

test('apagar o registro feito com o ano errado leva a temporada que só existia por ele', async () => {
  await registrarTransferencia(negocio(jogador(1)))
  const errado = negocio(jogador(10), { data: '2036-07-10', temporadaId: 'temporada:2036-07-01' })
  await registrarTransferencia(errado)
  await apagarTransferencia(errado.id)
  expect((await repos.temporadas.listar()).map((x) => x.id)).toEqual([T])
})

test('completar um negócio antigo não põe na conta dele o que foi registrado depois', async () => {
  const dia = (n: number) => `2026-12-0${n}T10:00:00.000Z`
  const venda = negocio(jogador(1), { sentido: 'saida', tipo: 'venda', valor: 500, criadoEm: dia(1) })
  const compra = negocio(jogador(10), { criadoEm: dia(2) })
  const depois = negocio(jogador(11), { valor: 450, criadoEm: dia(3) })
  for (const t of [venda, compra, depois]) await registrarTransferencia(t)
  await mudarTransferencia({ ...compra, valor: 100 })
  expect((await repos.alertas.listar()).filter((a) => a.transferenciaId === compra.id)).toEqual([])
})

test('o emprestado do save digitado pelo nome não conta duas vezes', async () => {
  for (const id of [1, 2]) await guardar(jogador(id, { donoId: 9 }))
  await registrarTransferencia({ ...negocio(jogador(1), { tipo: 'emprestimo' }), jogadorId: 0, jogadorChave: undefined })
  const novo = jogador(3, { clubeId: 9 })
  expect(await alertasDaTransferencia(negocio(novo, { tipo: 'emprestimo' }), { jogador: novo })).toEqual([])
})
