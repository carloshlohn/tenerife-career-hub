import { beforeEach, expect, test } from 'vitest'
import { registrosComProblema } from '../dados/backup'
import { db } from '../dados/banco'
import { novoRegistro, type Transferencia } from '../dados/modelos'
import { repos } from '../dados/repositorios'
import { registrarTransferencia } from '../dados/transferencias'
import { aplicar, prepararPrevia } from './aplicar'
import { salvarNaData, trazer } from './carreira.test-util'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

async function importar(arquivo: Awaited<ReturnType<typeof salvarNaData>>) {
  const previa = await prepararPrevia(arquivo)
  return aplicar(previa, { transferenciasAceitas: previa.propostas.map((p) => p.id), arquivarPosteriores: false })
}

test('as propostas aceitas passam pelos alertas, cada uma sem contar as que vêm depois', async () => {
  await importar(await salvarNaData('2026-07-01'))
  const resultado = await importar(
    await salvarNaData('2026-08-01', (r) => {
      const [a, b] = r.jogadores.filter((j) => j.clubeId !== 260 && j.genero === 'M' && !j.aposentado)
      trazer(r, a!.id, { salario: 900_000 })
      trazer(r, b!.id, { salario: 800_000 })
    }),
  )
  // Os dois ganham mais que o elenco de antes, mas o segundo não passa o primeiro.
  const salario = (await repos.alertas.listar()).filter((a) => a.regra === 'salario')
  expect(salario.map((a) => a.dados.salario)).toEqual([900_000])
  expect(resultado.alertas).toBe((await repos.alertas.listar()).length)
  expect(await repos.transferencias.listar()).toHaveLength(2)
  expect(await registrosComProblema()).toEqual([])
})

const digitado = (nome: string, dados: Partial<Transferencia> = {}): Transferencia => ({
  ...novoRegistro('jogo', 'manual'), jogadorId: 0, nome, sentido: 'entrada', tipo: 'compra', valor: 400, salario: null,
  clube: null, data: '2026-07-15', temporadaId: '', janela: 'verao', justificativa: null, arquivado: false, ...dados,
})

async function chegando(nome: string) {
  return salvarNaData('2026-08-01', (r) => {
    const fora = r.jogadores.find((j) => j.clubeId !== 260 && j.genero === 'M' && !j.aposentado)!
    trazer(r, fora.id, { nome })
  })
}

test('a proposta que parece um negócio digitado vem ligada a ele, e aceitar completa o registro', async () => {
  await importar(await salvarNaData('2026-07-01'))
  const temporadaId = (await repos.temporadas.listar())[0]!.id
  const meu = digitado('Dino', { temporadaId })
  await registrarTransferencia(meu)

  const previa = await prepararPrevia(await chegando('Dino Reforço'))
  const [proposta] = previa.propostas
  expect(previa.ligacoes[proposta!.id]).toEqual({ id: meu.id, nome: 'Dino', certa: true })

  await aplicar(previa, { transferenciasAceitas: [proposta!.id], arquivarPosteriores: false })
  expect(await repos.transferencias.listar()).toMatchObject([
    { id: meu.id, nome: 'Dino Reforço', jogadorId: proposta!.jogadorId, valor: 400, entrada: 'manual' },
  ])
  expect(await repos.lancamentos.listar()).toMatchObject([{ descricao: 'Dino Reforço', valor: 400 }])
  expect(await registrosComProblema()).toEqual([])
})

test('só o sobrenome, ou dois registros possíveis, deixa a ligação em dúvida', async () => {
  await importar(await salvarNaData('2026-07-01'))
  const temporadaId = (await repos.temporadas.listar())[0]!.id
  await registrarTransferencia(digitado('Pedro Reforço', { temporadaId }))
  const previa = await prepararPrevia(await chegando('Dino Reforço'))
  expect(previa.ligacoes[previa.propostas[0]!.id]).toMatchObject({ nome: 'Pedro Reforço', certa: false })
})

test('o nome que bate não vira dúvida por outro registro que só divide o sobrenome', async () => {
  await importar(await salvarNaData('2026-07-01'))
  const temporadaId = (await repos.temporadas.listar())[0]!.id
  const meu = digitado('Dino', { temporadaId })
  await registrarTransferencia(meu)
  await registrarTransferencia(digitado('Pedro Reforço', { temporadaId }))

  const previa = await prepararPrevia(await chegando('Dino Reforço'))
  expect(previa.ligacoes[previa.propostas[0]!.id]).toEqual({ id: meu.id, nome: 'Dino', certa: true })
})
