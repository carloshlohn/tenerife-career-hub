// Temporada e janela de transferências a partir da data da carreira (AAAA-MM-DD). A temporada vira em 1º de julho.

export type Janela = 'verao' | 'inverno'

/** Primeiro dia da temporada em que a data cai. */
export function inicioDaTemporada(data: string): string {
  const ano = Number(data.slice(0, 4))
  return `${data.slice(5, 7) >= '07' ? ano : ano - 1}-07-01`
}

/** "2026/27". */
export function nomeDaTemporadaEm(data: string): string {
  const ano = Number(inicioDaTemporada(data).slice(0, 4))
  return `${ano}/${String(ano + 1).slice(2)}`
}

/** Janela mais recente aberta até a data: verão no primeiro semestre da temporada, inverno no segundo. */
export const janelaDe = (data: string): Janela => (data.slice(5, 7) >= '07' ? 'verao' : 'inverno')

/** Último dia da janela de transferências aberta na data; null com ela fechada. */
export function fimDaJanela(data: string): string | null {
  const [ano, mes] = [data.slice(0, 4), data.slice(5, 7)]
  return mes === '07' || mes === '08' ? `${ano}-08-31` : mes === '01' ? `${ano}-01-31` : null
}

/** Quantos dias separam duas datas, em qualquer ordem. */
export const diasEntre = (a: string, b: string): number => Math.round(Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000)

/** Fora da liga, os mesmos times podem se cruzar de novo: só um jogo próximo é o mesmo que foi remarcado. */
export const DIAS_DE_REMARCACAO = 21

/** Identifica uma janela entre todas as temporadas. */
export const chaveDaJanela = (data: string, janela: Janela) => `${inicioDaTemporada(data)}:${janela}`

/** As janelas em que algo ocorrido depois de `de` e até `ate` pode ter acontecido, da mais antiga à mais nova. */
export function janelasEntre(de: string, ate: string): string[] {
  const ordem = (data: string) => Number(inicioDaTemporada(data).slice(0, 4)) * 2 + (janelaDe(data) === 'verao' ? 0 : 1)
  const chaves: string[] = []
  for (let i = ordem(de); i <= ordem(ate); i++) {
    chaves.push(`${Math.floor(i / 2)}-07-01:${i % 2 === 0 ? 'verao' : 'inverno'}`)
  }
  return chaves
}
