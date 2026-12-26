// Observações do diretor: quatro regras, sempre com os dados que as causaram.
import type { Posicao } from '../contrato/arquivoSave'
import type { DadosJogador, Tatica } from '../dados/modelos'
import { encaixe, idade } from './encaixe'
import { POSICAO } from './formacoes'
import { funcaoDe, PERFIS } from './perfis'

const IDADE_DE_SUCESSAO = 31
/** A partir desta idade, um reserva veterano não resolve a sucessão. */
const IDADE_DE_SUCESSAO_URGENTE = 34
/** Até esta idade um jogador vale como sucessor. */
export const IDADE_DO_SUCESSOR = 28
export const FOLGA_DO_RESERVA = 5
const IDADE_DE_JOVEM = 23
const POTENCIAL_DE_JOVEM = 75
/** Abaixo disso o encaixe é pouco confiável e as regras o tratam como desconhecido. */
const CONFIANCA_MINIMA = 80
/** ID do Tenerife no arquivo de importação. */
const TENERIFE = 260

/** Uma posição da formação: a chave usada em `Tatica.titulares` e a posição em campo. */
export interface Vaga {
  chave: string
  posicao: Posicao
}

/** `jogadorIds` são os jogadores citados na mensagem; `dados`, os números que a causaram. */
export type Observacao = { mensagem: string; jogadorIds: number[] } & (
  | { tipo: 'profundidade'; dados: { posicao: string; quantidade: number } }
  | {
      tipo: 'sucessao'
      dados: { posicao: string; idade: number; encaixe: number; melhorReserva: { id: number; encaixe: number } | null }
    }
  | { tipo: 'encaixe'; dados: { posicao: string; encaixe: number } }
  | { tipo: 'contrato'; dados: { contratoAte: number; titular: boolean; idade: number | null; potencial: number | null } }
)

/** Quem atua num grupo cobre a posição. Lateral e meia aberto têm lado; o resto junta direita, centro e esquerda. */
function grupoDe(posicao: Posicao): string {
  const funcao = funcaoDe(posicao)
  if (funcao !== 'lateral' && funcao !== 'meiaAberto') return funcao
  return `${funcao}:${posicao.startsWith('L') ? 'esquerda' : 'direita'}`
}

/** O mesmo nome que aparece no campo. */
const nomeDaPosicao = (posicao: Posicao) => POSICAO[posicao].nome.toLowerCase()

const atua = (j: DadosJogador, grupo: string) => j.posicoes.some((p) => grupoDe(p) === grupo)

/** Se a posição principal ou a secundária cobre esta. É a mesma conta da regra de profundidade. */
export const atuaNaPosicao = (j: DadosJogador, posicao: Posicao) => atua(j, grupoDe(posicao))
const nomeDe = (j: DadosJogador) => j.nome ?? `Jogador ${j.id}`
const umaCasa = (nota: number) => nota.toFixed(1).replace('.', ',')
/** A nota em décimos, como aparece na tela. */
const decimos = (nota: number) => Math.round(Number(nota.toFixed(1)) * 10)

/**
 * `vagas` são as posições da formação da tática. `elenco` já vem com os nomes corrigidos.
 * Sem encaixe confiável, as regras que dependem dele ficam em silêncio.
 */
export function observar(
  elenco: DadosJogador[],
  tatica: Tatica,
  hoje: string,
  vagas: Vaga[],
  pesos = PERFIS,
): Observacao[] {
  const notaDe = (j: DadosJogador, posicao: Posicao) => {
    const { nota, confianca } = encaixe(j, funcaoDe(posicao), pesos)
    return confianca < CONFIANCA_MINIMA ? null : nota
  }
  const porId = new Map(elenco.map((j) => [j.id, j]))
  const titulares = vagas.flatMap((vaga) => {
    const id = tatica.titulares[vaga.chave]
    const j = id == null ? undefined : porId.get(id)
    if (!j) return []
    return [{ j, nota: notaDe(j, vaga.posicao), vaga: vaga.posicao, posicao: nomeDaPosicao(vaga.posicao) }]
  })
  const idsTitulares = new Set(titulares.map((t) => t.j.id))

  const profundidade: Observacao[] = []
  // Uma observação por grupo, com o nome da primeira vaga dele.
  const grupos = new Map<string, string>()
  for (const { posicao } of vagas) {
    if (!grupos.has(grupoDe(posicao))) grupos.set(grupoDe(posicao), nomeDaPosicao(posicao))
  }
  for (const [grupo, posicao] of grupos) {
    const opcoes = elenco.filter((j) => atua(j, grupo))
    if (opcoes.length >= 2) continue
    profundidade.push({
      tipo: 'profundidade',
      mensagem: opcoes[0]
        ? `Só um jogador atua como ${posicao}: ${nomeDe(opcoes[0])}.`
        : `Ninguém no elenco atua como ${posicao}.`,
      jogadorIds: opcoes.map((j) => j.id),
      dados: { posicao, quantidade: opcoes.length },
    })
  }

  const sucessao: Observacao[] = []
  for (const { j, nota, vaga, posicao } of titulares) {
    const anos = idade(j, hoje)
    if (anos === null || anos < IDADE_DE_SUCESSAO || nota === null) continue
    const reservas = elenco
      .filter((r) => !idsTitulares.has(r.id) && atua(r, grupoDe(vaga)))
      .map((r) => ({ r, nota: notaDe(r, vaga) }))
    const comNota = reservas.flatMap(({ r, nota }) => (nota === null ? [] : [{ r, nota }]))
    const melhor = comNota.sort((a, b) => b.nota - a.nota)[0]
    const aAltura = comNota.filter((r) => decimos(nota) - decimos(r.nota) <= FOLGA_DO_RESERVA * 10)
    // Idade desconhecida conta como jovem: na dúvida, silêncio.
    const sucessores = aAltura.filter(({ r }) => (idade(r, hoje) ?? 0) <= IDADE_DO_SUCESSOR)
    if (anos < IDADE_DE_SUCESSAO_URGENTE ? aAltura.length > 0 : sucessores.length > 0) continue
    // Um reserva sem encaixe conhecido pode estar à altura: não dá para afirmar nada.
    if (comNota.length < reservas.length) continue
    sucessao.push({
      tipo: 'sucessao',
      mensagem:
        `${nomeDe(j)}, titular como ${posicao}, tem ${anos} anos (encaixe ${umaCasa(nota)}). ` +
        (melhor
          ? `O melhor reserva, ${nomeDe(melhor.r)}, tem encaixe ${umaCasa(melhor.nota)}` +
            (aAltura.length > 0 ? `, mas nenhum de até ${IDADE_DO_SUCESSOR} anos chega perto.` : '.')
          : 'Não há reserva na posição.'),
      jogadorIds: melhor ? [j.id, melhor.r.id] : [j.id],
      dados: {
        posicao,
        idade: anos,
        encaixe: nota,
        melhorReserva: melhor ? { id: melhor.r.id, encaixe: melhor.nota } : null,
      },
    })
  }

  const fraco = titulares
    .flatMap(({ j, nota, posicao }) => (nota === null ? [] : [{ j, nota, posicao }]))
    .sort((a, b) => a.nota - b.nota)[0]
  const menorEncaixe: Observacao[] = fraco
    ? [
        {
          tipo: 'encaixe',
          mensagem:
            `O menor encaixe entre os titulares é o de ${nomeDe(fraco.j)}, ` +
            `como ${fraco.posicao}: ${umaCasa(fraco.nota)}.`,
          jogadorIds: [fraco.j.id],
          dados: { posicao: fraco.posicao, encaixe: fraco.nota },
        },
      ]
    : []

  // O save só traz o ano; o contrato termina em 30 de junho dele.
  const emDozeMeses = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`
  const contrato: Observacao[] = []
  for (const j of elenco) {
    const { contratoAte, potencial } = j
    // O contrato do emprestado é com o dono, não com o Tenerife.
    if (j.donoId !== null && j.donoId !== TENERIFE) continue
    const fim = `${contratoAte}-06-30`
    if (contratoAte === null || fim > emDozeMeses) continue
    const titular = idsTitulares.has(j.id)
    const anos = idade(j, hoje)
    const promessa =
      anos !== null && anos <= IDADE_DE_JOVEM && potencial !== null && potencial >= POTENCIAL_DE_JOVEM
    if (!titular && !promessa) continue
    contrato.push({
      tipo: 'contrato',
      mensagem:
        `O contrato de ${nomeDe(j)} ${fim < hoje ? 'terminou' : 'termina'} em junho de ${contratoAte}. ` +
        (titular ? 'É titular.' : `Tem ${anos} anos e potencial ${potencial}.`),
      jogadorIds: [j.id],
      dados: { contratoAte, titular, idade: anos, potencial },
    })
  }

  return [...profundidade, ...sucessao, ...menorEncaixe, ...contrato]
}
