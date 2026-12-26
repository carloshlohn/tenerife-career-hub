// Funções em campo e os pesos iniciais do encaixe (especificação, "Busca de contratações").
// Os pesos são opinião de projeto, não fórmula da EA.
import type { Posicao } from '../contrato/arquivoSave'
import type { Funcao, PesosPorFuncao } from '../dados/modelos'

export const PERFIS: PesosPorFuncao = {
  goleiro: {
    gk_reflexes: 25, gk_diving: 25, gk_positioning: 20, gk_handling: 15, reactions: 10, gk_kicking: 5,
  },
  zagueiro: {
    defensive_awareness: 22, standing_tackle: 20, interceptions: 15, strength: 13, heading_accuracy: 12,
    sprint_speed: 8, reactions: 6, short_passing: 4,
  },
  lateral: {
    sprint_speed: 15, acceleration: 12, stamina: 15, defensive_awareness: 14, standing_tackle: 14, crossing: 14,
    interceptions: 10, short_passing: 6,
  },
  volante: {
    interceptions: 13, defensive_awareness: 12, standing_tackle: 12, reactions: 10, stamina: 10, strength: 7,
    aggression: 6, short_passing: 6, long_passing: 6, acceleration: 5, sprint_speed: 5, vision: 4, composure: 4,
  },
  meiaCentral: {
    short_passing: 16, stamina: 14, vision: 12, long_passing: 10, ball_control: 10, reactions: 10,
    interceptions: 10, standing_tackle: 8, composure: 6, long_shots: 4,
  },
  meiaAberto: {
    acceleration: 15, sprint_speed: 15, crossing: 15, dribbling: 14, stamina: 12, ball_control: 10,
    short_passing: 8, finishing: 7, agility: 4,
  },
  meiaOfensivo: {
    vision: 17, short_passing: 16, ball_control: 15, dribbling: 14, composure: 10, long_shots: 10, agility: 10,
    reactions: 8,
  },
  atacante: {
    finishing: 24, attacking_position: 18, reactions: 12, heading_accuracy: 10, sprint_speed: 10,
    acceleration: 8, strength: 8, ball_control: 6, composure: 4,
  },
}

const FUNCOES: Record<Posicao, Funcao> = {
  GK: 'goleiro',
  SW: 'zagueiro', RCB: 'zagueiro', CB: 'zagueiro', LCB: 'zagueiro',
  RWB: 'lateral', RB: 'lateral', LB: 'lateral', LWB: 'lateral',
  RDM: 'volante', CDM: 'volante', LDM: 'volante',
  RCM: 'meiaCentral', CM: 'meiaCentral', LCM: 'meiaCentral',
  RM: 'meiaAberto', LM: 'meiaAberto', RW: 'meiaAberto', LW: 'meiaAberto',
  RAM: 'meiaOfensivo', CAM: 'meiaOfensivo', LAM: 'meiaOfensivo',
  RF: 'atacante', CF: 'atacante', LF: 'atacante', RS: 'atacante', ST: 'atacante', LS: 'atacante',
}

export function funcaoDe(posicao: Posicao): Funcao {
  return FUNCOES[posicao]
}
