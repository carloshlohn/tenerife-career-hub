import { describe, expect, it } from 'vitest'
import { novoRegistro, type Acontecimento, type Texto, type TipoAcontecimento } from '../dados/modelos'
import { escreverPendentes, estaDesatualizado, gerarTexto } from './narrativa'
import { MODELOS } from './modelosTexto'

let n = 0
function ac(tipo: TipoAcontecimento, dados: Record<string, unknown>, extra: Partial<Acontecimento> = {}): Acontecimento {
  n++
  return {
    ...novoRegistro('jogo', 'manual'), id: `a${n}`, tipo, data: `2026-09-${String((n % 28) + 1).padStart(2, '0')}`,
    temporadaId: 't1', refId: `r${n}`, dados, ...extra,
  }
}
const jogo = (golsPro: unknown, golsContra: unknown, extra: Record<string, unknown> = {}) =>
  ac('resultado', { adversario: 'Eibar', mando: 'casa', competicao: 'Liga', tipo: 'liga', golsPro, golsContra, ...extra })
const limpo = (t: string) => {
  expect(t).not.toMatch(/[{}]|undefined|null|NaN| {2}| [.,:]|,\./)
  expect(t.charAt(0)).toBe(t.charAt(0).toUpperCase())
  expect(t.split(/(?<=[.!?])\s/).length).toBeLessThanOrEqual(/temporada/i.test(t) ? 4 : 2)
}

describe('gerarTexto', () => {
  it('sem acontecimento, ou sem o essencial, não há texto', () => {
    expect(gerarTexto(undefined, [])).toBeNull()
    expect(gerarTexto(jogo(null, 1), [])).toBeNull()
    expect(gerarTexto(jogo(1, 1, { adversario: '' }), [])).toBeNull()
    expect(gerarTexto({ ...jogo(1, 0), arquivado: true }, [])).toBeNull()
    expect(gerarTexto(ac('marco', {}), [])).toBeNull()
    expect(gerarTexto(ac('sequencia', { resultado: 'V' }), [])).toBeNull()
  })

  it.each([[2, 1], [0, 3], [1, 1], [0, 0], [10, 2]])('o placar do texto é o do registro (%i x %i), em todos os modelos', (pro, contra) => {
    const esperado = pro < contra ? `${contra} a ${pro}` : `${pro} a ${contra}`
    const usados: string[] = []
    for (let i = 0; i < 6; i++) {
      const t = gerarTexto(jogo(pro, contra), usados.slice(-5))!
      // Exclui os cinco anteriores para passar pelas seis variações.
      usados.push(t.modeloId)
      expect(t.texto.match(/\d+ a \d+/g)).toEqual([esperado])
      limpo(t.texto)
    }
  })

  it('nome que termina em ponto não dobra o ponto da frase', () => {
    for (let i = 0; i < 6; i++) {
      expect(gerarTexto(ac('transferencia', { sentido: 'entrada', nome: 'Brumal M.', tipo: 'livre' }), [])!.texto).not.toContain('..')
    }
    const autores = [{ nome: 'Prado', gols: 1 }, { nome: 'Brumal M.', gols: 1 }]
    expect(gerarTexto(jogo(2, 0), [], { autores })!.texto).toMatch(/Gols de Prado e Brumal M\.$/)
  })

  it('omite a frase do campo ausente', () => {
    for (let i = 0; i < 12; i++) {
      const t = gerarTexto(jogo(2, 0, { mando: undefined }), [])!
      expect(t.texto).not.toMatch(/em casa|fora|Gol/)
      limpo(t.texto)
    }
  })

  it('cita só os autores conhecidos e marca amistoso, copa e clássico', () => {
    const autores = [{ nome: 'Prado', gols: 2 }, { nome: 'Brumal', gols: 1 }]
    const t = gerarTexto(jogo(3, 0), [], { autores })!
    expect(t.texto).toContain('Prado (2)')
    expect(t.texto).toContain('Brumal')
    limpo(t.texto)
    expect(gerarTexto(jogo(1, 0), [], {})!.texto).not.toContain('Gol')
    expect(gerarTexto(jogo(1, 0, { tipo: 'amistoso' }), [], { autores: [{ nome: 'Prado', gols: 1 }] })!.texto).toMatch(/^Em amistoso, /)
    expect(gerarTexto(jogo(1, 0, { tipo: 'copa', competicao: 'Copa del Rey' }), [])!.texto).toMatch(/^Pela Copa del Rey, /)
    expect(gerarTexto(jogo(1, 0, { adversario: 'UD Las Palmas' }), [])!.texto).toMatch(/^No clássico, /)
  })

  it('chama o clube sem a sigla e com o artigo certo', () => {
    for (let i = 0; i < 6; i++) {
      expect(gerarTexto(jogo(1, 0, { adversario: 'SD Eibar' }), [])!.texto).not.toContain('SD')
      expect(gerarTexto(jogo(0, 1, { adversario: 'SD Ponferradina' }), [])!.texto).toMatch(/\b([Aa]|da|na) Ponferradina/)
    }
  })

  it('não repete os três últimos modelos e é puro', () => {
    const a = jogo(2, 1)
    expect(gerarTexto(a, [])).toEqual(gerarTexto(a, []))
    const usados: string[] = []
    for (let i = 0; i < 40; i++) {
      const id = gerarTexto(jogo(2, 1), usados)!.modeloId
      expect(usados.slice(-3)).not.toContain(id)
      usados.push(id)
    }
    // Com só duas variações, alterna.
    const marcos: string[] = []
    for (let i = 0; i < 4; i++) marcos.push(gerarTexto(ac('marco', { descricao: '100 gols' }), marcos)!.modeloId)
    expect(marcos[0]).not.toBe(marcos[1])
    expect(marcos[2]).toBe(marcos[0])
  })

  it('escreve os outros acontecimentos', () => {
    const casos: Acontecimento[] = [
      ac('sequencia', { resultado: 'V', jogos: 3 }),
      ac('sequencia', { resultado: 'D', jogos: 4 }),
      ac('transferencia', { nome: 'Prado', sentido: 'entrada', tipo: 'compra', clube: 'Eibar', valor: 1500000 }),
      ac('transferencia', { nome: null, sentido: 'saida', tipo: 'livre', clube: null, valor: null }),
      ac('alerta', { regra: 'salario', justificativa: 'vale o esforço' }),
      ac('alerta', {}),
      ac('meta', { descricao: 'Chegar aos playoffs', situacao: 'cumprida' }),
      ac('meta', { descricao: 'Subir', situacao: 'naoCumprida' }),
      ac('marco', { descricao: 'primeira vitória' }),
      ac('fimDeTemporada', { temporada: '2026/27', jogos: 42, vitorias: 1, empates: 20, derrotas: 21, golsPro: 50, golsContra: 1, posicao: 9 }),
      ac('fimDeTemporada', {}, { data: '2027-06-30' }),
    ]
    for (const a of casos) {
      const usados: string[] = []
      for (let i = 0; i < 6; i++) {
        const t = gerarTexto(a, usados.slice(-3))!
        usados.push(t.modeloId)
        limpo(t.texto)
        expect(t).toMatchObject({ acontecimentoId: a.id, natureza: 'ficcao', entrada: 'gerada', desatualizado: false })
      }
    }
  })

  it('tem seis variações nos eventos frequentes, duas nos raros, e não cita o Avaí', () => {
    for (const [familia, lista] of Object.entries(MODELOS)) {
      expect(lista.length, familia).toBe(/^(meta|marco|fimDeTemporada)/.test(familia) ? 2 : 6)
      expect(new Set(lista).size).toBe(lista.length)
    }
    expect(JSON.stringify(MODELOS)).not.toMatch(/ava[ií]/i)
  })
})

describe('redação', () => {
  const todos = (a: Acontecimento, contexto = {}) => {
    const usados: string[] = []
    return Array.from({ length: 6 }, () => {
      const t = gerarTexto(a, usados.slice(-5), contexto)!
      usados.push(t.modeloId)
      return t.texto
    })
  }

  it('fim de temporada separa a posição na liga dos totais', () => {
    const dados = { temporada: '2026/27', posicao: 7, jogos: 44, vitorias: 20, empates: 10, derrotas: 14, golsPro: 60, golsContra: 45 }
    expect(todos(ac('fimDeTemporada', dados))[0]).toContain(
      'O Tenerife terminou em 7º lugar na liga. Somando os jogos oficiais, foram 20 vitórias, 10 empates e 14 derrotas em 44 jogos.',
    )
  })

  it('concorda no singular', () => {
    const um = { jogos: 1, vitorias: 1, empates: 0, derrotas: 0, golsPro: 1, golsContra: 0 }
    expect(todos(ac('fimDeTemporada', um))[0]).toContain('Campanha: 1 vitória, 0 empates e 0 derrotas em 1 jogo.')
    expect(todos(ac('fimDeTemporada', { golsPro: 1, golsContra: 0 }))[0]).toContain('Saldo da campanha: 1 gol a favor e 0 contra.')
  })

  it('sem jogos, não fala em gols; parcial não diz que terminou', () => {
    for (const t of todos(ac('fimDeTemporada', { jogos: 0, golsPro: 0, golsContra: 0 }))) expect(t).not.toMatch(/gol|Campanha/)
    for (const t of todos(ac('fimDeTemporada', { posicao: 7 }), { parcial: true })) {
      expect(t).toContain('parciais')
      expect(t).not.toContain('terminou em')
    }
  })

  it('escreve por extenso até dez, menos no placar', () => {
    for (const t of todos(ac('sequencia', { resultado: 'V', jogos: 3 }))) expect(t).toMatch(/três/i)
    for (const t of todos(ac('sequencia', { resultado: 'D', jogos: 2 }))) {
      expect(t).not.toMatch(/\d|duas jogos|dois (vitórias|derrotas)/)
    }
    expect(todos(ac('sequencia', { resultado: 'V', jogos: 11 }))[0]).toContain('11')
    expect(gerarTexto(jogo(3, 0), [], { autores: [{ nome: 'Prado', gols: 3 }] })!.texto).toContain('três vezes')
  })

  it('empréstimo não tem despedida e usa o artigo certo', () => {
    const emprestimo = (sentido: string, clube: string, nome: string | null = 'Prado') =>
      ac('transferencia', { nome, sentido, tipo: 'emprestimo', clube, valor: null })
    for (const t of todos(emprestimo('saida', 'SD Eibar'))) {
      expect(t).not.toMatch(/adeus|despedi/i)
      expect(t).toContain('Foi emprestado ao Eibar.')
    }
    for (const t of todos(emprestimo('saida', 'SD Ponferradina', null))) expect(t).toContain('à Ponferradina')
    expect(todos(emprestimo('entrada', 'SD Ponferradina'))[0]).toContain('Chegou por empréstimo da Ponferradina.')
  })

  it('a justificativa mantém a pontuação do usuário', () => {
    for (const j of ['Vale. Muito!', 'Ele pede pouco...']) {
      expect(gerarTexto(ac('alerta', { regra: 'salario', justificativa: j }), [])!.texto).toContain(`"${j}"`)
    }
    expect(gerarTexto(ac('alerta', { justificativa: 'sem pressa' }), [])!.texto).toMatch(/"sem pressa"\.$/)
  })

  it('clássico é só contra a UD Las Palmas', () => {
    expect(gerarTexto(jogo(1, 0, { adversario: 'Las Palmas Atlético' }), [])!.texto).not.toContain('clássico')
    expect(gerarTexto(jogo(1, 0, { adversario: 'Las Palmas' }), [])!.texto).toMatch(/^No clássico/)
  })
})

describe('escreverPendentes', () => {
  it('escreve só o que falta, do mais antigo ao mais novo, sem repetir', () => {
    const eventos = Array.from({ length: 8 }, (_, i) => ac('resultado', jogo(1, 0).dados, { data: `2026-10-${10 + i}` }))
    const primeiros = escreverPendentes([...eventos].reverse(), [], () => ({}))
    expect(primeiros.map((t) => t.acontecimentoId)).toEqual(eventos.map((e) => e.id))
    primeiros.forEach((t, i) => expect(primeiros.slice(Math.max(0, i - 3), i).map((x) => x.modeloId)).not.toContain(t.modeloId))
    expect(escreverPendentes(eventos, primeiros, () => ({}))).toEqual([])
  })

  it('acusa texto marcado ou que já não bate com o registro', () => {
    const a = jogo(1, 0)
    const texto = gerarTexto(a, [])! as Texto
    expect(estaDesatualizado(texto, a, {})).toBe(false)
    expect(estaDesatualizado({ ...texto, desatualizado: true }, a, {})).toBe(true)
    expect(estaDesatualizado(texto, a, { autores: [{ nome: 'Prado', gols: 1 }] })).toBe(true)
    expect(estaDesatualizado(texto, { ...a, dados: { ...a.dados, golsPro: 2 } }, {})).toBe(true)
  })
})
