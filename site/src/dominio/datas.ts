// Datas da carreira (AAAA-MM-DD) por extenso. Sempre em UTC: a data do jogo não tem fuso.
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

/** "domingo, 20 de dezembro". */
export const diaPorExtenso = (data: string) => `${diaDaSemana(data)}, ${diaEMes(data)}`

export const comMaiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1)
