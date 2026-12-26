// Nomes de adversários: comparar o digitado com o do save e reconhecer o clássico.

/** O que a importação grava quando o save não traz o nome. */
export const SEM_NOME = 'Adversário sem nome'

/** Só contra a UD Las Palmas: o Las Palmas Atlético é o time B. */
export const ehClassico = (adversario: string) => /^(?:UD )?Las Palmas$/i.test(adversario.trim())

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
