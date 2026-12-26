// Sugestões de ajuste a partir dos placares. O efeito é uma hipótese, não uma regra do jogo.
import type { Partida, VersaoSliders } from '../dados/modelos'
import { SLIDERS } from './conjuntosSliders'

export const JOGOS_PARA_SUGERIR = 5
const PASSO = 3

export interface Sugestao {
  slider: string
  lado: 'usuario' | 'cpu'
  de: number
  para: number
  /** O que aconteceu nos cinco jogos. */
  motivo: string
}

type Placar = { golsPro: number; golsContra: number }

const temPlacar = (p: Partida): p is Partida & Placar => p.golsPro !== null && p.golsContra !== null

/** Os jogos oficiais desta versão, do mais recente ao mais antigo. */
function recentes(partidas: Partida[], versaoId: string): (Partida & Placar)[] {
  return partidas
    .filter((p) => p.sliderVersaoId === versaoId && p.tipo !== 'amistoso' && !p.rascunho && !p.arquivado)
    .filter(temPlacar)
    .sort((a, b) => (b.data ?? '').localeCompare(a.data ?? '') || b.criadoEm.localeCompare(a.criadoEm))
    .slice(0, JOGOS_PARA_SUGERIR)
}

export function sugerir(partidas: Partida[], versao: VersaoSliders): Sugestao | null {
  const jogos = recentes(partidas, versao.id)
  if (jogos.length < JOGOS_PARA_SUGERIR) return null

  let pontos = 0
  let pro = 0
  let contra = 0
  for (const { golsPro, golsContra } of jogos) {
    pontos += golsPro > golsContra ? 3 : golsPro === golsContra ? 1 : 0
    pro += golsPro
    contra += golsContra
  }
  const saldo = pro - contra
  const campanha = `${pontos} ${pontos === 1 ? 'ponto' : 'pontos'} e saldo de ${saldo > 0 ? '+' : ''}${saldo} nos últimos cinco jogos`
  const media = (gols: number) => (gols / JOGOS_PARA_SUGERIR).toLocaleString('pt-BR')

  // A ordem é a da especificação: vale a primeira que se aplicar.
  const regras = [
    [pontos >= 13 && saldo >= 8, 'normalGroundPassError', 'usuario', PASSO, campanha],
    [pro >= 3 * JOGOS_PARA_SUGERIR, 'regularShotError', 'usuario', PASSO, `média de ${media(pro)} gols marcados nos últimos cinco jogos`],
    [contra >= 3 * JOGOS_PARA_SUGERIR, 'regularShotError', 'cpu', PASSO, `média de ${media(contra)} gols sofridos nos últimos cinco jogos`],
    [pontos <= 3 && saldo <= -8, 'normalGroundPassError', 'usuario', -PASSO, campanha],
  ] as const
  const regra = regras.find(([vale]) => vale)
  if (!regra) return null

  const [, slider, lado, passo, motivo] = regra
  const de = versao.valores[slider]?.[lado] ?? null
  if (de === null) return null
  const para = Math.min(100, Math.max(0, de + passo))
  return para === de ? null : { slider, lado, de, para, motivo }
}

export const nomeDoSlider = (chave: string) => SLIDERS.find((s) => s.chave === chave)?.nome ?? chave
export const inglesDoSlider = (chave: string) => SLIDERS.find((s) => s.chave === chave)?.ingles ?? chave
