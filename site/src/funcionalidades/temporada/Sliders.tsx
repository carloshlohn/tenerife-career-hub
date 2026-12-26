// A lista para conferir enquanto se digita os sliders no jogo. O site não muda nada no jogo.
import { useId, useRef, useState, type FormEvent } from 'react'
import { CONJUNTOS, GRUPOS, SLIDERS, type Conjunto, type ValorSlider } from '../../dominio/conjuntosSliders'
import { inglesDoSlider, nomeDoSlider, sugerir, type Sugestao } from '../../dominio/sliders'
import { novoRegistro, type Partida, type VersaoSliders } from '../../dados/modelos'
import { emTransacao, ErroArmazenamento, repos } from '../../dados/repositorios'
import { useRepo } from '../../dados/useRepo'
import { Botao, BotaoLink } from '../../ui/Botao'
import { Painel } from '../../ui/Painel'
import { Valor } from '../../ui/Valor'
import './Sliders.css'

const MARCAS = 'sliders-conferidos'
const LADOS = [
  ['usuario', 'usuário', 'Usuário'],
  ['cpu', 'CPU', 'CPU'],
] as const

/** Por lista (conjunto ou versão), o que já foi conferido. */
type Marcas = Record<string, string[]>

/** O que está na tela: um conjunto pronto ou uma versão do usuário. */
interface Lista {
  id: string
  nome: string
  conjunto: Conjunto
  dificuldade: string
  minutosPorTempo: number | null
  valores: Record<string, ValorSlider>
  versao: VersaoSliders | null
}

type Rascunho = Pick<Lista, 'dificuldade' | 'minutosPorTempo' | 'valores'> & { nome: string }

const doConjunto = (c: Conjunto): Lista => ({ ...c, conjunto: c, versao: null })

const daVersao = (v: VersaoSliders): Lista => ({
  ...v,
  // Uma versão restaurada de backup pode citar um conjunto que este site não tem.
  conjunto: CONJUNTOS.find((c) => c.id === v.conjuntoId) ?? CONJUNTOS[0]!,
  versao: v,
})

const ajustesDe = ({ conjunto, dificuldade, minutosPorTempo }: Lista) =>
  conjunto.ajustes.map((a) => {
    if (a.chave === 'dificuldade') return { ...a, valor: dificuldade }
    if (a.chave === 'duracao' && minutosPorTempo !== null) return { ...a, valor: `${minutosPorTempo} minutos` }
    return a
  })

/** As marcações que ainda valem depois de uma mudança: tudo o que não mudou. */
function marcasQueValem(marcas: string[], antes: Lista, depois: Rascunho): string[] {
  return marcas.filter((marca) => {
    if (marca === 'ajuste:duracao') return antes.minutosPorTempo === depois.minutosPorTempo
    const [chave, lado] = marca.split(':') as [string, keyof ValorSlider]
    return chave === 'ajuste' || antes.valores[chave]?.[lado] === depois.valores[chave]?.[lado]
  })
}

async function lerMarcas(): Promise<Marcas> {
  return ((await repos.preferencias.obter(MARCAS))?.valor as Marcas | undefined) ?? {}
}

/** Lê e grava na mesma transação: cliques seguidos não se atropelam. */
function mudarMarcas(lista: string, mudar: (atuais: string[], todas: Marcas) => string[]) {
  return emTransacao(async () => {
    const todas = await lerMarcas()
    await repos.preferencias.salvar({
      ...novoRegistro('jogo', 'manual'),
      id: MARCAS,
      valor: { ...todas, [lista]: mudar(todas[lista] ?? [], todas) },
    })
  })
}

/** Deixa só esta versão em uso. */
function usar(versao: VersaoSliders) {
  return emTransacao(async () => {
    const outras = (await repos.sliders.listar()).filter((v) => v.ativa && v.id !== versao.id)
    await repos.sliders.salvar([...outras.map((v) => ({ ...v, ativa: false })), { ...versao, ativa: true }])
  })
}

const mesmosValores = (a: Lista['valores'], b: Lista['valores']) =>
  SLIDERS.every((s) => LADOS.every(([l]) => a[s.chave]?.[l] === b[s.chave]?.[l]))

/** A versão é a cópia exata do conjunto pronto. */
const identica = (v: VersaoSliders, c: Conjunto) =>
  v.conjuntoId === c.id &&
  v.dificuldade === c.dificuldade &&
  v.minutosPorTempo === c.minutosPorTempo &&
  mesmosValores(v.valores, c.valores)

/**
 * Grava o ajuste. Uma versão já usada em jogos não muda: o ajuste vira uma versão nova.
 * Só fica em uso se a de origem já estava, ou se o usuário pediu (`usarAgora`).
 */
function salvarVersao(origem: Lista, rascunho: Rascunho, usarAgora = false): Promise<string> {
  return emTransacao(async () => {
    const partidas = await repos.partidas.listar({ arquivados: true })
    const usada = partidas.some((p) => p.sliderVersaoId === origem.id)
    const mudou =
      rascunho.minutosPorTempo !== origem.minutosPorTempo || !mesmosValores(rascunho.valores, origem.valores)
    const atual = origem.versao
    const noLugar = atual && (!usada || !mudou)
    const versao: VersaoSliders = {
      ...(noLugar ? atual : { ...novoRegistro('jogo', 'manual'), conjuntoId: origem.conjunto.id }),
      ...rascunho,
      ativa: usarAgora || (atual?.ativa ?? false),
    }
    // Duas versões com o mesmo nome não dariam para distinguir.
    const outras = (await repos.sliders.listar()).filter((v) => v.id !== versao.id)
    versao.nome = nomeLivre(versao.nome, outras)
    const marcas = marcasQueValem((await lerMarcas())[origem.id] ?? [], origem, rascunho)
    if (versao.ativa) await usar(versao)
    else await repos.sliders.salvar(versao)
    await mudarMarcas(versao.id, () => marcas)
    return versao.id
  })
}

/** Põe a lista em uso nos jogos. Um conjunto pronto vira uma versão igual, ou reaproveita a que já existe. */
function usarNosJogos(lista: Lista): Promise<string> {
  return emTransacao(async () => {
    const existente =
      lista.versao ?? (await repos.sliders.listar()).find((v) => identica(v, lista.conjunto))
    if (!existente) {
      const { nome, dificuldade, minutosPorTempo, valores } = lista
      return salvarVersao(lista, { nome, dificuldade, minutosPorTempo, valores }, true)
    }
    await usar(existente)
    return existente.id
  })
}

function nomeLivre(nome: string, versoes: VersaoSliders[]) {
  const usados = new Set(versoes.map((v) => v.nome))
  if (!usados.has(nome)) return nome
  const raiz = nome.replace(/ \d+$/, '')
  let n = 2
  while (usados.has(`${raiz} ${n}`)) n += 1
  return `${raiz} ${n}`
}

const mensagemDe = (erro: unknown) =>
  erro instanceof ErroArmazenamento ? erro.message : 'Não foi possível salvar. Recarregue a página e tente de novo.'

/** Uma gravação de cada vez: um segundo clique antes de a tela mudar não repete a ação. */
function useAcao() {
  const emCurso = useRef(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  async function executar(acao: () => Promise<unknown>) {
    if (emCurso.current) return
    emCurso.current = true
    setOcupado(true)
    setErro('')
    try {
      await acao()
    } catch (falha) {
      setErro(mensagemDe(falha))
    } finally {
      emCurso.current = false
      setOcupado(false)
    }
  }
  const aviso = erro && (
    <p className="sliders-erro" role="alert">
      {erro}
    </p>
  )
  return { ocupado, aviso, executar, limparErro: () => setErro('') }
}

function useSliders() {
  return useRepo(async () => ({
    versoes: (await repos.sliders.listar()).sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)),
    partidas: await repos.partidas.listar(),
    marcas: await lerMarcas(),
  }))
}

function ErroDeLeitura({ erro }: { erro: Error }) {
  return (
    <p className="sliders-erro" role="alert">
      {mensagemDe(erro)}
    </p>
  )
}

/** Qual versão vale para os jogos, e o que os últimos resultados sugerem para ela. */
function EmUso(p: { versoes: VersaoSliders[]; partidas: Partida[]; aoAplicar?: (id: string) => void }) {
  const { ocupado, aviso, executar } = useAcao()
  const emUso = p.versoes.find((v) => v.ativa)
  const sugestao = emUso ? sugerir(p.partidas, emUso) : null

  const aplicar = (base: VersaoSliders, { slider, lado, para }: Sugestao) =>
    executar(async () => {
      const { nome, dificuldade, minutosPorTempo } = base
      const valores = { ...base.valores, [slider]: { ...base.valores[slider]!, [lado]: para } }
      const id = await salvarVersao(daVersao(base), { nome, dificuldade, minutosPorTempo, valores })
      p.aoAplicar?.(id)
    })

  return (
    <>
      <p className="sliders-emuso">
        {emUso ? (
          <>
            Em uso nos jogos: <strong>{emUso.nome}</strong>
          </>
        ) : (
          'Nenhuma versão está em uso nos jogos.'
        )}
      </p>
      {emUso && sugestao && (
        <div className="sliders-sugestao">
          <p>
            <strong>
              Sugestão: {sugestao.para > sugestao.de ? 'subir' : 'baixar'} “{nomeDoSlider(sugestao.slider)}” (
              <span lang="en">{inglesDoSlider(sugestao.slider)}</span>){' '}
              {sugestao.lado === 'cpu' ? 'da CPU' : 'do usuário'}, de {sugestao.de} para {sugestao.para}.
            </strong>
          </p>
          <p>
            Você teve {sugestao.motivo} com “{emUso.nome}”. O efeito do ajuste é uma hipótese, não uma garantia.
          </p>
          <Botao disabled={ocupado} onClick={() => aplicar(emUso, sugestao)}>
            Aplicar sugestão
          </Botao>
          {aviso}
        </div>
      )}
    </>
  )
}

/** O que a Temporada mostra: a versão em uso, a sugestão e o caminho para a lista. */
export function ResumoSliders() {
  const { dados, erro } = useSliders()
  if (erro) return <ErroDeLeitura erro={erro} />
  if (!dados) return null
  return (
    <div className="sliders">
      <EmUso versoes={dados.versoes} partidas={dados.partidas} />
      <div>
        <BotaoLink href="#/temporada/sliders">Abrir a lista de sliders</BotaoLink>
      </div>
    </div>
  )
}

/** A lista completa, para conferir enquanto se digita no jogo. */
export function Sliders() {
  const { dados, erro: erroDeLeitura } = useSliders()
  const [escolhida, setEscolhida] = useState<string | null>(null)
  const [editando, setEditando] = useState(false)
  const [limpando, setLimpando] = useState(false)
  const { ocupado, aviso, executar, limparErro } = useAcao()
  // Marcar não passa pela trava: toques seguidos em valores diferentes contam todos.
  const [erroDeMarca, setErroDeMarca] = useState('')
  const idLista = useId()

  if (erroDeLeitura) return <ErroDeLeitura erro={erroDeLeitura} />
  if (!dados) return null

  const { versoes, partidas, marcas } = dados
  const emUso = versoes.find((v) => v.ativa)
  const listas = [...versoes.map(daVersao), ...CONJUNTOS.map(doConjunto)]
  const lista = listas.find((l) => l.id === (escolhida ?? emUso?.id)) ?? doConjunto(CONJUNTOS[0]!)
  const { conjunto, versao } = lista
  const podeUsar = versao ? !versao.ativa : !(emUso && identica(emUso, conjunto))

  const ajustes = ajustesDe(lista)
  const conferiveis = [
    ...ajustes.map((a) => `ajuste:${a.chave}`),
    ...SLIDERS.flatMap((s) =>
      LADOS.filter(([l]) => lista.valores[s.chave]?.[l] != null).map(([l]) => `${s.chave}:${l}`),
    ),
  ]
  const marcadas = new Set(marcas[lista.id])
  const conferidos = conferiveis.filter((m) => marcadas.has(m)).length

  const marcar = (mudar: (atuais: string[]) => string[]) => {
    setErroDeMarca('')
    mudarMarcas(lista.id, mudar).catch((falha) => setErroDeMarca(mensagemDe(falha)))
  }
  const alternar = (marca: string) =>
    marcar((atuais) => (atuais.includes(marca) ? atuais.filter((m) => m !== marca) : [...atuais, marca]))

  return (
    <div className="sliders">
      <EmUso versoes={versoes} partidas={partidas} aoAplicar={setEscolhida} />

      <div className="sliders-escolha">
        <label htmlFor={idLista}>Lista a conferir</label>
        <select
          id={idLista}
          className="controle"
          value={lista.id}
          onChange={(e) => {
            setEscolhida(e.target.value)
            setLimpando(false)
            limparErro()
          }}
        >
          {versoes.length > 0 && (
            <optgroup label="Minhas versões">
              {versoes.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nome}
                  {v.ativa ? ' (em uso)' : ''}
                </option>
              ))}
            </optgroup>
          )}
          <optgroup label="Conjuntos prontos">
            {CONJUNTOS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </optgroup>
        </select>
        <Botao onClick={() => setEditando(true)}>{versao ? 'Ajustar valores' : 'Copiar e ajustar'}</Botao>
        {podeUsar && (
          <Botao disabled={ocupado} onClick={() => executar(async () => setEscolhida(await usarNosJogos(lista)))}>
            Usar nos jogos
          </Botao>
        )}
      </div>

      <div className="sliders-fonte">
        {versao && <p>Sua versão, copiada de {conjunto.nome}. Os dados abaixo são do conjunto original.</p>}
        <p>Autor: {conjunto.autor}.</p>
        <p>
          Publicado em {conjunto.data.split('-').reverse().join('/')}. Fonte:{' '}
          <a href={conjunto.fonte} target="_blank" rel="noreferrer">
            {new URL(conjunto.fonte).hostname.replace('www.', '')}
          </a>
        </p>
        <p>
          Dificuldade {conjunto.dificuldade}, tempos de {conjunto.duracao}.
        </p>
        {conjunto.observacoes.map((o) => (
          <p key={o}>{o}</p>
        ))}
        <p>Os nomes em português são tradução nossa. Se o menu do jogo usar outro, guie-se pelo nome em inglês.</p>
      </div>

      <div className="sliders-andamento">
        <p role="status">
          {conferidos} de {conferiveis.length} conferidos
        </p>
        {conferidos > 0 && (
          <Botao
            tipo="discreto"
            onBlur={() => setLimpando(false)}
            onClick={() => {
              setLimpando(!limpando)
              if (limpando) marcar(() => [])
            }}
          >
            {limpando ? 'Confirmar limpeza' : 'Limpar marcações'}
          </Botao>
        )}
      </div>
      {aviso}
      {erroDeMarca && (
        <p className="sliders-erro" role="alert">
          {erroDeMarca}
        </p>
      )}

      <section>
        <h2>Antes de começar</h2>
        <ul>
          {ajustes.map((a) => (
            <li key={a.chave} className="sliders-ajuste">
              <span>{a.nome}</span>
              <Marcavel
                rotulo={`${a.nome}: ${a.valor}`}
                marcado={marcadas.has(`ajuste:${a.chave}`)}
                aoAlternar={() => alternar(`ajuste:${a.chave}`)}
              >
                {a.valor}
              </Marcavel>
            </li>
          ))}
        </ul>
      </section>

      {GRUPOS.map((grupo) => (
        <section key={grupo.nome}>
          <div className="sliders-linha sliders-cabecalho">
            <h2>{grupo.nome}</h2>
            {LADOS.map(([lado, , titulo]) => (
              <span key={lado} aria-hidden="true">
                {titulo}
              </span>
            ))}
          </div>
          <ul>
            {grupo.sliders.map((s) => (
              <li key={s.chave} className="sliders-linha">
                <span className="sliders-nome">
                  {s.nome}
                  <small lang="en">{s.ingles}</small>
                </span>
                {LADOS.map(([lado, falado]) => {
                  const valor = lista.valores[s.chave]?.[lado] ?? null
                  const marca = `${s.chave}:${lado}`
                  if (lado === 'cpu' && s.soUsuario)
                    return (
                      <span key={lado} className="sliders-sem ausente">
                        só usuário
                      </span>
                    )
                  if (valor === null)
                    return (
                      <span key={lado} className="sliders-sem">
                        <Valor>{null}</Valor>
                      </span>
                    )
                  return (
                    <Marcavel
                      key={lado}
                      rotulo={`${s.nome}, ${falado}: ${valor}`}
                      marcado={marcadas.has(marca)}
                      aoAlternar={() => alternar(marca)}
                    >
                      {valor}
                    </Marcavel>
                  )
                })}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editando && (
        <Editor
          lista={lista}
          nomeInicial={versao?.nome ?? nomeLivre(`Meu ${conjunto.nome}`, versoes)}
          usada={!!versao && partidas.some((p) => p.sliderVersaoId === versao.id)}
          aoFechar={() => setEditando(false)}
          aoSalvar={async (rascunho) => {
            setEscolhida(await salvarVersao(lista, rascunho))
            setEditando(false)
          }}
        />
      )}
    </div>
  )
}

function Marcavel(p: { rotulo: string; marcado: boolean; aoAlternar: () => void; children: string | number }) {
  return (
    <button
      type="button"
      className="sliders-valor numeros"
      aria-label={p.rotulo}
      aria-pressed={p.marcado}
      onClick={p.aoAlternar}
    >
      {p.children}
    </button>
  )
}

const inteiro = (texto: string, minimo: number, maximo: number): number | null | undefined => {
  if (texto.trim() === '') return null
  const n = Number(texto)
  return Number.isInteger(n) && n >= minimo && n <= maximo ? n : undefined
}

interface PropriedadesDoEditor {
  lista: Lista
  nomeInicial: string
  usada: boolean
  aoFechar: () => void
  aoSalvar: (rascunho: Rascunho) => Promise<void>
}

function Editor({ lista, nomeInicial, usada, aoFechar, aoSalvar }: PropriedadesDoEditor) {
  const formulario = useId()
  const [nome, setNome] = useState(nomeInicial)
  const [minutos, setMinutos] = useState(String(lista.minutosPorTempo ?? ''))
  const [textos, setTextos] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      SLIDERS.flatMap((s) => LADOS.map(([l]) => [`${s.chave}:${l}`, String(lista.valores[s.chave]?.[l] ?? '')])),
    ),
  )
  const [erro, setErro] = useState('')
  const [perguntando, setPerguntando] = useState(false)
  const emCurso = useRef(false)
  const [salvando, setSalvando] = useState(false)
  const [inicial] = useState(() => JSON.stringify([nome, minutos, textos]))
  const focoAntes = useRef<HTMLElement | null>(null)

  // Fechar com valores alterados pede confirmação: a digitação não se perde num Esc.
  function fechar() {
    if (JSON.stringify([nome, minutos, textos]) === inicial) return aoFechar()
    if (!perguntando) focoAntes.current = document.activeElement as HTMLElement
    setPerguntando(true)
  }
  const continuar = () => {
    setPerguntando(false)
    focoAntes.current?.focus()
  }

  async function salvar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault()
    const campos = evento.currentTarget
    const recusar = (campo: string, mensagem: string) => {
      setErro(mensagem)
      campos.querySelector<HTMLInputElement>(`[name="${campo}"]`)?.focus()
    }
    if (!nome.trim()) return recusar('nome', 'Dê um nome à versão.')
    const minutosPorTempo = inteiro(minutos, 1, 45)
    if (minutosPorTempo === undefined) return recusar('minutos', 'Em minutos por tempo, use um número de 1 a 45.')

    const valores: Record<string, ValorSlider> = {}
    for (const s of SLIDERS) {
      const par: ValorSlider = { usuario: null, cpu: null }
      for (const [lado, falado] of LADOS) {
        const n = inteiro(textos[`${s.chave}:${lado}`]!, 0, 100)
        if (n === undefined) return recusar(`${s.chave}:${lado}`, `Em ${s.nome}, ${falado}, use um número de 0 a 100.`)
        par[lado] = n
      }
      valores[s.chave] = par
    }
    if (emCurso.current) return
    emCurso.current = true
    setSalvando(true)
    try {
      await aoSalvar({ nome: nome.trim(), dificuldade: lista.dificuldade, minutosPorTempo, valores })
    } catch (falha) {
      setErro(mensagemDe(falha))
      emCurso.current = false
      setSalvando(false)
    }
  }

  return (
    <Painel
      titulo={lista.versao ? 'Ajustar valores' : 'Copiar e ajustar'}
      aoFechar={fechar}
      rodape={
        <div className="sliders-pe">
          {perguntando && (
            <div className="sliders-descartar" role="alert">
              <p>Descartar os valores que você alterou?</p>
              <Botao autoFocus onClick={continuar}>
                Continuar editando
              </Botao>
              <Botao tipo="discreto" onClick={aoFechar}>
                Descartar mudanças
              </Botao>
            </div>
          )}
          {erro && (
            <p className="sliders-erro" role="alert">
              {erro}
            </p>
          )}
          <button type="submit" form={formulario} className="botao botao-principal" disabled={salvando}>
            Salvar versão
          </button>
        </div>
      }
    >
      <form id={formulario} className="sliders-editor" noValidate onSubmit={salvar}>
        {usada && <p>Esta versão já foi usada em jogos. Se você mudar um valor, ele entra numa versão nova.</p>}
        {!lista.versao?.ativa && <p>Salvar não muda a versão em uso. Para isso, escolha “Usar nos jogos”.</p>}
        <label>
          Nome da versão
          <input className="controle" name="nome" value={nome} onChange={(e) => setNome(e.target.value)} />
        </label>
        <label>
          Minutos por tempo
          <input
            className="controle"
            name="minutos"
            inputMode="numeric"
            value={minutos}
            onChange={(e) => setMinutos(e.target.value)}
          />
        </label>
        <div className="sliders-linha sliders-cabecalho" aria-hidden="true">
          <span />
          <span>Usuário</span>
          <span>CPU</span>
        </div>
        {GRUPOS.flatMap((grupo) => [
          <h3 key={grupo.nome}>{grupo.nome}</h3>,
          ...grupo.sliders.map((s) => (
          <div key={s.chave} className="sliders-linha">
            <span className="sliders-nome">
              {s.nome}
              <small lang="en">{s.ingles}</small>
            </span>
            {LADOS.map(([lado, falado]) => {
              const campo = `${s.chave}:${lado}`
              if (lado === 'cpu' && s.soUsuario) return <span key={lado} />
              return (
                <input
                  key={lado}
                  className="controle numeros"
                  name={campo}
                  aria-label={`${s.nome}, ${falado}`}
                  inputMode="numeric"
                  value={textos[campo]}
                  onChange={(e) => {
                    setTextos({ ...textos, [campo]: e.target.value })
                    setErro('')
                  }}
                />
              )
            })}
          </div>
          )),
        ])}
      </form>
    </Painel>
  )
}
