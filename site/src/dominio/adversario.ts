// Compara o nome de um clube digitado com o do save.

/** Palavras que variam entre o que se digita e o nome no jogo ("Marejada" e "CD Marejada"). */
const SIGLAS = new Set(['cf', 'cd', 'ud', 'sd', 'fc', 'ad', 'rcd', 'sc', 'ca'])

export function nomeComparavel(nome: string): string {
  const palavras = nome
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
  const semSiglas = palavras.filter((p) => !SIGLAS.has(p))
  return (semSiglas.length > 0 ? semSiglas : palavras).join(' ')
}
