// De onde a busca geral tira resultados. Para buscar outra coisa, acrescente uma fonte a FONTES.
import { AREAS } from './rotas'

export interface ResultadoDeBusca {
  /** Única entre todas as fontes. */
  chave: string
  nome: string
  detalhe: string
  /** Endereço no site: "#/elenco/123". */
  href: string
}

export interface FonteDeBusca {
  /** O que ela traz, no plural: vira o título do grupo. */
  nome: string
  /** `termo` vem sem acentos e em minúsculas; vazio quando nada foi digitado. Devolva poucos: a lista é curta. */
  buscar: (termo: string) => ResultadoDeBusca[] | Promise<ResultadoDeBusca[]>
}

/** Sem acentos nem maiúsculas, para comparar. */
export const simples = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

const areas: FonteDeBusca = {
  nome: 'Áreas',
  buscar: (termo) =>
    AREAS.filter((a) => simples(`${a.nome} ${a.conteudo}`).includes(termo)).map((a) => ({
      chave: `area:${a.chave}`,
      nome: a.nome,
      detalhe: a.conteudo,
      href: `#/${a.chave}`,
    })),
}

export const FONTES: FonteDeBusca[] = [areas]
