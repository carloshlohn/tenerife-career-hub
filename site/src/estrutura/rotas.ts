import { useSyncExternalStore } from 'react'

export const AREAS = [
  { chave: 'hoje', nome: 'Hoje', conteudo: 'Próximo jogo, pendências e últimos acontecimentos' },
  { chave: 'elenco', nome: 'Elenco', conteudo: 'Jogadores, campo, táticas e profundidade por posição' },
  { chave: 'mercado', nome: 'Mercado', conteudo: 'Necessidades, busca, observados e negociações' },
  { chave: 'temporada', nome: 'Temporada', conteudo: 'Jogos, tabela, metas, finanças e sliders' },
  { chave: 'historia', nome: 'História', conteudo: 'Crônica, temporadas, recordes e marcos do clube' },
] as const

export type Area = (typeof AREAS)[number]['chave']

const assinar = (avisar: () => void) => {
  window.addEventListener('hashchange', avisar)
  return () => window.removeEventListener('hashchange', avisar)
}

/**
 * `#/elenco/277683` vira `{ area: 'elenco', resto: ['277683'] }`, e o que vem depois de `?` vai em `parametros`.
 * Endereço desconhecido leva a Hoje.
 */
export function useRota(): { area: Area; resto: string[]; parametros: URLSearchParams } {
  const hash = useSyncExternalStore(assinar, () => window.location.hash)
  const [caminho = '', consulta] = hash.replace(/^#\/?/, '').split('?')
  const [primeiro, ...resto] = caminho.split('/').filter(Boolean)
  const area = AREAS.find((a) => a.chave === primeiro)?.chave
  const parametros = new URLSearchParams(consulta)
  return area ? { area, resto, parametros } : { area: 'hoje', resto: [], parametros }
}
