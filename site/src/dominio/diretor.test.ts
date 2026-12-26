import { describe, expect, test } from 'vitest'
import type { Posicao } from '../contrato/arquivoSave'
import type { DadosJogador, Tatica } from '../dados/modelos'
import { observar, type Observacao, type Vaga } from './diretor'
import { atributos, jogador } from './fabrica.test-util'
import { PERFIS } from './perfis'

const HOJE = '2026-07-01'

function tatica(titulares: Record<string, number | null>): Tatica {
  return {
    id: 't', natureza: 'jogo', entrada: 'manual', fonte: null, criadoEm: '2026-07-01T00:00:00Z', arquivado: false,
    nome: 'Base', formacao: '4-4-2', titulares, ativa: true,
  }
}

const vagas = (...posicoes: Posicao[]): Vaga[] => posicoes.map((posicao) => ({ chave: posicao, posicao }))

const doTipo = <T extends Observacao['tipo']>(lista: Observacao[], tipo: T) =>
  lista.filter((o): o is Extract<Observacao, { tipo: T }> => o.tipo === tipo)

const nota = (valor: number, dados: Partial<DadosJogador> = {}, id = 2) =>
  jogador(id, { atributos: atributos(valor), ...dados })

describe('profundidade', () => {
  test('avisa com menos de dois que atuam na posição, contando a secundária', () => {
    const elenco = [jogador(1, { posicoes: ['CDM'] }), jogador(2, { posicoes: ['CB', 'CDM'] })]
    const obs = doTipo(observar(elenco, tatica({ CDM: 1, CB: 2 }), HOJE, vagas('CDM', 'CB', 'CB')), 'profundidade')
    // Dois zagueiros na formação geram uma observação só.
    expect(obs.map((o) => o.dados)).toEqual([{ posicao: 'zagueiro', quantidade: 1 }])
    expect(obs[0]!.jogadorIds).toEqual([2])
    expect(obs[0]!.mensagem).toBe('Só um jogador atua como zagueiro: Inventado 2.')
  })

  test('meia aberto tem lado, com o nome que aparece no campo', () => {
    const elenco = [jogador(1, { posicoes: ['LM'] }), jogador(2, { posicoes: ['LW'] })]
    const obs = doTipo(observar(elenco, tatica({}), HOJE, vagas('RM', 'LM')), 'profundidade')
    expect(obs.map((o) => o.mensagem)).toEqual(['Ninguém no elenco atua como meia direita.'])
    const ponta = doTipo(observar(elenco, tatica({}), HOJE, vagas('RW', 'LW')), 'profundidade')
    expect(ponta.map((o) => o.dados)).toEqual([{ posicao: 'ponta direita', quantidade: 0 }])
  })

  test('lateral e meia aberto têm lado', () => {
    const elenco = [jogador(1, { posicoes: ['LB'] }), jogador(2, { posicoes: ['LWB'] })]
    const obs = doTipo(observar(elenco, tatica({}), HOJE, vagas('RB', 'LB')), 'profundidade')
    expect(obs.map((o) => o.mensagem)).toEqual(['Ninguém no elenco atua como lateral direito.'])
  })
})

describe('sucessão', () => {
  const veterano = nota(70, { nascimento: '1995-07-01', nome: null }, 1)
  const rodar = (...reservas: DadosJogador[]) =>
    doTipo(observar([veterano, ...reservas], tatica({ CDM: 1 }), HOJE, vagas('CDM')), 'sucessao')

  test('reserva 6 pontos pior gera; 5 pontos pior não gera', () => {
    const [obs] = rodar(nota(64))
    expect(obs!.dados).toEqual({ posicao: 'volante', idade: 31, encaixe: 70, melhorReserva: { id: 2, encaixe: 64 } })
    expect(obs!.mensagem).toBe(
      'Jogador 1, titular como volante, tem 31 anos (encaixe 70,0). O melhor reserva, Inventado 2, tem encaixe 64,0.',
    )
    expect(rodar(nota(65))).toEqual([])
    expect(rodar(nota(64), nota(80, {}, 3))).toEqual([])
  })

  test('compara as notas como aparecem, com uma casa', () => {
    // Titular 70,04 e reserva 64,96 aparecem como 70,0 e 65,0.
    const pesos = { ...PERFIS, volante: { vision: 96, stamina: 4 } }
    const titular = jogador(1, { nascimento: '1990-01-01', atributos: atributos(70, { stamina: 71 }) })
    const reserva = jogador(2, { atributos: atributos(65, { stamina: 64 }) })
    const obs = observar([titular, reserva], tatica({ CDM: 1 }), HOJE, vagas('CDM'), pesos)
    expect(doTipo(obs, 'sucessao')).toEqual([])
  })

  test('confiança abaixo de 80 conta como nota desconhecida', () => {
    // Sem interceptação e noção defensiva, a confiança do volante é 75; sem interceptação e visão, 83.
    const com75 = { atributos: atributos(50, { interceptions: null, defensive_awareness: null }) }
    const com83 = { atributos: atributos(50, { interceptions: null, vision: null }) }
    expect(rodar(jogador(2, com75))).toEqual([])
    expect(rodar(jogador(2, com83))).toHaveLength(1)
    const titular = jogador(1, { ...com75, nascimento: '1990-01-01' })
    const obs = observar([titular], tatica({ CDM: 1 }), HOJE, vagas('CDM'))
    expect([...doTipo(obs, 'sucessao'), ...doTipo(obs, 'encaixe')]).toEqual([])
  })

  test('sem reserva gera; com 30 anos não', () => {
    expect(rodar()[0]!.dados).toMatchObject({ melhorReserva: null })
    const de30 = nota(70, { nascimento: '1995-07-02' }, 1)
    expect(doTipo(observar([de30], tatica({ CDM: 1 }), HOJE, vagas('CDM')), 'sucessao')).toEqual([])
  })

  test('sem atributos, a regra do encaixe fica em silêncio', () => {
    const semDados = { atributos: atributos(null) }
    expect(rodar(jogador(2, semDados))).toEqual([])
    const titular = jogador(1, { ...semDados, nascimento: '1990-01-01' })
    expect(doTipo(observar([titular], tatica({ CDM: 1 }), HOJE, vagas('CDM')), 'sucessao')).toEqual([])
  })

  test('aos 34, reserva veterano não basta: falta um de até 28 anos à altura', () => {
    const de34 = nota(70, { nascimento: '1992-07-01', nome: null }, 1)
    const com = (titular: DadosJogador, ...reservas: DadosJogador[]) =>
      doTipo(observar([titular, ...reservas], tatica({ CDM: 1 }), HOJE, vagas('CDM')), 'sucessao')
    const de29 = nota(68, { nascimento: '1997-07-01' })
    const [obs] = com(de34, de29)
    expect(obs!.dados).toEqual({ posicao: 'volante', idade: 34, encaixe: 70, melhorReserva: { id: 2, encaixe: 68 } })
    expect(obs!.mensagem).toBe(
      'Jogador 1, titular como volante, tem 34 anos (encaixe 70,0). ' +
      'O melhor reserva, Inventado 2, tem encaixe 68,0, mas nenhum de até 28 anos chega perto.',
    )
    const de28 = nota(65, { nascimento: '1997-07-02' }, 3)
    expect(com(de34, de29, de28)).toEqual([])
    expect(com(de34, de29, { ...de28, atributos: atributos(64) })).toHaveLength(1)
    // Aos 33 vale a regra de sempre; reserva de idade ou encaixe desconhecido deixa a regra em silêncio.
    expect(com({ ...de34, nascimento: '1992-07-02' }, de29)).toEqual([])
    expect(com(de34, nota(68, { nascimento: null }))).toEqual([])
    expect(com(de34, de29, nota(1, { atributos: atributos(null) }, 3))).toEqual([])
  })

  test('outro titular não vale como reserva', () => {
    const elenco = [veterano, nota(70)]
    const obs = observar(elenco, tatica({ CDM: 1, CM: 2 }), HOJE, vagas('CDM', 'CM'))
    expect(doTipo(obs, 'sucessao')).toHaveLength(1)
  })
})

describe('encaixe', () => {
  test('aponta só o titular de menor nota, ignorando quem não tem nota', () => {
    const elenco = [nota(72, {}, 1), nota(61, {}, 2), jogador(3, { atributos: atributos(null) })]
    const obs = doTipo(observar(elenco, tatica({ CDM: 1, CM: 2, CAM: 3 }), HOJE, vagas('CDM', 'CM', 'CAM')), 'encaixe')
    expect(obs.map((o) => [o.jogadorIds, o.dados])).toEqual([[[2], { posicao: 'meia central', encaixe: 61 }]])
  })

  test('sem nenhuma nota, silêncio', () => {
    const elenco = [jogador(1, { atributos: atributos(null) })]
    expect(doTipo(observar(elenco, tatica({ CDM: 1 }), HOJE, vagas('CDM')), 'encaixe')).toEqual([])
  })
})

describe('contrato', () => {
  const contratos = (titulares: Record<string, number | null>, ...elenco: DadosJogador[]) =>
    doTipo(observar(elenco, tatica(titulares), HOJE, vagas('CDM')), 'contrato').flatMap((o) => o.jogadorIds)

  test('conta para titular ou jovem de até 23 anos com potencial 75', () => {
    const fim = { contratoAte: 2027 }
    const elenco = [
      jogador(1, { ...fim, nascimento: '1990-01-01', potencial: null }), // titular
      jogador(2, { ...fim, nascimento: '2002-07-02', potencial: 75 }), // 23 anos
      jogador(3, { ...fim, nascimento: '2002-07-01', potencial: 80 }), // 24 anos
      jogador(4, { ...fim, nascimento: '2005-01-01', potencial: 74 }),
      jogador(5, { ...fim, nascimento: null, idadeInformada: 19, potencial: 78 }),
      jogador(6, { ...fim, nascimento: null, potencial: 78 }),
    ]
    expect(contratos({ CDM: 1 }, ...elenco)).toEqual([1, 2, 5])
  })

  test('emprestado recebido não avisa, mas conta para a profundidade', () => {
    const elenco = [
      jogador(1, { contratoAte: 2027, donoId: 34, posicoes: ['CDM', 'CM'] }),
      jogador(2, { contratoAte: 2027, donoId: 260, posicoes: ['CDM', 'CM'] }),
    ]
    const obs = observar(elenco, tatica({ CDM: 1, CM: 2 }), HOJE, vagas('CDM', 'CM'))
    expect(doTipo(obs, 'contrato').flatMap((o) => o.jogadorIds)).toEqual([2])
    expect(doTipo(obs, 'profundidade')).toEqual([])
  })

  test('contrato vencido usa o passado', () => {
    const obs = observar([jogador(1, { contratoAte: 2026 })], tatica({ CDM: 1 }), HOJE, vagas('CDM'))
    expect(doTipo(obs, 'contrato')[0]!.mensagem).toBe('O contrato de Inventado 1 terminou em junho de 2026. É titular.')
  })

  test('o contrato termina em 30 de junho; mais de 12 meses não avisa', () => {
    expect(contratos({ CDM: 1 }, jogador(1, { contratoAte: 2028 }))).toEqual([])
    expect(contratos({ CDM: 1 }, jogador(1, { contratoAte: null }))).toEqual([])
    const obs = doTipo(observar([jogador(1, { contratoAte: 2027 })], tatica({ CDM: 1 }), HOJE, vagas('CDM')), 'contrato')
    expect(obs[0]!.dados).toEqual({ contratoAte: 2027, titular: true, idade: 26, potencial: 70 })
    expect(obs[0]!.mensagem).toBe('O contrato de Inventado 1 termina em junho de 2027. É titular.')
  })
})
