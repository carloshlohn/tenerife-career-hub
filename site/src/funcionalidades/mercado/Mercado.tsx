import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { POSICOES, type Posicao } from '../../contrato/arquivoSave'
import { alcanceDo, FILTRO_VAZIO, nomeDe } from '../../dominio/busca'
import { SEMANAS_DO_ANO } from '../../dominio/preco'
import { Pagina, Vazio } from '../../estrutura/Pagina'
import { useRota } from '../../estrutura/rotas'
import { BotaoLink } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { Busca, MAXIMO_COMPARADOS, type FiltroDaTela } from './Busca'
import { Comparar } from './Comparar'
import { useMercado, type DadosDoMercado } from './dadosMercado'
import { Ficha } from './Ficha'
import { Melhores, type Alvo } from './Melhores'
import './mercado.css'
import { Negociacoes } from './Negociacoes'
import { Observados } from './Observados'
import { Controle, SOBRE_O_PRECO } from './partes'

const RESUMO = 'Os melhores nomes para o que falta no time, com o motivo de cada um.'

const encaixeOuNulo = (texto: string | null) => (texto !== null && /^\d{1,3}(\.\d+)?$/.test(texto) ? Number(texto) : null)

/** `observados` é quantos há na lista. */
function Abas({ atual, observados }: { atual: string; observados: number }) {
  const abas = [
    { chave: 'melhores', nome: 'Melhores para o time', endereco: '#/mercado' },
    { chave: 'busca', nome: 'Buscar', endereco: '#/mercado/busca' },
    { chave: 'observados', nome: observados > 0 ? `Observados (${observados})` : 'Observados', endereco: '#/mercado/observados' },
    { chave: 'negociacoes', nome: 'Negociações', endereco: '#/mercado/negociacoes' },
  ]
  return (
    <nav className="mercado-abas" aria-label="Mercado">
      {abas.map((a) => (
        <a key={a.chave} href={a.endereco} aria-current={a.chave === atual ? 'page' : undefined}>{a.nome}</a>
      ))}
    </nav>
  )
}

export function Mercado() {
  const { dados, erro } = useMercado()
  const { resto } = useRota()
  if (dados && dados.base.length > 0) return <Telas dados={dados} />
  // Registrar e ver negócios não depende do save.
  const negociando = resto[0] === 'negociacoes'
  return (
    <Pagina titulo="Mercado" resumo={RESUMO}>
      <Abas atual={negociando ? 'negociacoes' : 'melhores'} observados={dados?.observados.size ?? 0} />
      {negociando ? <Negociacoes /> : erro ? (
        <p role="alert">Não deu para abrir os dados do mercado. {erro.message}</p>
      ) : (
        <Vazio acao={<BotaoLink tipo="principal" href="#/hoje">Importar o save</BotaoLink>}>
          {dados ? 'A busca usa os jogadores do seu save. Importe o arquivo do leitor para ver as sugestões.' : 'Abrindo os jogadores…'}
        </Vazio>
      )}
    </Pagina>
  )
}

const VISTAS = ['busca', 'observados', 'negociacoes', 'comparar', 'jogador'] as const
const numeroOuNulo = (texto: string | null) => (texto !== null && /^\d+$/.test(texto) ? Number(texto) : null)

function Telas({ dados: guardados }: { dados: DadosDoMercado }) {
  const { elenco, ctx, verba: verbaDeHoje, verbaEstimada, verbaSalarial, faltaReimportar, moeda, porId, observados, jogadorObservado } = guardados
  const { resto, parametros } = useRota()
  const consulta = parametros.toString()
  const vista = VISTAS.find((v) => v === resto[0]) ?? (parametros.has('posicao') ? 'busca' : 'melhores')

  const [filtro, setFiltro] = useState<FiltroDaTela>(FILTRO_VAZIO)
  const [contra, setContra] = useState<number | null>(null)
  const [comparados, setComparados] = useState<number[]>([])
  const [posicaoComparada, setPosicaoComparada] = useState<Posicao | null>(null)
  const [soAlcance, setSoAlcance] = useState(true)
  const [quemSai, setQuemSai] = useState<number | null>(null)
  const [aberto, setAberto] = useState<Alvo | null>(null)

  // "Buscar substituto" e "Ver todos" chegam pelo endereço: cada endereço novo recomeça o filtro.
  const [consultaLida, setConsultaLida] = useState('')
  if (consulta !== consultaLida) {
    setConsultaLida(consulta)
    const posicao = POSICOES.find((p) => p === parametros.get('posicao'))
    if (posicao) {
      setFiltro({ ...FILTRO_VAZIO, posicao, idadeMax: numeroOuNulo(parametros.get('idadeMax')), encaixeMin: encaixeOuNulo(parametros.get('encaixeMin')) })
      setContra(numeroOuNulo(parametros.get('contra')))
      setComparados([])
    }
  }

  const salarioDeQuemSai = elenco.find((j) => j.id === quemSai)?.salario ?? null
  // Quem sai devolve um ano de salário à verba.
  const verba = verbaDeHoje === null ? null : verbaDeHoje + (salarioDeQuemSai ?? 0) * SEMANAS_DO_ANO
  const dados = useMemo(() => ({ ...guardados, verba, ctx: { ...guardados.ctx, verba } }), [guardados, verba])
  const tetos = useMemo(
    () => alcanceDo(elenco, ctx.hoje, verbaSalarial, salarioDeQuemSai),
    [elenco, ctx.hoje, verbaSalarial, salarioDeQuemSai],
  )
  // Só faz diferença escolher quem sai quando a verba, e não o maior salário do elenco, é o que limita.
  const verbaLimita = verbaSalarial !== null && elenco.some((j) => j.salario !== null && j.salario > verbaSalarial)
  const alcance = soAlcance ? tetos : null

  const marcar = useCallback((id: number) => {
    setComparados((atuais) =>
      atuais.includes(id) ? atuais.filter((c) => c !== id) : [...atuais, id].slice(0, MAXIMO_COMPARADOS))
    setPosicaoComparada(null)
  }, [])

  const secao = useRef<HTMLDivElement>(null)
  const vistaAnterior = useRef(vista)
  useEffect(() => {
    if (vistaAnterior.current === vista) return
    vistaAnterior.current = vista
    window.scrollTo(0, 0)
    // O link clicado sumiu com a tela anterior.
    if (document.activeElement === document.body) secao.current?.focus()
  }, [vista])

  // `#/mercado/jogador/123` vem da busca geral.
  const doEndereco = vista === 'jogador' ? numeroOuNulo(resto[1] ?? null) : null
  const alvo: Alvo | null = aberto ?? (doEndereco === null ? null : { id: doEndereco, posicao: null })
  const observado = alvo && [...observados.values()].find((o) => o.jogadorId === alvo.id)
  const jogadorAberto = alvo && (porId.get(alvo.id) ?? (observado ? jogadorObservado(observado) : null))
  const fechar = useCallback(() => {
    setAberto(null)
    if (window.location.hash.startsWith('#/mercado/jogador')) window.location.hash = '#/mercado'
  }, [])

  const comAlcance = vista === 'melhores' || vista === 'busca' || vista === 'jogador'
  const atual = vista === 'comparar' ? 'busca' : vista === 'jogador' ? 'melhores' : vista

  return (
    <Pagina titulo="Mercado" resumo={RESUMO}>
      <Abas atual={atual} observados={observados.size} />
      <div ref={secao} tabIndex={-1}>
        {comAlcance && (
          <section className="mercado-alcance" aria-label="Alcance do clube">
            <label className="mercado-marcar">
              <input type="checkbox" checked={soAlcance} onChange={(e) => setSoAlcance(e.target.checked)} />
              <strong>Só quem está ao alcance</strong>
            </label>
            <p>
              {tetos.salario === null
                ? faltaReimportar
                  ? 'Sem limite de salário: importe o save outra vez para trazer a verba. Overall de até'
                  : 'Sem limite de salário, porque o save não trouxe a verba salarial. Overall de até'
                : `Salário de até ${formatarDinheiro(tetos.salario, moeda)} por semana, overall de até`} {tetos.overall ?? 'não informado'}
              {tetos.potencial !== null && <> e, até os 24 anos, potencial de até {tetos.potencial}</>}.
              {verbaLimita ? ' O salário vem da verba; o resto, dos maiores do seu elenco.' : ' São os maiores do seu elenco.'}
              {' '}Emprestados ficam fora.
              {verba !== null && <> Você conta com {formatarDinheiro(verba, moeda)} de verba{verbaEstimada && ' estimada'} para contratar{salarioDeQuemSai !== null && ', já com um ano do salário de quem sairia'}.</>}
              {verbaEstimada && ` ${verbaEstimada}`} {SOBRE_O_PRECO}
            </p>
            {verbaLimita && <Controle rotulo="Quem sairia" dica="Libera o salário dele">
              {(id) => (
                <select id={id} className="controle" value={quemSai ?? ''} onChange={(e) => setQuemSai(numeroOuNulo(e.target.value))}>
                  <option value="">Ninguém</option>
                  {elenco.map((j) => <option key={j.id} value={j.id}>{nomeDe(j)}</option>)}
                </select>
              )}
            </Controle>}
          </section>
        )}
        {atual === 'melhores' && (
          <Melhores
            dados={dados}
            alcance={alcance}
            aoAbrir={setAberto}
            aoComparar={(ids, posicao, com) => {
              setComparados(ids)
              setPosicaoComparada(posicao)
              setContra(com)
              window.location.hash = '#/mercado/comparar'
            }}
          />
        )}
        {vista === 'busca' && (
          <Busca
            dados={dados}
            filtro={filtro}
            aoFiltrar={(novo) => {
              if (novo.posicao !== filtro.posicao) setContra(null)
              setFiltro(novo)
            }}
            contra={contra}
            alcance={alcance}
            comparados={comparados}
            aoMarcar={marcar}
            aoLimparComparados={() => setComparados([])}
            aoAbrir={setAberto}
          />
        )}
        {vista === 'comparar' && (
          <Comparar
            dados={dados}
            ids={comparados}
            posicao={posicaoComparada ?? filtro.posicao}
            aoMudarPosicao={(posicao) => { setPosicaoComparada(posicao); setContra(null) }}
            contra={contra}
            aoTirar={marcar}
            aoAbrir={setAberto}
          />
        )}
        {vista === 'observados' && <Observados dados={dados} aoAbrir={setAberto} />}
        {vista === 'negociacoes' && <Negociacoes />}
      </div>
      {alvo && jogadorAberto && (
        <Ficha key={alvo.id} dados={dados} jogador={jogadorAberto} alvo={alvo} aoFechar={fechar} />
      )}
    </Pagina>
  )
}
