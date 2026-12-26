// A página de um jogo: o que o save trouxe e, à parte, o que o usuário anotou.
import { useCallback, useState, type ReactNode } from 'react'
import type { Partida } from '../../dados/modelos'
import { apagarJogo } from '../../dados/temporadas'
import { comMaiuscula, diaPorExtenso } from '../../dominio/datas'
import { jaJogada } from '../../dominio/mar'
import { SLIDERS_LIGADOS } from '../../estrutura/recursos'
import { Botao, BotaoLink } from '../../ui/Botao'
import { Campo } from '../../ui/Campo'
import { Painel } from '../../ui/Painel'
import { Rotulo } from '../../ui/Rotulo'
import { Valor } from '../../ui/Valor'
import { nomeCurto, dadosDe, umaCasa } from '../elenco/dadosElenco'
import { autoresDosGols } from '../hoje/dadosHoje'
import { Placar } from '../hoje/Placar'
import type { DadosDaTemporada } from './dadosTemporada'
import { nomeDoJogo, numerosDasRodadas } from './Jogos'
import { RegistrarJogo } from './Registrar'

export function Jogo({ jogo, dados }: { jogo: Partida; dados: DadosDaTemporada }) {
  const [registrando, setRegistrando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  const fechar = useCallback(() => setRegistrando(false), [])
  const temporada = dados.temporadas.find((t) => t.id === jogo.temporadaId)
  const numeros = numerosDasRodadas(dados, jogo.temporadaId)
  const encerrada = temporada?.encerrada ?? false
  const jogado = jaJogada(jogo)
  const doSave = jogo.chaveSave !== null
  const autores = jogado && autoresDosGols(jogo, dados.nomes)
  const nomeDe = (id: number, chave?: string) => (chave && dados.nomes.get(chave)) || `Jogador ${id}`
  const slider = SLIDERS_LIGADOS && dados.sliders.find((s) => s.id === jogo.sliderVersaoId)

  const competicao = jogo.tipo === 'liga'
    ? [jogo.competicao, jogado ? nomeDoJogo(jogo, numeros)?.toLowerCase() : jogo.rodada && `rodada ${jogo.rodada}`]
    : [nomeDoJogo(jogo, numeros)]
  const quando = [jogo.data ? diaPorExtenso(jogo.data) : 'sem data', jogo.mando === 'casa' ? 'em casa' : 'fora', ...competicao]
    .filter(Boolean).join(', ')

  async function apagar() {
    try {
      await apagarJogo(jogo.id)
      window.location.hash = '#/temporada'
    } catch (erro) {
      setFalha(`O jogo não foi apagado. ${(erro as Error).message}`)
    }
  }

  return (
    <>
      <header className="jogo-topo sobre-azul">
        <a href={`#/temporada?ano=${temporada?.inicio.slice(0, 4) ?? ''}`}>Voltar à Temporada</a>
        <h1 className="so-leitor" tabIndex={-1}>
          {jogado ? `Tenerife ${jogo.golsPro} a ${jogo.golsContra} ${jogo.adversario}` : `Tenerife e ${jogo.adversario}`}
        </h1>
        <p className="hoje-quando">{comMaiuscula(quando)}</p>
        {jogado ? <Placar jogo={jogo} /> : (
          <div className="placar"><p><span>Tenerife</span></p><p className="placar-outro"><span>{jogo.adversario}</span></p></div>
        )}
        {autores && <p className="hoje-gols">{autores}</p>}
        {!encerrada && (
          <div className="acoes">
            <Botao tipo="principal" onClick={() => setRegistrando(true)}>
              {!jogado ? 'Pôr o placar' : doSave ? 'Completar jogo' : 'Corrigir jogo'}
            </Botao>
            {!doSave && <Botao onClick={() => setConfirmando(true)}>Apagar jogo</Botao>}
          </div>
        )}
        {confirmando && (
          <div className="jogo-apagar" role="alert">
            <p>Apagar Tenerife x {jogo.adversario} e o que a História conta dele? Não dá para voltar atrás.</p>
            <div className="acoes">
              <Botao onClick={() => void apagar()}>Apagar este jogo</Botao>
              <Botao tipo="principal" autoFocus onClick={() => setConfirmando(false)}>Manter jogo</Botao>
            </div>
          </div>
        )}
        {falha && <p role="alert">{falha}</p>}
      </header>

      <div className="jogo-corpo">
        {doSave && <Atuacoes jogo={jogo} nomeDe={nomeDe} />}
        <section className="jogo-anotado">
          <h2>Suas anotações</h2>
          <Rotulo natureza="jogo" entrada="manual" />
          <Anotacoes jogo={jogo} nomeDe={nomeDe} slider={slider ? slider.nome : undefined} />
        </section>
        {jogo.escalacao && (
          <section className="jogo-escalacao">
            <h2>Escalação</h2>
            <div className="jogo-campo sobre-azul">
              <Campo
                formacao={jogo.escalacao.formacao}
                conteudo={({ chave }) => {
                  const id = jogo.escalacao!.titulares[chave] ?? null
                  if (id === null) return 'Ninguém'
                  const quem = jogo.escalacao!.jogadorChaves?.[chave]
                  const jogador = dados.jogadores.find((j) => (quem ? j.id === quem : j.jogadorId === id))
                  return jogador ? nomeCurto(dadosDe(jogador)) : nomeDe(id)
                }}
              />
            </div>
          </section>
        )}
      </div>
      {registrando && (
        <Painel titulo={!jogado ? 'Pôr o placar' : doSave ? 'Completar jogo' : 'Corrigir jogo'} aoFechar={fechar}>
          <RegistrarJogo partidaId={jogo.id} aoFechar={fechar} />
        </Painel>
      )}
    </>
  )
}

function Atuacoes({ jogo, nomeDe }: { jogo: Partida; nomeDe: (id: number, chave?: string) => string }) {
  const atuacoes = [...jogo.atuacoes].sort((a, b) => (b.nota ?? -1) - (a.nota ?? -1) || (b.minutos ?? 0) - (a.minutos ?? 0))
  return (
    <section className="jogo-atuacoes">
      <h2>Quem jogou</h2>
      <Rotulo natureza="jogo" entrada="importada" />
      {atuacoes.length === 0 ? <p>O save trouxe só o placar deste jogo.</p> : (
        <table className="classificacao">
          <caption className="so-leitor">Atuações dos jogadores do Tenerife</caption>
          <thead>
            <tr>
              <th scope="col">Jogador</th>
              <th scope="col"><abbr title="Minutos">Min.</abbr></th>
              <th scope="col">Gols</th>
              <th scope="col"><abbr title="Assistências">Assist.</abbr></th>
              <th scope="col">Nota</th>
            </tr>
          </thead>
          <tbody>
            {atuacoes.map((a) => (
              <tr key={a.jogadorChave}>
                <th scope="row"><a href={`#/elenco/${a.jogadorChave}`}>{nomeDe(a.jogadorId, a.jogadorChave)}</a></th>
                <td><Valor>{a.minutos}</Valor></td>
                <td>{a.gols > 0 ? <strong>{a.gols}</strong> : 0}</td>
                <td>{a.assistencias > 0 ? <strong>{a.assistencias}</strong> : 0}</td>
                <td className="nota-do-jogo"><Valor>{a.nota === null ? null : a.notaExata ? umaCasa(a.nota) : `${Math.round(a.nota)}*`}</Valor></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!jogo.atuacoesCompletas && atuacoes.length > 0 && (
        <p className="temporada-nota">Parcial: pode faltar alguém ou algum gol, como um gol contra a favor do Tenerife.</p>
      )}
      {atuacoes.some((a) => a.nota !== null && !a.notaExata) && <p className="temporada-nota">* O save só guarda a nota arredondada dos jogos mais antigos.</p>}
    </section>
  )
}

function Anotacoes({ jogo, nomeDe, slider }: { jogo: Partida; nomeDe: (id: number, chave?: string) => string; slider?: string }) {
  const assistidos = jogo.atuacoes.length > 0 ? [] : jogo.gols.filter((g) => g.assistenciaId !== null)
  const itens: [string, ReactNode][] = []
  if (jogo.observacao) itens.push(['Observação', <span className="jogo-observacao">{jogo.observacao}</span>])
  if (assistidos.length > 0) {
    itens.push(['Assistências', assistidos.map((g) => `${nomeDe(g.assistenciaId!, g.assistenciaChave)}, no gol de ${nomeDe(g.jogadorId, g.jogadorChave)}`).join('; ')])
  }
  if (jogo.cartoes.length > 0) {
    itens.push(['Cartões', jogo.cartoes.map((c) => `${nomeDe(c.jogadorId, c.jogadorChave)}, ${c.cor}${c.minuto === null ? '' : ` aos ${c.minuto}'`}`).join('; ')])
  }
  if (jogo.lesoes.length > 0) {
    itens.push(['Lesões', jogo.lesoes.map((l) => `${nomeDe(l.jogadorId, l.jogadorChave)}${l.descricao ? `, ${l.descricao}` : ''}`).join('; ')])
  }
  if (slider) itens.push(['Sliders', slider])
  if (itens.length === 0) return <p>Nada anotado. Cabem aqui cartões, lesões, escalação e o que você quiser lembrar.</p>
  return <dl>{itens.map(([nome, valor]) => <div key={nome}><dt>{nome}</dt><dd>{valor}</dd></div>)}</dl>
}

export const JogoNaoEncontrado = () => (
  <div className="pagina-corpo">
    <h1 tabIndex={-1} className="temporada-sumiu">Jogo não encontrado</h1>
    <p>Ele pode ter sido apagado ou trocado por uma importação.</p>
    <BotaoLink href="#/temporada">Ver a temporada</BotaoLink>
  </div>
)
