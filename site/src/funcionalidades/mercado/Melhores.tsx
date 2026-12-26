import { useMemo } from 'react'
import type { Posicao } from '../../contrato/arquivoSave'
import type { DadosJogador } from '../../dados/modelos'
import {
  motivo, necessidades, nomeDe, sugerir, umaCasa, type Alcance, type Caminho, type Necessidade, type Sugestao,
} from '../../dominio/busca'
import { POSICAO } from '../../dominio/formacoes'
import { Vazio } from '../../estrutura/Pagina'
import { Botao, BotaoLink } from '../../ui/Botao'
import { chaveDe, type DadosDoMercado } from './dadosMercado'
import { clubeDe, contraQuem, descreverClube, descreverContrato, descreverEscondidos, descreverPotencial, porSemana, siglas } from './partes'

export interface Alvo {
  id: number
  posicao: Posicao | null
  /** `id` de quem ele é comparado; sem ele, o titular mais fraco da posição. */
  contra?: number | null
}

interface Propriedades {
  dados: DadosDoMercado
  alcance: Alcance | null
  aoAbrir: (alvo: Alvo) => void
  aoComparar: (ids: number[], posicao: Posicao, contra: number | null) => void
}

const CAMINHOS: Record<Caminho, string> = {
  encaixe: 'Maior encaixe', contrato: 'Contrato no fim', futuro: 'Para crescer', alternativa: 'Outro bom encaixe',
}

function titulo({ tipo, posicao, referencia }: Necessidade): string {
  const nome = POSICAO[posicao].nome.toLowerCase()
  if (tipo === 'sucessao' && referencia) return `Sucessor de ${nomeDe(referencia)}`
  if (tipo === 'profundidade') return `Mais um ${nome}`
  return `Um ${nome} melhor`
}

export function Melhores({ dados, alcance, aoAbrir, aoComparar }: Propriedades) {
  const { base, elenco, titulares, vagas, ctx, timeEscolhido } = dados
  const blocos = useMemo(() => {
    const vistos = new Set<number>()
    return necessidades(elenco, titulares, vagas, ctx).map((necessidade) => {
      const achados = sugerir(base, necessidade, alcance, ctx, vistos)
      for (const s of achados.sugestoes) vistos.add(s.jogador.id)
      return { necessidade, ...achados }
    })
  }, [base, elenco, titulares, vagas, ctx, alcance])

  if (blocos.length === 0) {
    return (
      <Vazio acao={<BotaoLink href="#/elenco">Montar o time</BotaoLink>}>
        Sem atributos dos titulares, não dá para saber onde o time precisa de reforço. Monte o time ou importe o save.
      </Vazio>
    )
  }
  return (
    <>
      {!timeEscolhido && (
        <p className="mercado-nota">
          Você ainda não montou o time, então usamos os onze de maior encaixe no 4-4-2. <a href="#/elenco">Montar o time</a>
        </p>
      )}
      {blocos.map(({ necessidade, sugestoes, total, escondidos }) => {
        const { posicao, referencia, idadeMax, minimo } = necessidade
        // Sem mínimo, a sugestão ainda exige encaixe conhecido: a busca aberta por ela também.
        const encaixeMin = `&encaixeMin=${minimo ?? 0}`
        const contra = referencia ? `&contra=${referencia.id}` : ''
        const nome = titulo(necessidade)
        return (
          <section className="necessidade" key={`${necessidade.tipo}:${posicao}:${referencia?.id}`} aria-label={nome}>
            <div className="necessidade-topo">
              <h2>{nome}</h2>
              <p>{necessidade.motivo}</p>
              <p className="necessidade-criterio">
                Até {idadeMax} anos{minimo === null ? '' : `, com encaixe acima de ${umaCasa(minimo)}`}.
                {' '}{total === 1 ? 'Um jogador serve.' : `${total} jogadores servem.`}
                {' '}{descreverEscondidos(escondidos)}
              </p>
              <div className="acoes">
                <BotaoLink href={`#/mercado/busca?posicao=${posicao}&idadeMax=${idadeMax}${encaixeMin}${contra}`}>Ver todos</BotaoLink>
                {sugestoes.length > 1 && (
                  <Botao onClick={() => aoComparar(sugestoes.map((s) => s.jogador.id), posicao, referencia?.id ?? null)}>
                    Comparar os {sugestoes.length === 2 ? 'dois' : 'três'}
                  </Botao>
                )}
              </div>
            </div>
            {sugestoes.length > 0 ? (
              <ol className="sugestoes">
                {sugestoes.map((s) => (
                  <Cartao
                    key={s.jogador.id}
                    sugestao={s}
                    referencia={referencia}
                    dados={dados}
                    aoAbrir={() => aoAbrir({ id: s.jogador.id, posicao, contra: referencia?.id })}
                  />
                ))}
              </ol>
            ) : (
              <p className="sugestoes-vazio">Ninguém atende a esse critério. Veja todos e afrouxe a idade ou o alcance.</p>
            )}
          </section>
        )
      })}
    </>
  )
}

function Cartao({ sugestao, referencia, dados, aoAbrir }: {
  sugestao: Sugestao
  referencia: DadosJogador | null
  dados: DadosDoMercado
  aoAbrir: () => void
}) {
  const { jogador: j, nota, diferenca, idade, caminho } = sugestao
  const { ctx, moeda } = dados
  const livre = clubeDe(j) === 'Livre'
  return (
    <li className="sugestao">
      <span className={livre ? 'sugestao-caminho sugestao-livre' : 'sugestao-caminho'}>{livre ? 'Livre' : CAMINHOS[caminho]}</span>
      <h3><button type="button" className="nome-abre" onClick={aoAbrir}>{nomeDe(j)}</button></h3>
      <p className="sugestao-nota">
        <span className="placar-numero">{umaCasa(nota!)}</span>
        <span>encaixe{diferenca !== null && <><br />{contraQuem(diferenca, 'do titular')}</>}</span>
      </p>
      <p>{motivo(sugestao, referencia, ctx.pesos)}</p>
      <ul className="sugestao-dados">
        <li>{idade === null ? 'idade não informada' : `${idade} anos`}, {siglas(j)}</li>
        <li>Overall {j.overall}, {descreverPotencial(j, ctx.hoje)}</li>
        <li>{livre ? '' : `${descreverClube(j)}, `}{descreverContrato(j, ctx.hoje)}</li>
        <li>{porSemana(j.salario, moeda)}</li>
      </ul>
      {dados.observados.has(chaveDe(j)) && <p className="sugestao-observado">Na sua lista de observados</p>}
    </li>
  )
}
