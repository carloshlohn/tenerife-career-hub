// A tabela do elenco: tudo o que o save conta de cada jogador, e os destaques no topo da página.
import { useMemo, useState, type ReactNode } from 'react'
import type { Posicao } from '../../contrato/arquivoSave'
import { totaisParciais } from '../../dominio/estatisticas'
import { destaques, numerosPorJogador, type Destaque, type NumerosDoJogador } from '../../dominio/estatisticasDoTime'
import { POSICAO } from '../../dominio/formacoes'
import { TENERIFE } from '../../dominio/temporada'
import { Tabela, type Coluna } from '../../ui/Tabela'
import { NAO_INFORMADO } from '../../ui/Valor'
import { fontesDosTotais, umaCasa } from '../elenco/dadosElenco'
import { useJanela } from '../elenco/useJanela'
import {
  comPonto, duasCasas, nomePor, plural, SETORES, setorDe, type Dados, type Selecao, type Setor,
} from './dadosEstatisticas'
import { NomeDoJogador, Parcial } from './partes'

interface Propriedades { dados: Dados; selecao: Selecao }

export function DestaquesDoElenco({ dados, selecao }: Propriedades) {
  const d = destaques(selecao.jogos)
  const ids = new Map(selecao.jogos.flatMap((j) => j.atuacoes.map((a) => [a.jogadorChave, a.jogadorId])))
  const semMelhorNota = d.temNotas ? `ninguém jogou ${d.minimoDeJogos} vezes` : NAO_INFORMADO
  const item = (nome: string, destaque: Destaque | null, detalhe: (valor: number) => string, falta: string) => {
    const [primeiro, ...outros] = destaque?.chaves ?? []
    return (
      <div key={nome}>
        <dt>{nome}</dt>
        {primeiro === undefined ? <dd className="estatisticas-falta"><Parcial se={selecao.atuacoesParciais}>{falta}</Parcial></dd> : (
          <>
            <dd><NomeDoJogador dados={dados} chave={primeiro} jogadorId={ids.get(primeiro)!} /></dd>
            <dd className="estatisticas-detalhe">
              <Parcial se={selecao.atuacoesParciais}>
                {detalhe(destaque!.valor)}
                {outros.length > 0 && (outros.length === 1
                  ? <>, como <NomeDoJogador dados={dados} chave={outros[0]!} jogadorId={ids.get(outros[0]!)!} /></>
                  : `, como outros ${outros.length}`)}
              </Parcial>
            </dd>
          </>
        )}
      </div>
    )
  }
  return (
    <dl className="estatisticas-destaques">
      {item('Artilheiro', d.artilheiros, (v) => plural(v, 'gol', 'gols'), 'nenhum gol')}
      {item('Garçom', d.garcons, (v) => plural(v, 'assistência', 'assistências'), 'nenhuma assistência')}
      {item('Maior nota média', d.melhorNota, (v) => `${umaCasa(v)}, mínimo de ${plural(d.minimoDeJogos, 'jogo', 'jogos')}`, semMelhorNota)}
      {item('Mais minutos', d.maisMinutos, (v) => plural(v, 'minuto', 'minutos').replace(String(v), comPonto(v)), NAO_INFORMADO)}
    </dl>
  )
}

interface Linha {
  chave: string
  nome: string
  saiu: boolean
  posicao: Posicao | null
  /** `null`: não entrou em campo, ou não se sabe. */
  numeros: NumerosDoJogador | null
  /** Pode faltar algum jogo dele. */
  parcial: boolean
}

const defende = ({ posicao }: Linha) => posicao !== null && ['goleiro', 'defesa'].includes(setorDe(posicao))
const traco = (motivo: string) => <><span className="ausente" aria-hidden="true">–</span><span className="so-leitor">{motivo}</span></>
const semNumeros = (l: Linha) => (l.numeros ? undefined : traco(l.parcial ? NAO_INFORMADO : 'não jogou'))

const numero = (
  chave: string, titulo: string, largura: number, valor: (n: NumerosDoJogador) => number | null,
  celula?: (n: NumerosDoJogador) => ReactNode,
  /** A coluna que depende dos minutos também fica parcial quando falta algum. */
  usaMinutos = false,
): Coluna<Linha> => ({
  chave, titulo, largura, numerica: true, valor: (l) => l.numeros && valor(l.numeros), ausente: semNumeros,
  celula: (l) => <Parcial se={l.parcial || (usaMinutos && l.numeros!.faltamMinutos)}>{(celula ?? valor)(l.numeros!)}</Parcial>,
})

const COLUNAS: Coluna<Linha>[] = [
  { chave: 'nome', titulo: 'Jogador', largura: 150, valor: (l) => l.nome, celula: (l) => (l.saiu ? <>{l.nome} <span className="parcial">saiu</span></> : l.nome) },
  { chave: 'posicao', titulo: 'Posição', largura: 80, valor: (l) => l.posicao && POSICAO[l.posicao].sigla },
  {
    chave: 'jogos', titulo: 'Jogos', largura: 96, numerica: true, valor: (l) => l.numeros?.jogos ?? null,
    celula: (l) => <Parcial se={l.parcial}>{l.numeros!.jogos}</Parcial>,
    ausente: (l) => (l.parcial ? undefined : <span className="ausente">não jogou</span>),
  },
  numero('minutos', 'Minutos', 92, (n) => n.minutos, (n) => comPonto(n.minutos!), true),
  numero('gols', 'Gols', 66, (n) => n.gols),
  numero('assistencias', 'Assist.', 74, (n) => n.assistencias),
  numero('participacoes', 'G+A', 66, (n) => n.participacoes),
  numero('porNoventa', 'G+A/90', 82, (n) => n.porNoventa, (n) => duasCasas(n.porNoventa!), true),
  { ...numero('nota', 'Nota', 76, (n) => n.nota, (n) => umaCasa(n.nota!)), destaque: true },
  numero('melhorNota', 'Melhor nota', 108, (n) => n.melhorNota, (n) => (n.melhorNotaExata ? umaCasa(n.melhorNota!) : `${n.melhorNota}*`)),
  {
    chave: 'semSofrerGol', titulo: 'Sem sofrer gol', largura: 124, numerica: true,
    valor: (l) => (l.numeros && defende(l) ? l.numeros.semSofrerGol : null),
    celula: (l) => <Parcial se={l.parcial}>{l.numeros!.semSofrerGol}</Parcial>,
    ausente: (l) => semNumeros(l) ?? traco('não se aplica'),
  },
]
/** No telefone, sem a posição, que está no filtro e na ficha: os gols já aparecem sem rolar para o lado. */
const LARGURAS_ESTREITAS: Record<string, number> = { nome: 122, jogos: 80, minutos: 84, gols: 58 }
const COLUNAS_ESTREITAS = COLUNAS.filter((c) => c.chave !== 'posicao')
  .map((c) => ({ ...c, largura: LARGURAS_ESTREITAS[c.chave] ?? c.largura }))
const semJogo = (l: Linha) => l.numeros === null
const abrir = (l: Linha) => { window.location.hash = `#/elenco/${l.chave}` }

export function Jogadores({ dados, selecao }: Propriedades) {
  const [escolha, setEscolha] = useState('')
  const estreita = useJanela('(max-width: 639.98px)')
  const linhas = useMemo((): Linha[] => {
    const { jogos, filtro, temporadaId } = selecao
    const numeros = numerosPorJogador(jogos)
    const registros = new Map(dados.jogadores.map((j) => [j.id, j]))
    // De uma temporada passada, o elenco é quem tem foto dela; da atual, quem está no clube.
    const elenco = temporadaId === dados.temporadaId
      ? dados.jogadores.filter((j) => j.noElenco).map((j) => j.id)
      : dados.fotos.filter((f) => f.temporadaId === temporadaId && f.jogador.clubeId === TENERIFE).map((f) => f.jogadorChave)
    const fontes = fontesDosTotais(dados, temporadaId)
    const semAtuacoes = jogos.some((j) => j.atuacoes.length === 0)
    return [...new Set([...elenco, ...numeros.keys()])].map((chave) => {
      const registro = registros.get(chave)
      const dele = numeros.get(chave) ?? null
      const jogadorId = registro?.jogadorId ?? dele?.jogadorId ?? Number(chave.split(':')[0])
      const parciais = totaisParciais({ jogadorId, jogadorChave: chave }, fontes)
      return {
        chave, nome: nomePor(dados, chave, jogadorId), saiu: !registro?.noElenco, posicao: registro?.jogador.posicoes[0] ?? null, numeros: dele,
        parcial: semAtuacoes || (filtro !== 'amistosos' && parciais.oficiais) || (filtro !== 'oficiais' && parciais.amistosos),
      }
    })
  }, [dados, selecao.temporadaId, selecao.filtro])

  const visiveis = useMemo(
    () => (escolha === '' ? linhas : linhas.filter((l) => l.posicao !== null && (setorDe(l.posicao) === escolha || l.posicao === escolha))),
    [linhas, escolha],
  )
  const posicoes = [...new Set(linhas.flatMap((l) => l.posicao ?? []))].sort((a, b) => POSICAO[a].nome.localeCompare(POSICAO[b].nome, 'pt-BR'))
  const jogaram = linhas.filter((l) => l.numeros)

  return (
    <section aria-labelledby="numeros-dos-jogadores">
      <div className="estatisticas-cabeca">
        <h2 id="numeros-dos-jogadores">Elenco</h2>
        <p className="ausente">
          <Parcial se={selecao.atuacoesParciais}>
            {`${plural(jogaram.length, 'jogador usado', 'jogadores usados')} em ${plural(selecao.jogos.length, 'jogo', 'jogos')}`}
          </Parcial>
        </p>
        <label className="ao-fim">
          Posição{' '}
          <select className="controle" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
            <option value="">Todas</option>
            <optgroup label="Setor">
              {(Object.keys(SETORES) as Setor[]).map((s) => <option key={s} value={s}>{SETORES[s]}</option>)}
            </optgroup>
            <optgroup label="Posição na ficha">
              {posicoes.map((p) => <option key={p} value={p}>{POSICAO[p].nome}</option>)}
            </optgroup>
          </select>
        </label>
      </div>
      <Tabela
        legenda="Números dos jogadores"
        colunas={estreita ? COLUNAS_ESTREITAS : COLUNAS}
        linhas={visiveis}
        idLinha={(l) => l.chave}
        ordem={{ chave: 'minutos', sentido: 'decrescente' }}
        porUltimo={semJogo}
        aoAbrir={abrir}
        vazio={<p>Ninguém desta posição no elenco.</p>}
      />
      <p className="nota-de-rodape">
        G+A: gols e assistências somados; G+A/90, a cada 90 minutos em campo. Sem sofrer gol: jogos de goleiros e defensores.
        {linhas.some((l) => l.numeros?.faltamMinutos) && ' G+A/90 conta só os jogos com os minutos no save; G+A, todos.'}
        {linhas.some((l) => l.numeros && !l.numeros.melhorNotaExata) && ' * O save só guarda a nota arredondada dos jogos mais antigos.'}
        {linhas.some((l) => l.numeros?.notaArredondada) && ' A média usa a nota arredondada nesses jogos.'}
        {linhas.some((l) => l.parcial) && ' Parcial: há jogos que o save não mostrou por completo.'}
      </p>
    </section>
  )
}
