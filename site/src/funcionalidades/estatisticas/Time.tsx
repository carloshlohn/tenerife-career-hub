// Os números do time: resultados, gols, de quem eles saem e quem joga. Só o que o save traz.
import type { ReactNode } from 'react'
import {
  comparadoALiga, desempenho, divisaoPorIdade, divisaoPorPosicao, mediaDoTime, melhorEPior, numerosPorJogador, porCompeticao,
  sequenciaAtual, type Desempenho, type Faixa, type Parte, type Sequencia,
} from '../../dominio/estatisticasDoTime'
import { diaEMes } from '../../dominio/datas'
import { POSICAO } from '../../dominio/formacoes'
import { NOME_DO_RESULTADO, resultadoDe, type Jogado } from '../../dominio/mar'
import { posicaoNaLiga } from '../../dominio/temporada'
import { Assunto } from '../../estrutura/Pagina'
import { Valor } from '../../ui/Valor'
import { umaCasa } from '../elenco/dadosElenco'
import { comPonto, plural, porcento, temAtuacoes, type Dados, type Selecao } from './dadosEstatisticas'
import { GraficoJogos } from './GraficoJogos'
import { NomeDoJogador, Parcial } from './partes'

interface Propriedades { dados: Dados; selecao: Selecao }

const placar = (d: Pick<Desempenho, 'vitorias' | 'empates' | 'derrotas'>) => `${d.vitorias}–${d.empates}–${d.derrotas}`

export function DestaquesDoTime({ selecao: { jogos, parcial, atuacoesParciais } }: Propriedades) {
  const d = desempenho(jogos)
  const nota = mediaDoTime(jogos)
  const itens: [string, ReactNode][] = [
    ['Jogos', d.jogos],
    ['Vitórias, empates e derrotas', placar(d)],
    ['Aproveitamento', porcento(d.aproveitamento!)],
    ['Gols por jogo', umaCasa(d.golsProPorJogo!)],
    ['Gols sofridos por jogo', umaCasa(d.golsContraPorJogo!)],
    ['Nota média', nota === null ? <span className="estatisticas-falta">não informado</span> : umaCasa(nota)],
  ]
  return <dl className="estatisticas-numeros">
    {itens.map(([nome, valor]) => (
      <div key={nome}><dt>{nome}</dt><dd><Parcial se={nome === 'Nota média' ? atuacoesParciais : parcial}>{valor}</Parcial></dd></div>
    ))}
  </dl>
}

const PLURAIS = { V: ['vitória', 'vitórias'], E: ['empate', 'empates'], D: ['derrota', 'derrotas'] } as const

function textoDaSequencia(s: Sequencia): string {
  const [um, varios] = PLURAIS[s.resultado]
  const seguidos = `${plural(s.jogos, um, varios)}${s.jogos > 1 ? ' seguid' + (s.resultado === 'E' ? 'os' : 'as') : ''}`
  if (s.semPerder > s.jogos) return `${seguidos}, ${s.semPerder} jogos sem perder`
  if (s.semVencer > s.jogos) return `${seguidos}, ${s.semVencer} jogos sem vencer`
  return seguidos
}

const FAIXAS: Record<Faixa, string> = { ate21: 'Até 21 anos', de22a28: '22 a 28 anos', de29: '29 anos ou mais', semIdade: 'Idade não informada' }
const ULTIMOS = 5
const MAIS_USADOS = 11

/** `parcial` marca cada coluna de números: todas podem crescer. A primeira, e as de `fixas`, só dizem de quem são. */
const cabeca = (parcial: boolean, nomes: ReactNode[], fixas: ReactNode[] = []) => (
  <thead>
    <tr>{nomes.map((n, i) => <th key={i} scope="col"><Parcial se={parcial && i > 0 && !fixas.includes(n)}>{n}</Parcial></th>)}</tr>
  </thead>
)
const linkDoJogo = (j: Jogado) => (
  <a href={`#/temporada/jogo/${j.id}`}>{j.golsPro} a {j.golsContra} contra {j.adversario}</a>
)

export function Time({ dados, selecao }: Propriedades) {
  const { jogos, filtro, temporada, parcial, atuacoesParciais } = selecao
  const geral = desempenho(jogos)
  const { vitoria, derrota } = melhorEPior(jogos)
  const sequencia = sequenciaAtual(jogos)
  const ultimos = jogos.slice(-ULTIMOS)
  const tabela = temporada && filtro !== 'amistosos' ? posicaoNaLiga(dados.classificacoes, temporada).tabela : null
  const liga = tabela && comparadoALiga(tabela.linhas)
  const comFicha = temAtuacoes(jogos)

  const resumo: [string, ReactNode][] = [
    ['Sequência atual', sequencia && textoDaSequencia(sequencia)],
    ['Maior vitória', vitoria ? linkDoJogo(vitoria) : 'nenhuma vitória'],
    ['Pior derrota', derrota ? linkDoJogo(derrota) : 'nenhuma derrota'],
    ['Sem sofrer gol', plural(geral.semSofrer, 'jogo', 'jogos')],
    ['Sem marcar', plural(geral.semMarcar, 'jogo', 'jogos')],
  ]

  const linhaDeDesempenho = (nome: string, d: Desempenho) => d.jogos > 0 && (
    <tr key={nome}>
      <th scope="row">{nome}</th>
      <td>{d.jogos}</td><td>{placar(d)}</td><td>{d.golsPro}</td><td>{d.golsContra}</td><td>{porcento(d.aproveitamento!)}</td>
    </tr>
  )

  return (
    <>
      <div className="estatisticas-duas">
        <Assunto titulo="Jogo a jogo"><GraficoJogos jogos={jogos} /></Assunto>
        <Assunto titulo="Forma">
          <ol className="forma" aria-label={jogos.length > ULTIMOS ? 'Últimos cinco jogos, do mais antigo ao mais novo' : 'Jogos, do mais antigo ao mais novo'}>
            {ultimos.map((j) => {
              const r = resultadoDe(j)
              return (
                <li key={j.id}>
                  <a href={`#/temporada/jogo/${j.id}`}>
                    <span className={`selo selo-${r}`}><span aria-hidden="true">{r}</span><span className="so-leitor">{NOME_DO_RESULTADO[r]}</span></span>
                    <span>{j.golsPro}–{j.golsContra}<span className="so-leitor"> contra {j.adversario}</span></span>
                  </a>
                </li>
              )
            })}
          </ol>
          {parcial && <p className="nota-de-rodape">Só os jogos lidos: pode faltar algum entre eles.</p>}
          <dl className="estatisticas-lista">
            {resumo.map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd><Parcial se={parcial}>{valor}</Parcial></dd></div>)}
          </dl>
        </Assunto>
      </div>

      <div className="estatisticas-duas">
        <div>
          <Assunto titulo="Desempenho">
            <table className="quadro" aria-label="Desempenho">
              {cabeca(parcial, [
                'Onde', 'Jogos', <abbr title="Vitórias, empates e derrotas">V–E–D</abbr>, <abbr title="Gols feitos">GP</abbr>,
                <abbr title="Gols sofridos">GC</abbr>, <abbr title="Aproveitamento">Aprov.</abbr>,
              ])}
              <tbody>
                {linhaDeDesempenho('Em casa', desempenho(jogos.filter((j) => j.mando === 'casa')))}
                {linhaDeDesempenho('Fora', desempenho(jogos.filter((j) => j.mando === 'fora')))}
                {porCompeticao(jogos).map((c) => linhaDeDesempenho(c.nome, c.numeros))}
              </tbody>
            </table>
          </Assunto>
          {liga && (
            <Assunto titulo="Contra a liga">
              <table className="quadro" aria-label="Contra a liga">
                {cabeca(false, ['Por jogo', 'Tenerife', 'Média da liga', 'Colocação'])}
                <tbody>
                  {([['Gols feitos por jogo', liga.ataque], ['Gols sofridos por jogo', liga.defesa]] as const).map(([nome, n]) => (
                    <tr key={nome}>
                      <th scope="row">{nome}</th>
                      <td><strong>{umaCasa(n.media)}</strong></td><td>{umaCasa(n.daLiga)}</td><td>{n.posicao}º de {liga.clubes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="nota-de-rodape">Pela classificação do save de {diaEMes(tabela.data)}. Na defesa, o 1º é quem sofre menos.</p>
            </Assunto>
          )}
          {comFicha && <PorPosicao dados={dados} jogos={jogos} parcial={atuacoesParciais} />}
          {comFicha && <PorIdade dados={dados} jogos={jogos} parcial={atuacoesParciais} />}
        </div>
        <div>
          {comFicha && <Participacao dados={dados} jogos={jogos} parcial={atuacoesParciais} />}
          {comFicha && <MaisUsados dados={dados} jogos={jogos} parcial={atuacoesParciais} />}
        </div>
      </div>
      <p className="nota-de-rodape">
        A nota média é a de quem jogou, jogo a jogo. O jogo não grava no save a posse de bola nem as finalizações, por isso elas não aparecem aqui.
      </p>
    </>
  )
}

interface PropriedadesDaDivisao { dados: Dados; jogos: Jogado[]; /** Pode faltar o que alguém fez. */ parcial: boolean }

function Participacao({ dados, jogos, parcial }: PropriedadesDaDivisao) {
  // Só os jogos em que o save disse quem jogou: nos outros, ninguém poderia ter participado.
  const comAtuacoes = jogos.filter((j) => j.atuacoes.length > 0)
  const gols = desempenho(comAtuacoes).golsPro
  const quem = [...numerosPorJogador(comAtuacoes)].filter(([, n]) => n.participacoes > 0)
    .sort(([, a], [, b]) => b.participacoes - a.participacoes || b.gols - a.gols)
  // As barras comparam os jogadores entre si: a mais comprida é a de quem mais participou.
  const maior = quem[0]?.[1].participacoes ?? 1
  const semAutor = Math.max(0, gols - quem.reduce((soma, [, n]) => soma + n.gols, 0))
  return (
    <Assunto titulo="De quem saem os gols">
      {gols === 0 ? (
        <p>{desempenho(jogos).golsPro > 0 ? 'O save não trouxe quem fez os gols destes jogos.' : 'O time ainda não marcou nestes jogos.'}</p>
      ) : (
        <table className="quadro participacao" aria-label="Participação nos gols">
          {cabeca(parcial, ['Jogador', 'Gols', <abbr title="Assistências">Assist.</abbr>, 'Participou de'])}
          <tbody>
            {quem.map(([chave, n]) => {
              const parte = Math.min(1, n.participacoes / gols)
              return (
                <tr key={chave}>
                  <th scope="row"><NomeDoJogador dados={dados} chave={chave} jogadorId={n.jogadorId} /></th>
                  <td>{n.gols}</td><td>{n.assistencias}</td>
                  <td className="com-barra"><span>{porcento(parte)}</span><i aria-hidden="true" style={{ inlineSize: `${(n.participacoes / maior) * 72}px` }} /></td>
                </tr>
              )
            })}
            {semAutor > 0 && <tr><th scope="row">{parcial ? 'Autor não informado' : 'Sem autor no save'}</th><td>{semAutor}</td><td /><td /></tr>}
          </tbody>
        </table>
      )}
      {gols > 0 && <p className="nota-de-rodape">Parte dos {plural(gols, 'gol', 'gols')} do time{comAtuacoes.length < jogos.length && ', só nos jogos em que o save diz quem jogou,'} com gol ou assistência do jogador. Um gol pode contar para dois.</p>}
    </Assunto>
  )
}

function MaisUsados({ dados, jogos, parcial }: PropriedadesDaDivisao) {
  const onze = [...numerosPorJogador(jogos)].filter(([, n]) => n.minutos !== null)
    .sort(([, a], [, b]) => b.minutos! - a.minutos! || b.jogos - a.jogos).slice(0, MAIS_USADOS)
  return (
    <Assunto titulo="Quem mais joga">
      <table className="quadro" aria-label="Quem mais joga">
        {cabeca(parcial, ['Jogador', 'Posição', 'Jogos', 'Minutos'], ['Posição'])}
        <tbody>
          {onze.map(([chave, n]) => {
            const posicao = dados.atletas.get(chave)?.posicao
            return (
              <tr key={chave}>
                <th scope="row"><NomeDoJogador dados={dados} chave={chave} jogadorId={n.jogadorId} /></th>
                <td><Valor>{posicao ? POSICAO[posicao].sigla : null}</Valor></td><td>{n.jogos}</td><td><Parcial se={n.faltamMinutos}>{comPonto(n.minutos!)}</Parcial></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="nota-de-rodape">Os onze com mais minutos: o save não diz quem começou jogando.</p>
    </Assunto>
  )
}

const Minutos = ({ minutos, faltamMinutos }: Pick<Parte, 'minutos' | 'faltamMinutos'>) =>
  minutos === null ? <Valor>{null}</Valor> : <Parcial se={faltamMinutos}>{comPonto(minutos)}</Parcial>

function PorPosicao({ dados, jogos, parcial }: PropriedadesDaDivisao) {
  return (
    <Assunto titulo="Por posição">
      <table className="quadro" aria-label="Por posição">
        {cabeca(parcial, ['Posição na ficha', 'Jogadores', 'Minutos', 'Gols', 'Nota'])}
        <tbody>
          {divisaoPorPosicao(jogos, dados.atletas).map((p) => (
            <tr key={p.posicao}>
              <th scope="row">{p.posicao ? POSICAO[p.posicao].nome : 'Não informada'}</th>
              <td>{p.jogadores}</td><td><Minutos {...p} /></td><td>{p.gols}</td>
              <td><strong><Valor>{p.nota === null ? null : umaCasa(p.nota)}</Valor></strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Assunto>
  )
}

function PorIdade({ dados, jogos, parcial }: PropriedadesDaDivisao) {
  const faixas = divisaoPorIdade(jogos, dados.atletas)
  const faltamMinutos = faixas.some((f) => f.faltamMinutos)
  const total = faixas.reduce((soma, f) => soma + (f.minutos ?? 0), 0)
  return (
    <Assunto titulo="Por idade">
      <table className="quadro" aria-label="Por idade">
        {cabeca(parcial, ['Idade no dia do jogo', 'Jogadores', 'Minutos', 'Dos minutos', 'Gols'])}
        <tbody>
          {faixas.map((f) => (
            <tr key={f.faixa}>
              <th scope="row">{FAIXAS[f.faixa]}</th>
              <td>{f.jogadores}</td><td><Minutos {...f} /></td>
              <td>{f.minutos === null || total === 0 ? <Valor>{null}</Valor> : <Parcial se={faltamMinutos}>{porcento(f.minutos / total)}</Parcial>}</td><td>{f.gols}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {faltamMinutos && <p className="nota-de-rodape">Faltam os minutos de alguns jogos.</p>}
    </Assunto>
  )
}
