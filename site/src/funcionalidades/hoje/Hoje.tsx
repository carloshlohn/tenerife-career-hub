import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Partida } from '../../dados/modelos'
import { useRepo } from '../../dados/useRepo'
import { ehClassico } from '../../dominio/adversario'
import { comMaiuscula, diaEMes, diaPorExtenso } from '../../dominio/datas'
import { rodadasQueFaltam, type Jogado } from '../../dominio/mar'
import { Vazio } from '../../estrutura/Pagina'
import { Botao, BotaoLink } from '../../ui/Botao'
import { formatarDinheiro, formatarDinheiroCurto } from '../../ui/dinheiro'
import { LinhaDoMar } from '../../ui/LinhaDoMar'
import { Backup, LembreteBackup } from './Backup'
import { autoresDosGols, carregarHoje, type DadosDeHoje, type Subida } from './dadosHoje'
import './Hoje.css'
import { Importar } from './Importar'
import { JogoAberto } from './JogoAberto'
import { Opcoes } from './Opcoes'
import { Placar } from './Placar'

const MAXIMO_DE_PENDENCIAS = 3
const SEM_JOGOS: Jogado[] = []

const ondeEQuando = (jogo: Jogado) =>
  comMaiuscula(
    [
      jogo.data && diaPorExtenso(jogo.data),
      jogo.mando === 'casa' ? 'em casa' : 'fora',
      jogo.tipo === 'liga' ? null : jogo.tipo === 'amistoso' ? 'amistoso' : jogo.competicao,
    ].filter(Boolean).join(', '),
  )

function Numeros({ dados }: { dados: DadosDeHoje }) {
  const { posicao, pontos, verba, moeda, jogadores } = dados
  const comecou = dados.ultimo !== null || posicao !== null || dados.semPlacar > 0
  const itens: [string, ReactNode][] = comecou
    ? [['Posição', posicao === null ? null : `${posicao}º`], ['Pontos', pontos]]
    : [['Jogadores', jogadores]]
  itens.push([
    dados.verbaEstimada ? 'Verba estimada' : 'Verba',
    verba === null ? null : <span title={formatarDinheiro(verba, moeda)}>{formatarDinheiroCurto(verba, moeda)}</span>,
  ])
  return (
    <div className="hoje-numeros">
      <dl>
        {itens.map(([nome, valor]) => (
          <div key={nome}>
            <dt>{nome}</dt>
            <dd>{valor ?? <span className="hoje-falta">não informado</span>}</dd>
          </div>
        ))}
      </dl>
      {dados.verbaEstimada && <p>{dados.verbaEstimada}</p>}
      {dados.pontosDosRegistros && <p>Pontos só dos jogos registrados.</p>}
      {dados.tabelaDe && <p>Tabela de {diaEMes(dados.tabelaDe)}. Importe o save para atualizar.</p>}
    </div>
  )
}

/** Sem jogos, o topo anuncia a temporada na mesma letra do placar. */
function Abertura({ dados }: { dados: DadosDeHoje }) {
  const restam = rodadasQueFaltam(0, dados.semPlacar)
  return (
    <div>
      <p className="hoje-quando">
        {dados.hoje === dados.inicio
          ? `${comMaiuscula(diaEMes(dados.inicio))}, começo da temporada`
          : comMaiuscula(diaPorExtenso(dados.hoje))}
      </p>
      <div className="placar">
        <p><span>Tenerife</span></p>
        <p className="placar-outro"><span>{dados.temporada}</span></p>
      </div>
      <p className="hoje-gols">
        {restam} {restam === 1 ? 'rodada' : 'rodadas'} pela frente.{' '}
        {dados.semPlacar > 0 ? 'Os jogos já disputados estão sem placar conhecido.' : 'O primeiro placar entra aqui.'}
      </p>
    </div>
  )
}

function ProximoJogo({ jogo, hoje, registrar }: { jogo: Partida | null; hoje: string; registrar: () => void }) {
  if (!jogo) {
    return (
      <Vazio titulo="Nenhum marcado" acao={<Botao onClick={registrar}>Registrar jogo</Botao>}>
        Basta o adversário, o mando e a competição.
      </Vazio>
    )
  }
  const passou = jogo.data !== null && jogo.data < hoje
  return (
    <div className="proximo">
      <p>
        <b>{jogo.adversario}</b>
        {jogo.mando === 'casa' ? 'em casa' : 'fora'}
        {jogo.data && `, ${diaPorExtenso(jogo.data)}`}.
        {ehClassico(jogo.adversario) && ' É o clássico.'}
      </p>
      {(passou || jogo.tipo !== 'liga') && (
        <p className="nota">{passou ? 'O jogo já passou e está sem placar.' : jogo.competicao}</p>
      )}
      <Botao onClick={registrar}>Registrar jogo</Botao>
    </div>
  )
}

function Evolucao({ serie }: { serie: number[] }) {
  const menor = Math.min(...serie)
  const faixa = Math.max(...serie) - menor || 1
  const passo = 112 / Math.max(1, serie.length - 1)
  const pontos = serie.map((valor, i) => [4 + i * passo, 30 - ((valor - menor) / faixa) * 24] as const)
  const [x, y] = pontos.at(-1)!
  return (
    <svg className="sobe-linha" viewBox="0 0 124 36" aria-hidden="true">
      <polyline points={pontos.map((p) => p.join()).join(' ')} />
      <circle cx={x} cy={y} r="4" />
    </svg>
  )
}

function QuemSubiu({ subiram, comparavel }: { subiram: Subida[]; comparavel: boolean }) {
  if (subiram.length === 0) {
    return (
      <p className="nota">
        {comparavel
          ? 'Ninguém subiu de overall nesta temporada ainda.'
          : 'Importe outro save mais adiante na carreira para ver quem evoluiu.'}
      </p>
    )
  }
  return (
    <ul className="sobe">
      {subiram.map((s) => (
        <li key={s.chave}>
          <a href={`#/elenco/${s.chave}`}>{s.nome}</a>
          <Evolucao serie={s.serie} />
          <span className="sobe-antes"><span className="so-leitor">overall de </span>{s.antes}</span>
          <strong><span className="so-leitor">para </span>{s.depois}</strong>
        </li>
      ))}
    </ul>
  )
}

function ParaResolver({ pendencias }: { pendencias: DadosDeHoje['pendencias'] }) {
  const resto = pendencias.length - MAXIMO_DE_PENDENCIAS
  return (
    <div className="resolver">
      <LembreteBackup>{pendencias.length === 0 && <p className="nota">Nada para resolver.</p>}</LembreteBackup>
      {pendencias.length > 0 && (
        <ul>
          {pendencias.slice(0, MAXIMO_DE_PENDENCIAS).map((p) => (
            <li key={p.titulo + p.texto}>
              <a href={p.href}>{p.titulo}</a>
              <span>{p.texto}</span>
            </li>
          ))}
        </ul>
      )}
      {resto > 0 && <a className="hoje-mais" href="#/elenco">Ver {resto === 1 ? 'mais uma' : `mais ${resto}`} no Elenco</a>}
    </div>
  )
}

export function Hoje({ registrar }: { registrar: () => void }) {
  const { dados, erro } = useRepo(carregarHoje)
  const [aberto, setAberto] = useState<Jogado | null>(null)
  const fechar = useCallback(() => setAberto(null), [])
  const vazio = dados?.vazio
  const estavaVazio = useRef(false)
  const titulo = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    if (vazio) estavaVazio.current = true
  }, [vazio])
  // A primeira importação enche a página: mostre o começo dela, e não o botão que ficou no pé.
  const mostrarComeco = useCallback(() => {
    if (!estavaVazio.current) return
    estavaVazio.current = false
    window.scrollTo(0, 0)
    titulo.current?.focus({ preventScroll: true })
  }, [])
  const autores = dados?.ultimo && autoresDosGols(dados.ultimo, dados.nomes)

  return (
    <div className="hoje">
      <div className="hoje-topo sobre-azul">
        <h1 ref={titulo} className="so-leitor" tabIndex={-1}>Hoje</h1>
        {dados?.ultimo && (
          <section aria-label="Último jogo">
            <p className="hoje-quando">{ondeEQuando(dados.ultimo)}</p>
            <Placar jogo={dados.ultimo} />
            {autores && <p className="hoje-gols">{autores}</p>}
          </section>
        )}
        {dados && !dados.ultimo && <Abertura dados={dados} />}
        {dados && !dados.vazio && <Numeros dados={dados} />}
      </div>
      <LinhaDoMar jogos={dados?.liga ?? SEM_JOGOS} semPlacar={dados?.semPlacar} aoAbrir={setAberto} />
      {erro && <p className="hoje-erro" role="alert">Não foi possível ler os seus dados: {erro.message}</p>}

      {dados && !dados.vazio && (
        <div className="hoje-corpo">
          <section>
            <h2>Próximo jogo</h2>
            <ProximoJogo jogo={dados.proximo} hoje={dados.hoje} registrar={registrar} />
          </section>
          <section>
            <h2>Para resolver</h2>
            <ParaResolver pendencias={dados.pendencias} />
          </section>
          <section>
            <h2>Quem subiu</h2>
            <QuemSubiu subiram={dados.subiram} comparavel={dados.comparavel} />
          </section>
        </div>
      )}
      {/* Um só bloco, com ou sem dados: se Importar fosse desmontado, o aviso da primeira importação sumiria. */}
      {dados && (
        <div className={dados.vazio ? 'hoje-corpo' : 'hoje-dados'}>
          <section key="importar">
            <h2>{dados.vazio ? 'Traga o seu save' : 'Atualizar com o save'}</h2>
            <Importar aoImportar={mostrarComeco} />
          </section>
          {dados.vazio && (
            <section key="mao">
              <h2>Ou comece à mão</h2>
              <Vazio
                acao={
                  <div className="acoes">
                    <Botao onClick={registrar}>Registrar jogo</Botao>
                    <BotaoLink href="#/elenco">Ver elenco</BotaoLink>
                  </div>
                }
              >
                Um jogo pede só adversário, mando e placar. Um jogador, nome, posição, idade e overall.
              </Vazio>
            </section>
          )}
          <section key="backup">
            <h2>{dados.vazio ? 'Já tem um backup?' : 'Backup'}</h2>
            <Backup />
            <h2 className="hoje-opcoes">Opções</h2>
            <Opcoes />
          </section>
        </div>
      )}
      {aberto && dados && <JogoAberto jogo={aberto} nomes={dados.nomes} aoFechar={fechar} />}
    </div>
  )
}
