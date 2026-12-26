// Os números do time: resultados, gols, de quem eles saem e quem joga. Só o que o save traz.
import type { ReactNode } from 'react'
import {
  comparadoALiga, desempenho, divisaoPorIdade, divisaoPorPosicao, mediaDoTime, melhorEPior, numerosPorJogador, porCompeticao,
  sequenciaAtual, type Desempenho, type Faixa, type Sequencia,
} from '../../dominio/estatisticasDoTime'
import { diaEMes } from '../../dominio/datas'
import { POSICAO } from '../../dominio/formacoes'
import { NOME_DO_RESULTADO, resultadoDe, type Jogado } from '../../dominio/mar'
import { posicaoNaLiga } from '../../dominio/temporada'
import { Assunto } from '../../estrutura/Pagina'
import { Valor } from '../../ui/Valor'
import { umaCasa } from '../elenco/dadosElenco'
import { comPonto, nomePor, plural, porcento, temAtuacoes, type Dados, type Selecao } from './dadosEstatisticas'
import { GraficoJogos } from './GraficoJogos'

interface Propriedades { dados: Dados; selecao: Selecao }

const placar = (d: Pick<Desempenho, 'vitorias' | 'empates' | 'derrotas'>) => `${d.vitorias}–${d.empates}–${d.derrotas}`

export function DestaquesDoTime({ selecao: { jogos } }: Propriedades) {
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
  return <dl className="estatisticas-numeros">{itens.map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd>{valor}</dd></div>)}</dl>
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

const cabeca = (...nomes: ReactNode[]) => <thead><tr>{nomes.map((n, i) => <th key={i} scope="col">{n}</th>)}</tr></thead>
const linkDoJogo = (j: Jogado) => (
  <a href={`#/temporada/jogo/${j.id}`}>{j.golsPro} a {j.golsContra} contra {j.adversario}</a>
)

export function Time({ dados, selecao }: Propriedades) {
  const { jogos, filtro, temporada } = selecao
  const geral = desempenho(jogos)
  const { vitoria, derrota } = melhorEPior(jogos)
  const sequencia = sequenciaAtual(jogos)
  const ultimos = jogos.slice(-ULTIMOS)
  const tabela = temporada && filtro !== 'amistosos' ? posicaoNaLiga(dados.classificacoes, temporada).tabela : null
  const liga = tabela && comparadoALiga(tabela.linhas)
  const comFicha = temAtuacoes(jogos)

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
          <dl className="estatisticas-lista">
            {sequencia && <div><dt>Sequência atual</dt><dd>{textoDaSequencia(sequencia)}</dd></div>}
            <div><dt>Maior vitória</dt><dd>{vitoria ? linkDoJogo(vitoria) : 'nenhuma vitória'}</dd></div>
            <div><dt>Pior derrota</dt><dd>{derrota ? linkDoJogo(derrota) : 'nenhuma derrota'}</dd></div>
            <div><dt>Sem sofrer gol</dt><dd>{plural(geral.semSofrer, 'jogo', 'jogos')}</dd></div>
            <div><dt>Sem marcar</dt><dd>{plural(geral.semMarcar, 'jogo', 'jogos')}</dd></div>
          </dl>
        </Assunto>
      </div>

      <div className="estatisticas-duas">
        <div>
          <Assunto titulo="Desempenho">
            <table className="quadro" aria-label="Desempenho">
              {cabeca('Onde', 'Jogos', <abbr title="Vitórias, empates e derrotas">V–E–D</abbr>, <abbr title="Gols feitos">GP</abbr>, <abbr title="Gols sofridos">GC</abbr>, <abbr title="Aproveitamento">Aprov.</abbr>)}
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
                {cabeca('Por jogo', 'Tenerife', 'Média da liga', 'Colocação')}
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
          {comFicha && <PorPosicao dados={dados} jogos={jogos} />}
          {comFicha && <PorIdade dados={dados} jogos={jogos} />}
        </div>
        <div>
          {comFicha && <Participacao dados={dados} jogos={jogos} />}
          {comFicha && <MaisUsados dados={dados} jogos={jogos} />}
        </div>
      </div>
      <p className="nota-de-rodape">
        A nota média é a de quem jogou, jogo a jogo. O jogo não grava no save a posse de bola nem as finalizações, por isso elas não aparecem aqui.
      </p>
    </>
  )
}

interface PropriedadesDaDivisao { dados: Dados; jogos: Jogado[] }

const linkDoJogador = (dados: Dados, chave: string, id: number) => <a href={`#/elenco/${chave}`}>{nomePor(dados, chave, id)}</a>

function Participacao({ dados, jogos }: PropriedadesDaDivisao) {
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
      {gols === 0 ? <p>O time ainda não marcou nestes jogos.</p> : (
        <table className="quadro participacao" aria-label="Participação nos gols">
          {cabeca('Jogador', 'Gols', <abbr title="Assistências">Assist.</abbr>, 'Participou de')}
          <tbody>
            {quem.map(([chave, n]) => {
              const parte = Math.min(1, n.participacoes / gols)
              return (
                <tr key={chave}>
                  <th scope="row">{linkDoJogador(dados, chave, n.jogadorId)}</th>
                  <td>{n.gols}</td><td>{n.assistencias}</td>
                  <td className="com-barra"><span>{porcento(parte)}</span><i aria-hidden="true" style={{ inlineSize: `${(n.participacoes / maior) * 72}px` }} /></td>
                </tr>
              )
            })}
            {semAutor > 0 && <tr><th scope="row">Sem autor no save</th><td>{semAutor}</td><td /><td /></tr>}
          </tbody>
        </table>
      )}
      {gols > 0 && <p className="nota-de-rodape">Parte dos {plural(gols, 'gol', 'gols')} do time com gol ou assistência do jogador. Um gol pode contar para dois.</p>}
    </Assunto>
  )
}

function MaisUsados({ dados, jogos }: PropriedadesDaDivisao) {
  const onze = [...numerosPorJogador(jogos)].filter(([, n]) => n.minutos !== null)
    .sort(([, a], [, b]) => b.minutos! - a.minutos! || b.jogos - a.jogos).slice(0, MAIS_USADOS)
  return (
    <Assunto titulo="Quem mais joga">
      <table className="quadro" aria-label="Quem mais joga">
        {cabeca('Jogador', 'Posição', 'Jogos', 'Minutos')}
        <tbody>
          {onze.map(([chave, n]) => {
            const posicao = dados.atletas.get(chave)?.posicao
            return (
              <tr key={chave}>
                <th scope="row">{linkDoJogador(dados, chave, n.jogadorId)}</th>
                <td><Valor>{posicao ? POSICAO[posicao].sigla : null}</Valor></td><td>{n.jogos}</td><td>{comPonto(n.minutos!)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="nota-de-rodape">Os onze com mais minutos: o save não diz quem começou jogando.</p>
    </Assunto>
  )
}

function PorPosicao({ dados, jogos }: PropriedadesDaDivisao) {
  return (
    <Assunto titulo="Por posição">
      <table className="quadro" aria-label="Por posição">
        {cabeca('Posição na ficha', 'Jogadores', 'Minutos', 'Gols', 'Nota')}
        <tbody>
          {divisaoPorPosicao(jogos, dados.atletas).map((p) => (
            <tr key={p.posicao}>
              <th scope="row">{p.posicao ? POSICAO[p.posicao].nome : 'Não informada'}</th>
              <td>{p.jogadores}</td><td><Valor>{p.minutos === null ? null : comPonto(p.minutos)}</Valor></td><td>{p.gols}</td>
              <td><strong><Valor>{p.nota === null ? null : umaCasa(p.nota)}</Valor></strong></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Assunto>
  )
}

function PorIdade({ dados, jogos }: PropriedadesDaDivisao) {
  const faixas = divisaoPorIdade(jogos, dados.atletas)
  const total = faixas.reduce((soma, f) => soma + (f.minutos ?? 0), 0)
  return (
    <Assunto titulo="Por idade">
      <table className="quadro" aria-label="Por idade">
        {cabeca('Idade no dia do jogo', 'Jogadores', 'Minutos', 'Dos minutos', 'Gols')}
        <tbody>
          {faixas.map((f) => (
            <tr key={f.faixa}>
              <th scope="row">{FAIXAS[f.faixa]}</th>
              <td>{f.jogadores}</td><td><Valor>{f.minutos === null ? null : comPonto(f.minutos)}</Valor></td>
              <td><Valor>{f.minutos === null || total === 0 ? null : porcento(f.minutos / total)}</Valor></td><td>{f.gols}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {faixas.some((f) => f.faltamMinutos) && <p className="nota-de-rodape">Faltam os minutos de alguns jogos.</p>}
    </Assunto>
  )
}
