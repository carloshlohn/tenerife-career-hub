// As seis formações e os nomes das posições em português.
import type { Posicao } from '../contrato/arquivoSave'
import type { Formacao } from '../dados/modelos'

/**
 * `chave` identifica o lugar no campo e é a mesma em todas as formações que o têm: trocar de formação
 * mantém quem já ocupa um lugar em comum. É a chave de `Titulares`.
 * `x` vai de 0 (esquerda) a 100; `y`, de 0 (gol adversário) a 100 (gol do Tenerife).
 */
export interface PosicaoNoCampo {
  chave: string
  posicao: Posicao
  x: number
  y: number
}

const lugar = (chave: string, posicao: Posicao, x: number, y: number): PosicaoNoCampo => ({ chave, posicao, x, y })

const goleiro = lugar('gol', 'GK', 50, 92)
const linhaDeQuatro = [
  goleiro,
  lugar('le', 'LB', 12, 70),
  lugar('zag-e', 'CB', 36, 75),
  lugar('zag-d', 'CB', 64, 75),
  lugar('ld', 'RB', 88, 70),
]
const doisAtacantes = [lugar('ata-e', 'ST', 36, 13), lugar('ata-d', 'ST', 64, 13)]
const umAtacante = [lugar('ata', 'ST', 50, 12)]

export const FORMACOES: Record<Formacao, PosicaoNoCampo[]> = {
  '4-4-2': [
    ...linhaDeQuatro,
    lugar('me', 'LM', 12, 40),
    lugar('mc-e', 'CM', 36, 46),
    lugar('mc-d', 'CM', 64, 46),
    lugar('md', 'RM', 88, 40),
    ...doisAtacantes,
  ],
  '4-2-3-1': [
    ...linhaDeQuatro,
    lugar('vol-e', 'CDM', 36, 55),
    lugar('vol-d', 'CDM', 64, 55),
    lugar('me', 'LM', 12, 34),
    lugar('mei', 'CAM', 50, 33),
    lugar('md', 'RM', 88, 34),
    ...umAtacante,
  ],
  '4-3-3': [
    ...linhaDeQuatro,
    lugar('mc-e', 'CM', 25, 45),
    lugar('mc', 'CM', 50, 51),
    lugar('mc-d', 'CM', 75, 45),
    lugar('pe', 'LW', 13, 19),
    ...umAtacante,
    lugar('pd', 'RW', 87, 19),
  ],
  '4-1-4-1': [
    ...linhaDeQuatro,
    lugar('vol', 'CDM', 50, 57),
    lugar('me', 'LM', 12, 33),
    lugar('mc-e', 'CM', 36, 38),
    lugar('mc-d', 'CM', 64, 38),
    lugar('md', 'RM', 88, 33),
    ...umAtacante,
  ],
  '3-5-2': [
    goleiro,
    lugar('zag-e', 'CB', 24, 72),
    lugar('zag', 'CB', 50, 74),
    lugar('zag-d', 'CB', 76, 72),
    lugar('me', 'LM', 12, 42),
    lugar('vol-e', 'CDM', 36, 54),
    lugar('vol-d', 'CDM', 64, 54),
    lugar('md', 'RM', 88, 42),
    lugar('mei', 'CAM', 50, 32),
    ...doisAtacantes,
  ],
  '5-3-2': [
    goleiro,
    lugar('le', 'LB', 12, 60),
    lugar('zag-e', 'CB', 31, 71),
    lugar('zag', 'CB', 50, 74),
    lugar('zag-d', 'CB', 69, 71),
    lugar('ld', 'RB', 88, 60),
    lugar('mc-e', 'CM', 26, 42),
    lugar('mc', 'CM', 50, 48),
    lugar('mc-d', 'CM', 74, 42),
    ...doisAtacantes,
  ],
}

const p = (sigla: string, nome: string) => ({ sigla, nome })

export const POSICAO: Record<Posicao, { sigla: string; nome: string }> = {
  GK: p('GOL', 'Goleiro'),
  SW: p('LÍB', 'Líbero'),
  CB: p('ZAG', 'Zagueiro'),
  LCB: p('ZAG', 'Zagueiro pela esquerda'),
  RCB: p('ZAG', 'Zagueiro pela direita'),
  LB: p('LE', 'Lateral esquerdo'),
  RB: p('LD', 'Lateral direito'),
  LWB: p('ALE', 'Ala esquerdo'),
  RWB: p('ALD', 'Ala direito'),
  CDM: p('VOL', 'Volante'),
  LDM: p('VOL', 'Volante pela esquerda'),
  RDM: p('VOL', 'Volante pela direita'),
  CM: p('MC', 'Meia central'),
  LCM: p('MC', 'Meia central pela esquerda'),
  RCM: p('MC', 'Meia central pela direita'),
  LM: p('ME', 'Meia esquerda'),
  RM: p('MD', 'Meia direita'),
  CAM: p('MEI', 'Meia ofensivo'),
  LAM: p('MEI', 'Meia ofensivo pela esquerda'),
  RAM: p('MEI', 'Meia ofensivo pela direita'),
  LW: p('PE', 'Ponta esquerda'),
  RW: p('PD', 'Ponta direita'),
  CF: p('SA', 'Segundo atacante'),
  LF: p('SA', 'Segundo atacante pela esquerda'),
  RF: p('SA', 'Segundo atacante pela direita'),
  ST: p('ATA', 'Atacante'),
  LS: p('ATA', 'Atacante pela esquerda'),
  RS: p('ATA', 'Atacante pela direita'),
}
