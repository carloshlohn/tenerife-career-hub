import { useMemo, useState } from 'react'
import { ATRIBUTOS, type Atributo } from '../../contrato/arquivoSave'
import type { DadosJogador, Foto } from '../../dados/modelos'
import { serieEvolucao, type CampoEvolucao } from '../../dominio/estatisticas'
import { NOMES_ATRIBUTOS } from '../../dominio/nomesAtributos'
import { funcaoDe, PERFIS } from '../../dominio/perfis'
import { Botao } from '../../ui/Botao'
import { Valor } from '../../ui/Valor'
import { comSinal, dataCurta } from './dadosElenco'
import { GraficoEvolucao, type Serie } from './GraficoEvolucao'

const nomeDoCampo = (campo: CampoEvolucao) => (campo === 'overall' ? 'overall' : NOMES_ATRIBUTOS[campo].nome)

/** Gráfico e atributos: cada atributo liga ou desliga a própria linha. `fotos` em ordem, uma por data. */
export function Evolucao({ jogador, fotos }: { jogador: DadosJogador; fotos: Foto[] }) {
  const funcao = jogador.posicoes[0] ? funcaoDe(jogador.posicoes[0]) : null
  // Os pesos iniciais, não os editados: a ordem dos atributos na tela não muda.
  const [daFuncao, outros] = useMemo(() => {
    const pesos = funcao ? PERFIS[funcao] : {}
    const primeiros = (Object.keys(pesos) as Atributo[]).sort((a, b) => pesos[b]! - pesos[a]!)
    return [primeiros, ATRIBUTOS.filter((a) => !primeiros.includes(a) && (funcao === 'goleiro' || !a.startsWith('gk_')))]
  }, [funcao])
  // Cada lugar é uma cor: tirar uma linha não muda a cor das outras.
  const [escolhidos, setEscolhidos] = useState<(CampoEvolucao | null)[]>(
    () => ['overall', daFuncao[0] ?? null, daFuncao[1] ?? null, null],
  )
  const [emTabela, setEmTabela] = useState(false)
  const temEvolucao = fotos.length >= 2
  const livre = escolhidos.indexOf(null)

  function alternar(campo: CampoEvolucao) {
    const lugar = escolhidos.indexOf(campo)
    if (lugar < 0 && livre < 0) return
    setEscolhidos(escolhidos.map((c, i) => (i !== (lugar < 0 ? livre : lugar) ? c : lugar < 0 ? campo : null)))
  }

  const series = escolhidos.flatMap((campo, i): Serie[] =>
    campo === null ? [] : [{ chave: campo, nome: nomeDoCampo(campo), cor: i + 1, pontos: serieEvolucao(fotos, campo) }])

  const item = (campo: CampoEvolucao) => {
    const valor = campo === 'overall' ? jogador.overall : jogador.atributos[campo]
    const antes = temEvolucao ? serieEvolucao(fotos.slice(0, 1), campo)[0]!.valor : null
    const diferenca = valor !== null && antes !== null ? valor - antes : 0
    const lugar = escolhidos.indexOf(campo)
    const miolo = (
      <>
        <i aria-hidden="true" style={temEvolucao && lugar >= 0 ? { background: `var(--serie-${lugar + 1})` } : undefined} />
        <span className="atributo-nome">{nomeDoCampo(campo)}</span>
        <strong><Valor>{valor}</Valor></strong>
        <span className="atributo-mudanca">{diferenca !== 0 && comSinal(diferenca)}</span>
      </>
    )
    return (
      <li key={campo}>
        {temEvolucao ? (
          <button
            type="button"
            aria-pressed={lugar >= 0}
            aria-disabled={(lugar < 0 && livre < 0) || undefined}
            onClick={() => alternar(campo)}
          >
            {miolo}
          </button>
        ) : <div>{miolo}</div>}
      </li>
    )
  }

  return (
    <section aria-labelledby="evolucao">
      <div className="secao-topo">
        <h2 id="evolucao">Evolução</h2>
        {temEvolucao && (
          <>
            <span className="ausente" role="status">
              {livre < 0 ? 'Quatro no gráfico: tire um para pôr outro.' : 'Escolha até quatro na lista abaixo.'}
            </span>
            <Botao className="ao-fim" onClick={() => setEmTabela(!emTabela)}>{emTabela ? 'Ver gráfico' : 'Ver em tabela'}</Botao>
          </>
        )}
      </div>
      {!temEvolucao ? <p className="grafico-aviso">Importe outro save para ver a evolução.</p>
        : series.length === 0 ? <p className="grafico-aviso">Escolha o overall ou um atributo na lista abaixo.</p>
        : emTabela ? (
          <div className="quadro-rolagem" tabIndex={0} role="region" aria-label="Evolução em tabela">
            <table className="quadro">
              <thead>
                <tr><th scope="col">Data</th>{series.map((s) => <th key={s.chave} scope="col">{s.nome}</th>)}</tr>
              </thead>
              <tbody>
                {fotos.map((f, i) => (
                  <tr key={f.data}>
                    <th scope="row">{dataCurta(f.data)}</th>
                    {series.map((s) => <td key={s.chave}><Valor>{s.pontos[i]!.valor}</Valor></td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <GraficoEvolucao series={series} />}
      <div className="atributos-topo">
        <h3>{funcao ? 'O que mais conta na posição' : 'Geral'}</h3>
        {temEvolucao && <span className="ausente">Mudança desde {dataCurta(fotos[0]!.data)}</span>}
      </div>
      <ul className="atributos">{item('overall')}{daFuncao.map(item)}</ul>
      <h3>Outros atributos</h3>
      <ul className="atributos">{outros.map(item)}</ul>
    </section>
  )
}
