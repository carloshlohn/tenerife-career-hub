// @vitest-environment node
import { describe, expect, test } from 'vitest'
import { gerarCarreiraFicticia } from '../../scripts/gerar-ficticio.mjs'

const dados = gerarCarreiraFicticia()
const jogadores = dados.linhas.map(
  (linha) => Object.fromEntries(dados.colunas.map((coluna, i) => [coluna, linha[i]])) as any,
)
const elenco = jogadores.filter((j) => dados.elencoIds.includes(j.id))
const mercado = jogadores.filter((j) => !dados.elencoIds.includes(j.id))

describe('carreira fictícia', () => {
  test('é sempre igual para as mesmas opções', () => {
    expect(gerarCarreiraFicticia()).toEqual(dados)
  })

  test('tem 28 no elenco, cobrindo as 12 posições que aparecem no save', () => {
    expect(elenco).toHaveLength(28)
    expect(new Set(elenco.map((j) => j.posicoes[0]))).toEqual(
      new Set(['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'CAM', 'RM', 'LM', 'RW', 'LW', 'ST']),
    )
    expect(elenco.every((j) => j.clubeId === 260)).toBe(true)
  })

  test('tem um mercado com os casos especiais', () => {
    expect(mercado.length).toBeGreaterThanOrEqual(400)
    expect(new Set(jogadores.map((j) => j.id)).size).toBe(jogadores.length)
    expect(new Set(mercado.map((j) => j.genero))).toEqual(new Set(['M', 'F']))
    expect(new Set(mercado.map((j) => j.liga)).size).toBeGreaterThan(4)
    expect(mercado.some((j) => j.nome === null)).toBe(true)
    expect(mercado.some((j) => j.clube === null && j.clubeId === null && j.liga === null)).toBe(true)
    expect(mercado.some((j) => j.clube === 'Academia' && j.clubeId === null)).toBe(true)
    expect(mercado.some((j) => j.aposentado)).toBe(true)
    expect(mercado.some((j) => j.pe === null)).toBe(true)
  })

  test('tem temporada com liga, copa, amistoso e mais de dez partidas', () => {
    expect(dados.partidas.length).toBeGreaterThan(10)
    expect(new Set(dados.partidas.map((p) => p.tipo))).toEqual(new Set(['liga', 'copa', 'amistoso']))
    expect(new Set(dados.partidas.map((p) => p.chave)).size).toBe(dados.partidas.length)
    for (const p of dados.partidas) {
      expect(p.chave).toBe(`${p.data}:${p.competicao}:${p.adversarioId}`)
      expect(p.data >= '2026-07-01' && p.data <= dados.dataCarreira).toBe(true)
      expect(p.atuacoes.reduce((soma, a) => soma + a.gols, 0)).toBeLessThanOrEqual(p.golsPro)
      expect(p.atuacoes.reduce((soma, a) => soma + a.assistencias, 0)).toBeLessThanOrEqual(p.golsPro)
      expect(p.atuacoes.every((a) => dados.elencoIds.includes(a.id))).toBe(true)
      expect(p.atuacoes.every((a) => a.semSofrerGol === (p.golsContra === 0))).toBe(true)
      expect(new Set(p.atuacoes.map((a) => a.id)).size).toBe(p.atuacoes.length)
    }
  })

  test('só as dez últimas notas de cada jogador são exatas', () => {
    let antigas = 0
    for (const id of dados.elencoIds) {
      const atuacoes = dados.partidas.flatMap((p) => p.atuacoes.filter((a) => a.id === id))
      for (const [i, a] of atuacoes.entries()) {
        const recente = i >= atuacoes.length - 10
        if (a.nota !== null) expect(a.notaExata).toBe(recente)
        if (!recente) antigas++
      }
    }
    expect(antigas).toBeGreaterThan(0)
  })

  test('a tabela de 22 clubes fecha e bate com os jogos da liga', () => {
    const tabela = dados.classificacao
    expect(tabela.map((l) => l.posicao)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1))
    for (const l of tabela) {
      expect(l.vitorias + l.empates + l.derrotas).toBe(l.jogos)
      expect(l.pontos).toBe(l.vitorias * 3 + l.empates)
    }
    // Ordem: pontos, saldo de gols e gols pró.
    const emOrdem = [...tabela].sort(
      (a, b) => b.pontos - a.pontos || b.golsPro - b.golsContra - (a.golsPro - a.golsContra) || b.golsPro - a.golsPro,
    )
    expect(tabela).toEqual(emOrdem)

    const soma = (campo: 'vitorias' | 'derrotas' | 'golsPro' | 'golsContra') => tabela.reduce((t, l) => t + l[campo], 0)
    expect(soma('vitorias')).toBe(soma('derrotas'))
    expect(soma('golsPro')).toBe(soma('golsContra'))

    const liga = dados.partidas.filter((p) => p.tipo === 'liga')
    expect(tabela.find((l) => l.clubeId === 260)).toMatchObject({
      jogos: liga.length,
      vitorias: liga.filter((p) => p.golsPro > p.golsContra).length,
      derrotas: liga.filter((p) => p.golsPro < p.golsContra).length,
      golsPro: liga.reduce((t, p) => t + p.golsPro, 0),
      golsContra: liga.reduce((t, p) => t + p.golsContra, 0),
    })
  })

  test('tem o começo de temporada do elenco e as três verbas', () => {
    expect(dados.inicioTemporada).toHaveLength(28)
    expect(dados.verba).toBeGreaterThan(0)
    expect(dados.verbaInicial).toBeGreaterThanOrEqual(dados.verba!)
    expect(dados.verbaSalarial).toBeGreaterThan(0)
  })

  test.each([0, 1, 30, 100])('gera %d partidas quando pedido', (partidas) => {
    expect(gerarCarreiraFicticia({ partidas }).partidas).toHaveLength(partidas)
  })

  test('no primeiro dia não há partidas e a tabela está zerada', () => {
    const inicio = gerarCarreiraFicticia({ dataCarreira: '2026-07-01' })
    expect(inicio.partidas).toEqual([])
    expect(inicio.classificacao.every((l) => l.jogos === 0 && l.pontos === 0)).toBe(true)
  })

  test('marca como incompleta a partida em que os gols não fecham', () => {
    expect(dados.incompletos).toEqual([])
    expect(dados.avisos).toEqual([])
    for (const p of dados.partidas) {
      expect(p.atuacoesCompletas).toBe(p.atuacoes.reduce((soma, a) => soma + a.gols, 0) === p.golsPro)
    }
  })

  test('gera, quando pedido, um jogador incompleto e um aviso', () => {
    const parcial = gerarCarreiraFicticia({ incompleta: true })
    expect(parcial.incompletos).toHaveLength(1)
    expect(parcial.avisos).toHaveLength(1)
    expect(parcial.jogosNaoLidos).toHaveLength(1)
    expect(dados.jogosNaoLidos).toEqual([])
    const ultima = parcial.partidas.at(-1)!
    expect(ultima.atuacoesCompletas).toBe(false)
    expect(parcial.elencoIds).toContain(parcial.incompletos[0])
    expect(ultima.atuacoes.map((a) => a.id)).not.toContain(parcial.incompletos[0])
  })

  test('cada um do elenco tem um número de camisa só seu', () => {
    expect(dados.numeros.map((n) => n.id)).toEqual(dados.elencoIds)
    expect(new Set(dados.numeros.map((n) => n.numero)).size).toBe(dados.numeros.length)
    expect(dados.numeros.every((n) => n.numero >= 1 && n.numero <= 99)).toBe(true)
  })

  test('permite variar a data e os valores', () => {
    const depois = gerarCarreiraFicticia({
      dataCarreira: '2027-01-15',
      ajustar: (rascunho) => {
        rascunho.jogadores[0]!.overall = 90
      },
    })
    expect(depois.dataCarreira).toBe('2027-01-15')
    expect(depois.linhas[0]![depois.colunas.indexOf('overall')]).toBe(90)
    expect(depois.partidas.every((p) => p.data <= '2027-01-15')).toBe(true)
  })
})
