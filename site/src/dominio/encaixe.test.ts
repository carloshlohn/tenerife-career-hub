import { describe, expect, test } from 'vitest'
import { ATRIBUTOS, POSICOES } from '../contrato/arquivoSave'
import { encaixe, explicar, idade, rotuloPotencial } from './encaixe'
import { atributos, jogador } from './fabrica.test-util'
import { NOMES_ATRIBUTOS } from './nomesAtributos'
import { funcaoDe, PERFIS } from './perfis'

const HOJE = '2026-07-01'

describe('perfis', () => {
  test('são oito e cada um soma 100', () => {
    expect(Object.keys(PERFIS)).toHaveLength(8)
    for (const pesos of Object.values(PERFIS)) {
      expect(Object.values(pesos).reduce((soma, peso) => soma + peso, 0)).toBe(100)
    }
  })

  test('toda posição tem função; pontas são meia aberto e alas são lateral', () => {
    for (const posicao of POSICOES) expect(PERFIS[funcaoDe(posicao)]).toBeDefined()
    expect([funcaoDe('LW'), funcaoDe('RW'), funcaoDe('RM')]).toEqual(['meiaAberto', 'meiaAberto', 'meiaAberto'])
    expect([funcaoDe('LWB'), funcaoDe('RWB'), funcaoDe('LB')]).toEqual(['lateral', 'lateral', 'lateral'])
  })

  test('os 34 atributos têm nome em português', () => {
    expect(Object.keys(NOMES_ATRIBUTOS).sort()).toEqual([...ATRIBUTOS].sort())
  })
})

describe('encaixe', () => {
  test('tudo em 70 dá 70,0 com confiança 100 em toda função', () => {
    for (const funcao of Object.keys(PERFIS) as (keyof typeof PERFIS)[]) {
      expect(encaixe(jogador(1), funcao)).toEqual({ nota: 70, confianca: 100 })
    }
  })

  test('sem atributos não há nota, e o overall não a substitui', () => {
    expect(encaixe(jogador(1, { atributos: atributos(null), overall: 80 }), 'volante')).toEqual({
      nota: null,
      confianca: 0,
    })
  })

  test('faltando 25% do peso, a confiança é 75 e a média usa só o que existe', () => {
    // No volante: 13 + 12 = 25 do peso.
    const j = jogador(1, { atributos: atributos(60, { interceptions: null, defensive_awareness: null }) })
    expect(encaixe(j, 'volante')).toEqual({ nota: 60, confianca: 75 })
  })

  test('aceita pesos editados, mesmo que não somem 100', () => {
    const pesos = { ...PERFIS, volante: { vision: 3, stamina: 1 } }
    const j = jogador(1, { atributos: atributos(null, { vision: 80, stamina: 60 }) })
    expect(encaixe(j, 'volante', pesos)).toEqual({ nota: 75, confianca: 100 })
    expect(encaixe(j, 'volante', { ...PERFIS, volante: {} })).toEqual({ nota: null, confianca: 0 })
  })
})

describe('explicar', () => {
  const titular = jogador(1)

  test('ordena as vantagens por diferença vezes peso e mostra a maior perda', () => {
    // visão +20 x 4 = 80; interceptação +8 x 13 = 104; força +5 x 7 = 35.
    const alvo = jogador(2, {
      atributos: atributos(70, { vision: 90, interceptions: 78, strength: 75, long_passing: 60, sprint_speed: 68 }),
    })
    const { vantagens, perda, frase } = explicar(alvo, titular, 'volante')
    expect(vantagens.map((v) => [v.atributo, v.diferenca])).toEqual([
      ['interceptions', 8],
      ['vision', 20],
    ])
    expect(perda).toMatchObject({ atributo: 'long_passing', nome: 'passe longo', diferenca: -10 })
    expect(frase).toBe(
      'Ganha em interceptação (+8): corta mais passes. Ganha em visão de jogo (+20): enxerga mais passes. ' +
        'Perde em passe longo (−10): erra mais lançamentos.',
    )
  })

  test('empate segue a ordem alfabética do nome', () => {
    const alvo = jogador(2, { atributos: atributos(70, { short_passing: 80, long_passing: 80 }) })
    expect(explicar(alvo, titular, 'volante').vantagens.map((v) => v.nome)).toEqual(['passe curto', 'passe longo'])
  })

  test('não inventa vantagem nem perda', () => {
    const igual = explicar(jogador(2), titular, 'volante')
    expect(igual).toEqual({ vantagens: [], perda: null, frase: 'Sem diferença para o titular nesta função.' })
    const semDados = explicar(jogador(2, { atributos: atributos(null) }), titular, 'volante')
    expect(semDados.frase).toBe('Sem atributos para comparar com o titular.')
    // Atributo de fora do perfil não conta.
    const goleiro = jogador(3, { atributos: atributos(70, { gk_reflexes: 99 }) })
    expect(explicar(goleiro, titular, 'volante').vantagens).toEqual([])
  })
})

describe('idade e potencial', () => {
  test('a idade é a da data da carreira', () => {
    expect(idade(jogador(1, { nascimento: '2001-07-02' }), HOJE)).toBe(24)
    expect(idade(jogador(1, { nascimento: '2001-07-01' }), HOJE)).toBe(25)
    expect(idade(jogador(1, { nascimento: null, idadeInformada: 33 }), HOJE)).toBe(33)
    expect(idade(jogador(1, { nascimento: null }), HOJE)).toBeNull()
  })

  test('24 anos é margem e 25 é pico; sem potencial ou idade, nada', () => {
    expect(rotuloPotencial(jogador(1, { nascimento: '2001-07-02' }), HOJE)).toBe('margem')
    expect(rotuloPotencial(jogador(1, { nascimento: '2001-07-01' }), HOJE)).toBe('pico')
    expect(rotuloPotencial(jogador(1, { potencial: null }), HOJE)).toBeNull()
    expect(rotuloPotencial(jogador(1, { nascimento: null, idadeInformada: 24 }), HOJE)).toBe('margem')
    expect(rotuloPotencial(jogador(1, { nascimento: null, idadeInformada: 25 }), HOJE)).toBe('pico')
    expect(rotuloPotencial(jogador(1, { nascimento: null }), HOJE)).toBeNull()
  })
})
