import { describe, expect, test } from 'vitest'
import type { DadosJogador } from '../dados/modelos'
import { podePedirEmprestado } from './emprestimo'
import { jogador } from './fabrica.test-util'
import { cabeNaVerba, custoNoPrimeiroAno, precoEstimado } from './preco'

const HOJE = '2026-07-01'
const fora = (dados: Partial<DadosJogador> = {}, id = 2) =>
  jogador(id, {
    clubeId: 9, clube: 'Clube Inventado', posicoes: ['GK'], overall: 68, potencial: 72, nascimento: '1998-01-01',
    contratoAte: 2028, ...dados,
  })

describe('preço', () => {
  test('goleiro de conferência: exp(13,0609), com a faixa de 0,66 a 1,59', () => {
    const p = precoEstimado(fora(), HOJE)!
    expect(p.valor).toBeCloseTo(Math.exp(13.0609), 4)
    expect(p.minimo).toBeCloseTo(p.valor * 0.66, 4)
    expect(p.maximo).toBeCloseTo(p.valor * 1.59, 4)
  })

  test.each([
    // Jovem com margem, de zagueiro, com o contrato acabando.
    [{ posicoes: ['CB' as const], overall: 60, potencial: 75, nascimento: '2006-12-31', contratoAte: 2027 },
      13.276 + 0.2327 * -8 - 0.0115 * 6.4 + 0.0557 * 15 - 0.0828 * 15 * 0.4 + 0.2445 * 3 - 0.0017 + 0.0474 - 0.1237],
    // Veterano de 33 anos, com contrato longo: o desconto da idade e o teto de quatro anos.
    [{ posicoes: ['ST' as const], overall: 72, potencial: 70, nascimento: '1993-05-05', contratoAte: 2033 },
      13.276 + 0.2327 * 4 - 0.0115 * 1.6 - 0.2204 * 6 + 0.0464 * 2 + 0.0474 * 4],
  ])('cada parcela da conta: %o', (dados, soma) => {
    expect(precoEstimado(fora(dados), HOJE)!.valor).toBeCloseTo(Math.exp(soma), 4)
  })

  test('a cláusula vale quando fica abaixo do máximo; livre não custa', () => {
    expect(precoEstimado(fora({ clausula: 500_000 }), HOJE)).toEqual({ valor: 500_000, minimo: 500_000, maximo: 500_000 })
    expect(precoEstimado(fora({ clausula: 5_000_000 }), HOJE)).toEqual(precoEstimado(fora(), HOJE))
    const livre = { clube: null, clubeId: null, contratoAte: null, nascimento: null }
    expect(precoEstimado(fora(livre), HOJE)).toEqual({ valor: 0, minimo: 0, maximo: 0 })
  })

  test('sem preço para emprestado, aposentado, feminino ou com dado que falta', () => {
    for (const dados of [
      { donoId: 12 }, { nascimento: null }, { potencial: null }, { contratoAte: null }, { posicoes: [] },
      { clube: null, clubeId: null, aposentado: true }, { clube: null, clubeId: null, genero: 'F' as const },
    ]) expect([dados, precoEstimado(fora(dados), HOJE)]).toEqual([dados, null])
  })

  test('cabe pelo máximo, só pelo valor central ou não cabe, com 52 semanas de salário', () => {
    const p = { valor: 100, minimo: 66, maximo: 159 }
    const livre = { valor: 0, minimo: 0, maximo: 0 }
    expect([159, 158, 100, 99].map((verba) => cabeNaVerba(p, 0, verba))).toEqual(['maximo', 'central', 'central', null])
    // Dez por semana são 520 no ano, da mesma verba.
    expect([679, 678, 620, 619].map((verba) => cabeNaVerba(p, 10, verba))).toEqual(['maximo', 'central', 'central', null])
    expect([520, 519].map((verba) => cabeNaVerba(livre, 10, verba))).toEqual(['maximo', null])
    expect(cabeNaVerba(p, null, 159)).toBe('maximo')
    expect(cabeNaVerba(null, 0, 1e9)).toBeNull()
    expect(custoNoPrimeiroAno(p, 10)).toEqual({ valor: 620, minimo: 586, maximo: 679 })
    expect([custoNoPrimeiroAno(p, null), custoNoPrimeiroAno(null, 10)]).toEqual([null, null])
  })
})

describe('empréstimo', () => {
  // Dezoito com overall de 70 a 87, no mesmo clube.
  const titulares = Array.from({ length: 18 }, (_, i) => fora({ overall: 70 + i }, 100 + i))
  const jovem = (dados: Partial<DadosJogador> = {}) => fora({ overall: 66, nascimento: '2004-01-01', contratoAte: 2028, ...dados }, 1)
  const pode = (j: DadosJogador, outros = titulares) => podePedirEmprestado(j, [...outros, j], HOJE)

  test('até 23 anos, com contrato além do próximo ano e fora dos 18 melhores do clube', () => {
    expect(pode(jovem())).toBe(true)
    expect(pode(jovem({ nascimento: '2002-07-02' }))).toBe(true)
    expect(pode(jovem({ nascimento: '2002-07-01' }))).toBe(false)
    expect(pode(jovem({ contratoAte: 2027 }))).toBe(false)
    expect(pode(jovem({ overall: 71 }))).toBe(false)
    // Empatado com o 18º, na dúvida fica.
    expect(pode(jovem({ overall: 70 }))).toBe(false)
    expect(pode(jovem(), titulares.slice(1))).toBe(false)
  })

  test('não vale para livre, já emprestado ou do próprio Tenerife', () => {
    expect(pode(jovem({ clube: null, clubeId: null }))).toBe(false)
    expect(pode(jovem({ donoId: 12 }))).toBe(false)
    const nossos = titulares.map((j) => ({ ...j, clubeId: 260 }))
    expect(pode(jovem({ clubeId: 260 }), nossos)).toBe(false)
  })
})
