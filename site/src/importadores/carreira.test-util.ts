// Saves inventados de uma mesma carreira em datas diferentes: as partidas até cada data são sempre as mesmas.
import { gerarCarreiraFicticia, montarArquivo, type Rascunho } from '../../scripts/gerar-ficticio.mjs'
import type { JogadorSave } from '../contrato/arquivoSave'
import type { ArquivoLido } from './comparar'
import { lerArquivo } from './lerArquivo'

export type Ajuste = (r: Rascunho) => void

export const lerCarreira = (dados: unknown): Promise<ArquivoLido> =>
  lerArquivo(new Blob([new Uint8Array(montarArquivo(dados))]))

export function salvarNaData(data: string, ajustar?: Ajuste): Promise<ArquivoLido> {
  return lerCarreira(
    gerarCarreiraFicticia({
      dataCarreira: '2027-05-30',
      ajustar: (r) => {
        r.dataCarreira = data
        r.partidas = r.partidas.filter((p) => p.data <= data)
        const naLiga = r.partidas.filter((p) => p.tipo === 'liga').length
        for (const linha of r.classificacao) if (linha.clubeId === 260) linha.jogos = naLiga
        ajustar?.(r)
      },
    }),
  )
}

export const doElenco = (r: Rascunho, posicao: number): JogadorSave =>
  r.jogadores.find((j) => j.id === r.elencoIds[posicao])!

/** Tira do elenco, com o novo clube em `destino`. */
export function tirar(r: Rascunho, j: JogadorSave, destino: Partial<JogadorSave>) {
  r.elencoIds = r.elencoIds.filter((id) => id !== j.id)
  Object.assign(j, { clubeId: 700200, clube: 'Cumbre CF', liga: 'Spain Primera División (1)', ...destino })
}

/** Põe no elenco alguém do mercado. */
export function trazer(r: Rascunho, id: number, dados: Partial<JogadorSave> = {}): JogadorSave {
  const j = r.jogadores.find((x) => x.id === id)!
  Object.assign(j, { clubeId: 260, clube: 'CD Tenerife', donoId: null, ...dados })
  r.elencoIds = [...r.elencoIds, id]
  return j
}
