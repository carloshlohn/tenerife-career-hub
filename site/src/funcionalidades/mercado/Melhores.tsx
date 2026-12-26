import { useMemo } from 'react'
import type { Posicao } from '../../contrato/arquivoSave'
import type { DadosJogador, Moeda } from '../../dados/modelos'
import {
  CAMINHOS, motivo, necessidades, nomeDe, sugerir, temMuitoACrescer, umaCasa, type Alcance, type AlertaDeAlcance, type Caminho, type Falta,
  type Necessidade, type Sugestao,
} from '../../dominio/busca'
import { diaComAno } from '../../dominio/datas'
import { POSICAO } from '../../dominio/formacoes'
import { SEM_TAXA } from '../../dominio/preco'
import { Vazio } from '../../estrutura/Pagina'
import { Botao, BotaoLink } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { chaveDe, type DadosDoMercado } from './dadosMercado'
import {
  contraQuem, descreverClube, descreverContrato, descreverCusto, descreverEscondidos, descreverPotencial, descreverPreco, faixaDe, porSemana, siglas,
} from './partes'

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

const nomeDoCaminho = (caminho: Caminho, verba: number | null) =>
  ({ verba: verba === null ? 'Comprar' : 'Cabe na verba', livre: 'Sem taxa', emprestimo: 'Pedir emprestado' })[caminho]

const QUEM: Record<Caminho, string> = {
  verba: 'Ninguém com clube', livre: 'Ninguém sem clube', emprestimo: 'Nenhum jovem fora dos 18 melhores do próprio clube',
}

/** Por que não há ninguém num caminho. */
function descreverFalta({ caminho, jaSugerido, foraDoAlcance, foraDaVerba, menorCusto }: Falta, verba: number | null, moeda: Moeda): string {
  if (jaSugerido) return 'Quem servia já aparece em outra sugestão desta página.'
  if (foraDaVerba > 0 && caminho !== 'verba') {
    return `${foraDaVerba === 1 ? 'Um serviria' : `${foraDaVerba} serviriam`}, mas o salário de um ano não cabe na verba.`
  }
  if (foraDaVerba > 0 && !menorCusto) return 'Falta dado no save para estimar o preço de quem serviria.'
  if (menorCusto && verba !== null) {
    return `Ninguém que serve cabe em ${formatarDinheiro(verba, moeda)}. O mais barato deve custar ${faixaDe(menorCusto, moeda)} no primeiro ano.`
  }
  if (foraDoAlcance > 0) {
    const quantos = foraDoAlcance === 1 ? 'Um serviria, mas passa' : `${foraDoAlcance} serviriam, mas passam`
    return `${quantos} do limite de salário ou de nível do clube.`
  }
  return `${QUEM[caminho]} atende a esse critério.`
}

function titulo({ tipo, posicao, referencia, retorno }: Necessidade, hoje: string): string {
  const nome = POSICAO[posicao].nome.toLowerCase()
  if (tipo === 'cobertura' && referencia && retorno) return `Cobrir ${nomeDe(referencia)}, fora até ${diaComAno(retorno, hoje)}`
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
      {blocos.map(({ necessidade, sugestoes, faltas, total, escondidos }) => {
        const { posicao, referencia, idadeMax, minimo } = necessidade
        // Sem mínimo, a sugestão ainda exige encaixe conhecido: a busca aberta por ela também.
        const encaixeMin = `&encaixeMin=${minimo ?? 0}`
        const contra = referencia ? `&contra=${referencia.id}` : ''
        const nome = titulo(necessidade, ctx.hoje)
        return (
          <section className="necessidade" key={`${necessidade.tipo}:${posicao}:${referencia?.id}`} aria-label={nome}>
            <div className="necessidade-topo">
              <h2>{nome}</h2>
              <p>{necessidade.motivo}</p>
              <p className="necessidade-criterio">
                Até {idadeMax} anos{minimo === null ? '' : `, com encaixe acima de ${umaCasa(minimo)}`}.
                {' '}{contarQuemServe(total, ctx.verba != null)}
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
            <ol className="sugestoes">
              {CAMINHOS.map((caminho) => {
                const s = sugestoes.find((x) => x.caminho === caminho)
                const falta = faltas.find((f) => f.caminho === caminho)
                if (s) {
                  return (
                    <Cartao
                      key={caminho}
                      sugestao={s}
                      referencia={referencia}
                      dados={dados}
                      aoAbrir={() => aoAbrir({ id: s.jogador.id, posicao, contra: referencia?.id })}
                    />
                  )
                }
                return falta && (
                  <li key={caminho} className="sugestao">
                    <span className="sugestao-caminho">{nomeDoCaminho(caminho, dados.verba)}</span>
                    <p>{descreverFalta(falta, dados.verba, dados.moeda)}</p>
                  </li>
                )
              })}
            </ol>
          </section>
        )
      })}
    </>
  )
}

/** O maior salário do elenco é o teto de costume; com menos verba de salários, o teto é ela. */
function descreverAlerta(alerta: AlertaDeAlcance, j: DadosJogador, { elenco, verbaSalarial, moeda }: DadosDoMercado): string {
  if (alerta === 'nivel') return 'Acima do nível atual do elenco: ele pode recusar'
  const maior = Math.max(...elenco.map((e) => e.salario ?? 0))
  return j.salario! > maior
    ? `Acima do seu maior salário, de ${formatarDinheiro(maior, moeda)}`
    : `Acima da sua verba de salários, de ${formatarDinheiro(verbaSalarial, moeda)}`
}

function contarQuemServe(total: number, comVerba: boolean): string {
  if (!comVerba) return total === 1 ? 'Um jogador serve.' : `${total} jogadores servem.`
  if (total === 0) return 'Ninguém serve e, pela estimativa, cabe na verba.'
  return total === 1 ? 'Um jogador serve e, pela estimativa, cabe na verba.' : `${total} jogadores servem e, pela estimativa, cabem na verba.`
}

function Cartao({ sugestao, referencia, dados, aoAbrir }: {
  sugestao: Sugestao
  referencia: DadosJogador | null
  dados: DadosDoMercado
  aoAbrir: () => void
}) {
  const { jogador: j, nota, diferenca, idade, caminho, preco, apertado, alertas } = sugestao
  const { ctx, moeda } = dados
  const livre = caminho === 'livre'
  const nome = apertado ? 'No limite da verba' : nomeDoCaminho(caminho, dados.verba)
  return (
    <li className="sugestao">
      <p className="sugestao-caminho">
        {livre ? <span className="sugestao-etiqueta">{nome}</span> : nome}
        {temMuitoACrescer(j, ctx.hoje) && <span className="sugestao-etiqueta">Para crescer</span>}
      </p>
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
        {!livre && (
          <li>{caminho === 'emprestimo' ? 'Para comprar' : 'Preço'}: <strong className="sugestao-preco">{descreverPreco(j, preco, moeda)}</strong></li>
        )}
        <li>Custo no primeiro ano: <strong className="sugestao-preco">{descreverCusto(j, caminho === 'verba' ? preco : SEM_TAXA, moeda)}</strong></li>
      </ul>
      {alertas.map((a) => <p key={a} className="mercado-aviso">{descreverAlerta(a, j, dados)}</p>)}
      {apertado && <p className="mercado-aviso">Só o meio da estimativa cabe na verba: o clube pode pedir mais do que você tem.</p>}
      {caminho === 'emprestimo' && <p>O clube pode recusar, e o save não informa se ele está disponível.</p>}
      {dados.observados.has(chaveDe(j)) && <p className="sugestao-observado">Na sua lista de observados</p>}
    </li>
  )
}
