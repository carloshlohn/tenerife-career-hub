// Recordes calculados só do que está registrado, em jogos oficiais.
import type { Partida } from '../../dados/modelos'
import { emOrdemDeJogo, jaJogada, resultadoDe, type Jogado } from '../../dominio/mar'
import { golsPorJogador } from '../../dados/cronica'

export interface Recordes {
  jogos: number
  maiorVitoria: Jogado | null
  /** Mais de um em caso de empate. */
  artilheiros: { chave: string; id: number; gols: number }[]
  /** A maior série de vitórias seguidas. */
  sequencia: number
  /** Os jogos dessa série e os que têm gol de artilheiro: a origem de cada recorde. */
  jogosDaSequencia: Jogado[]
  jogosDosArtilheiros: Jogado[]
  /** Há gol sem autor, ou jogo com dados incompletos: o artilheiro pode não ser este. */
  faltamAutores: boolean
}

export function calcularRecordes(partidas: Partida[]): Recordes {
  const vistas = new Set<string>()
  const oficiais = emOrdemDeJogo(
    partidas.filter(jaJogada).filter((p) => {
      if (p.tipo === 'amistoso' || (p.chaveSave !== null && vistas.has(p.chaveSave))) return false
      if (p.chaveSave !== null) vistas.add(p.chaveSave)
      return true
    }),
  )

  const saldo = (p: Jogado) => p.golsPro - p.golsContra
  let maiorVitoria: Jogado | null = null
  let sequencia = 0
  let seguidas: Jogado[] = []
  let jogosDaSequencia: Jogado[] = []
  let faltamAutores = false
  const totais = new Map<string, { id: number; gols: number }>()
  for (const p of oficiais) {
    seguidas = resultadoDe(p) === 'V' ? [...seguidas, p] : []
    if (seguidas.length > sequencia) {
      sequencia = seguidas.length
      jogosDaSequencia = seguidas
    }
    if (saldo(p) > 0 && (!maiorVitoria || saldo(p) > saldo(maiorVitoria) ||
      (saldo(p) === saldo(maiorVitoria) && p.golsPro > maiorVitoria.golsPro))) maiorVitoria = p
    let conhecidos = 0
    for (const [chave, { id, gols }] of golsPorJogador(p)) {
      conhecidos += gols
      totais.set(chave, { id, gols: (totais.get(chave)?.gols ?? 0) + gols })
    }
    if (conhecidos < p.golsPro || (p.atuacoes.length > 0 && !p.atuacoesCompletas)) faltamAutores = true
  }
  const maximo = Math.max(0, ...[...totais.values()].map((t) => t.gols))
  const artilheiros = [...totais].flatMap(([chave, t]) => (t.gols === maximo ? [{ chave, ...t }] : []))
  const jogosDosArtilheiros = oficiais.filter((p) => [...golsPorJogador(p).keys()].some((c) => artilheiros.some((a) => a.chave === c)))
  return { jogos: oficiais.length, maiorVitoria, artilheiros, sequencia, jogosDaSequencia, jogosDosArtilheiros, faltamAutores }
}
