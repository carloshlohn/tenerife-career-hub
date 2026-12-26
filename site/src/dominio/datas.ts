// Datas da carreira (AAAA-MM-DD) por extenso. Sempre em UTC: a data do jogo não tem fuso.
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
export const mesCurto = (data: string) => MESES[Number(data.slice(5, 7)) - 1]!

const formato = (opcoes: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('pt-BR', { ...opcoes, timeZone: 'UTC' })
  return (data: string) => f.format(new Date(`${data}T12:00:00Z`))
}
const diaDaSemana = formato({ weekday: 'long' })
const mes = formato({ month: 'long' })

/** "20 de dezembro", "1º de julho". */
export function diaEMes(data: string): string {
  const dia = Number(data.slice(8, 10))
  return `${dia === 1 ? '1º' : dia} de ${mes(data)}`
}

/** "9 de janeiro de 2027": o ano só aparece quando não é o de `hoje`. */
export const diaComAno = (data: string, hoje: string) =>
  data.slice(0, 4) === hoje.slice(0, 4) ? diaEMes(data) : `${diaEMes(data)} de ${data.slice(0, 4)}`

/** "9 jan", "9 jan 2027": para onde quase não há espaço. */
export const diaCurto = (data: string, hoje = data) =>
  `${Number(data.slice(8, 10))} ${mesCurto(data)}${data.slice(0, 4) === hoje.slice(0, 4) ? '' : ` ${data.slice(0, 4)}`}`

/** "domingo, 20 de dezembro". */
export const diaPorExtenso = (data: string) => `${diaDaSemana(data)}, ${diaEMes(data)}`

export const comMaiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)
