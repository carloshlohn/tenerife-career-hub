// Tema claro, noturno ou o do sistema. Fica no localStorage, e não no banco, para o index.html aplicá-lo
// antes do primeiro desenho; o trecho de lá usa a mesma chave.
export const TEMAS = [
  ['automatico', 'Automático'],
  ['claro', 'Claro'],
  ['noturno', 'Noturno'],
] as const

export type Tema = (typeof TEMAS)[number][0]

const CHAVE = 'tema'

export function temaEscolhido(): Tema {
  const atual = document.documentElement.dataset.tema
  return atual === 'claro' || atual === 'noturno' ? atual : 'automatico'
}

export function escolherTema(tema: Tema) {
  if (tema === 'automatico') delete document.documentElement.dataset.tema
  else document.documentElement.dataset.tema = tema
  try {
    if (tema === 'automatico') localStorage.removeItem(CHAVE)
    else localStorage.setItem(CHAVE, tema)
  } catch {
    // Armazenamento bloqueado: a escolha vale até fechar a página.
  }
}
