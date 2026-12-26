// O registro de um jogo ao lado do videogame: o placar basta, e o teclado faz tudo.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { FORMACOES as NOMES_DAS_FORMACOES, type Formacao, type Partida } from '../../dados/modelos'
import { emTransacao } from '../../dados/repositorios'
import { desfazerRegistro, ErroJogoRepetido, ErroOutraTemporada, registrarJogo, type Desfazer } from '../../dados/temporadas'
import { SEM_NOME } from '../../dominio/adversario'
import { diaEMes } from '../../dominio/datas'
import { escalar, nomeDaVaga, preencherVagas } from '../../dominio/escalacao'
import { FORMACOES } from '../../dominio/formacoes'
import { jaJogada } from '../../dominio/mar'
import { jogoRepetido, posicaoNaLiga, semPlacar, ultimaEscalacao } from '../../dominio/temporada'
import { Botao, BotaoLink } from '../../ui/Botao'
import { Rotulo } from '../../ui/Rotulo'
import { dadosDe } from '../elenco/dadosElenco'
import '../elenco/elenco.css'
import {
  adversariosConhecidos, apagarRascunho, camposDe, comOSave, competicoesConhecidas, guardarRascunho, lerRascunho, levarPara,
  paraPartida, quantosGols, type Campos, type Erros,
} from './camposDoJogo'
import { carregarTemporada, type DadosDaTemporada } from './dadosTemporada'
import './temporada.css'

interface Propriedades {
  /** O jogo a completar. Sem ele, abre o próximo sem placar ou um novo. */
  partidaId?: string
  aoFechar: () => void
  /** Outra ação no pé do formulário. */
  acao?: ReactNode
}

interface Aberto {
  dados: DadosDaTemporada
  partida: Partida | null
  campos: Campos
  /** Sem o que foi digitado: para saber se há rascunho. */
  original: Campos
  recuperado: boolean
}

const mensagem = (erro: unknown) => (erro instanceof Error ? erro.message : 'Recarregue a página e tente de novo.')
const ondeEQuando = (p: Partida) => `${p.mando === 'casa' ? 'em casa' : 'fora'}${p.data ? `, ${diaEMes(p.data)}` : ''}`
const placarDe = (p: Partida) => (jaJogada(p) ? `Tenerife ${p.golsPro} x ${p.golsContra} ${p.adversario}` : `Tenerife x ${p.adversario}`)

/** O que se digitou no registro `de` (`null`: um jogo novo) e passa para o jogo aberto. */
interface Levado { campos: Campos; de: string | null }

async function abrirJogo(escolha: string | 'novo' | undefined, levar?: Levado): Promise<Aberto> {
  const dados = await carregarTemporada()
  let partida = dados.partidas.find((p) => p.id === escolha) ?? null
  const novo = escolha === undefined ? await lerRascunho(null) : null
  if (escolha === undefined && !novo) partida = semPlacar(dados.partidas, dados.atual.id)[0] ?? null
  const original = camposDe(partida, dados)
  const rascunho = novo ?? (await lerRascunho(partida?.id ?? null))
  let campos = comOSave(rascunho ?? original, partida)
  if (partida && levar) {
    campos = levarPara(partida, campos, levar.campos, dados)
    const { id } = partida
    // Troca o dono do rascunho antes de mostrar: fechar o painel agora não perde nada.
    await emTransacao(async () => {
      await guardarRascunho(id, campos)
      await apagarRascunho(levar.de)
    })
  }
  return { dados, partida, campos, original, recuperado: rascunho !== null && !levar }
}

export function RegistrarJogo({ partidaId, aoFechar, acao }: Propriedades) {
  const [aberto, setAberto] = useState<Aberto | null>(null)
  const [vez, setVez] = useState(0)
  const [falha, setFalha] = useState<string | null>(null)
  const [salvo, setSalvo] = useState<Desfazer | null>(null)

  const pedido = useRef(0)

  const abrir = useCallback((escolha: string | 'novo' | undefined, levar?: Levado) => {
    // Só o último pedido vale: um atrasado trocaria o formulário no meio da digitação.
    const este = ++pedido.current
    abrirJogo(escolha, levar).then(
      (novo) => {
        if (este !== pedido.current) return
        setSalvo(null)
        setAberto(novo)
        setVez((v) => v + 1)
      },
      (erro: unknown) => setFalha(`Não foi possível ler os jogos. ${mensagem(erro)}`),
    )
  }, [])
  useEffect(() => abrir(partidaId), [abrir, partidaId])

  if (salvo) {
    return <Salvo registro={salvo} aoFechar={aoFechar} aoDesfazer={() => abrir(salvo.antes?.id ?? 'novo')} aoContinuar={() => abrir('novo')} />
  }
  if (aberto) {
    return (
      <Formulario
        key={vez}
        {...aberto}
        acao={acao}
        aoAbrir={abrir}
        aoSalvar={setSalvo}
      />
    )
  }
  return (
    <div className="registro" data-foco-inicial tabIndex={-1}>
      {falha ? <p className="falha" role="alert">{falha}</p> : <p className="ausente">Abrindo o jogo.</p>}
      {acao}
    </div>
  )
}

/** Depois de salvar: o placar, e a chance de voltar atrás. */
function Salvo({ registro, aoFechar, aoDesfazer, aoContinuar }: {
  registro: Desfazer; aoFechar: () => void; aoDesfazer: () => void; aoContinuar: () => void
}) {
  const [falha, setFalha] = useState<string | null>(null)
  const titulo = useRef<HTMLParagraphElement>(null)
  useLayoutEffect(() => titulo.current?.focus(), [])
  const { gravada } = registro
  const desfazer = () =>
    desfazerRegistro(registro).then(aoDesfazer, (erro: unknown) => setFalha(mensagem(erro)))
  return (
    <div className="registro">
      <p ref={titulo} tabIndex={-1} role="status" className="registro-salvo">
        {placarDe(gravada)}
      </p>
      <p>{jaJogada(gravada) ? 'Jogo salvo.' : 'Jogo marcado. Falta o placar: ele espera por você em Temporada.'}</p>
      {falha && <p className="falha" role="alert">{falha}</p>}
      <div className="acoes">
        <Botao tipo="principal" onClick={aoFechar}>Concluir</Botao>
        <BotaoLink href={`#/temporada/jogo/${gravada.id}`} onClick={aoFechar}>Ver jogo</BotaoLink>
        <Botao onClick={() => void desfazer()}>Desfazer</Botao>
        <Botao tipo="discreto" onClick={aoContinuar}>Registrar outro</Botao>
      </div>
    </div>
  )
}

interface PropriedadesDoFormulario extends Aberto {
  acao?: ReactNode
  aoAbrir: (escolha: string | 'novo' | undefined, levar?: Levado) => void
  aoSalvar: (d: Desfazer) => void
}

function Formulario({ dados, partida, campos: iniciais, original, recuperado, acao, aoAbrir, aoSalvar }: PropriedadesDoFormulario) {
  const id = useId()
  const formulario = useRef<HTMLFormElement>(null)
  const [campos, setCampos] = useState(iniciais)
  const [erros, setErros] = useState<Erros>({})
  const [falha, setFalha] = useState<string | null>(null)
  const [mostrarRecuperado, setMostrarRecuperado] = useState(recuperado)
  const [repetidoAoSalvar, setRepetidoAoSalvar] = useState<Partida | null>(null)
  /** A temporada que a data abriria, à espera da confirmação. */
  const [outraTemporada, setOutraTemporada] = useState<{ nova: string; aviso: string; exigirPlacar: boolean } | null>(null)
  const [salvando, setSalvando] = useState(false)
  // Onde pôr o foco depois de desenhar o aviso ou o erro. Um temporizador pode disparar antes do desenho.
  const focar = useRef<string | null>(null)
  useLayoutEffect(() => {
    const alvo = focar.current && formulario.current?.querySelector<HTMLElement>(focar.current)
    if (!alvo) return
    focar.current = null
    alvo.focus()
  })
  const partidaId = partida?.id ?? null
  const doSave = partida?.chaveSave != null
  const semAutores = doSave && partida.atuacoes.length > 0

  const conhecidas = useMemo(() => competicoesConhecidas(dados.partidas), [dados])
  const adversarios = useMemo(() => adversariosConhecidos(dados), [dados])
  const elenco = useMemo(() => dados.jogadores.filter((j) => j.noElenco), [dados])
  const chaveDe = useMemo(() => chavesDaPartida(partida, dados), [partida, dados])
  const encerrada = partida && dados.temporadas.find((t) => t.id === partida.temporadaId)?.encerrada

  // O foco vai ao primeiro campo que falta.
  useLayoutEffect(() => {
    const alvo = doSave ? '[data-completar]' : campos.adversario ? '[name="golsPro"]' : '[name="adversario"]'
    formulario.current?.querySelector<HTMLElement>(alvo)?.focus()
  }, [])

  // Rascunho automático: a cada pausa e ao fechar, desde que algo tenha mudado.
  const pendente = useRef<Campos | null>(null)
  const guardar = useCallback(() => {
    const valor = pendente.current
    pendente.current = null
    if (!valor) return
    const igual = JSON.stringify(valor) === JSON.stringify(original)
    ;(igual ? apagarRascunho(partidaId) : guardarRascunho(partidaId, valor)).catch((erro: unknown) =>
      setFalha(`O rascunho não foi guardado. ${mensagem(erro)}`),
    )
  }, [original, partidaId])
  useEffect(() => {
    if (campos === iniciais) return
    pendente.current = campos
    const espera = setTimeout(guardar, 300)
    return () => clearTimeout(espera)
  }, [campos, iniciais, guardar])
  useEffect(() => {
    window.addEventListener('pagehide', guardar)
    return () => {
      window.removeEventListener('pagehide', guardar)
      guardar()
    }
  }, [guardar])

  function mudar(mudanca: Partial<Campos>, ...nomes: string[]) {
    setCampos((atuais) => ({ ...atuais, ...mudanca }))
    setErros((atuais) => Object.fromEntries(Object.entries(atuais).filter(([n]) => !nomes.includes(n))))
    setRepetidoAoSalvar(null)
    setOutraTemporada(null)
  }

  const repetido = repetidoAoSalvar ?? (doSave ? null : jogoRepetido(
    { id: partidaId ?? '', data: campos.data || null, adversario: campos.adversario, mando: campos.mando, tipo: campos.tipo, temporadaId: partida?.temporadaId ?? dados.atual.id },
    dados.partidas,
  ))

  async function salvar(exigirPlacar: boolean, confirmada = false) {
    if (salvando) return
    // Um rascunho pode trazer valor de campo que não aparece mais.
    const visiveis = { ...campos, posicao: pedePosicao ? campos.posicao : original.posicao, gols: todos.length === 0 ? [] : campos.gols }
    const resultado = paraPartida(visiveis, partida, exigirPlacar, chaveDe)
    if ('erros' in resultado) {
      // O campo pode estar numa parte que só abre com este desenho.
      focar.current = '[aria-invalid="true"]'
      setErros(resultado.erros)
      return
    }
    setSalvando(true)
    setFalha(null)
    // Um rascunho gravado durante o salvamento sobraria depois dele.
    pendente.current = null
    try {
      const mudouPosicao = !doSave && visiveis.posicao.trim() !== original.posicao
      const desfazer = await emTransacao(async () => {
        const feito = await registrarJogo(resultado.partida, mudouPosicao ? resultado.posicao : undefined, confirmada)
        await apagarRascunho(partidaId)
        return feito
      })
      aoSalvar(desfazer)
    } catch (erro) {
      setSalvando(false)
      pendente.current = campos
      if (erro instanceof ErroJogoRepetido) {
        focar.current = '.registro-repetido button'
        setRepetidoAoSalvar(erro.existente)
      } else if (erro instanceof ErroOutraTemporada) {
        focar.current = '.registro-outra button'
        setOutraTemporada({ nova: erro.nova, aviso: erro.message, exigirPlacar })
      } else setFalha(`O jogo não foi salvo. ${mensagem(erro)}`)
    }
  }

  const aoEnviar = (evento: FormEvent) => {
    evento.preventDefault()
    void salvar(true)
  }

  const descartar = () => {
    pendente.current = null
    void apagarRascunho(partidaId).then(() => aoAbrir(partidaId ?? undefined))
  }

  // Corrigir um jogo já disputado não é registrar outro: nada passa dele para o repetido, e o rascunho fica com ele.
  const corrigindo = partida !== null && jaJogada(partida)
  const abrirRepetido = (existente: Partida) => {
    if (corrigindo) {
      guardar()
      aoAbrir(existente.id)
      return
    }
    pendente.current = null
    aoAbrir(existente.id, { campos, de: partidaId })
  }

  // Campos.
  const erroDe = (nome: string) => erros[nome] && <p id={`${id}-${nome}-erro`} className="falha">{erros[nome]}</p>
  const ligar = (nome: string) => ({
    id: `${id}-${nome}`, name: nome, 'aria-invalid': erros[nome] ? true : undefined,
    'aria-describedby': erros[nome] ? `${id}-${nome}-erro` : undefined,
  })
  const simples = (nome: 'adversario' | 'data' | 'rodada' | 'posicao' | 'golsPro' | 'golsContra' | 'competicao') => ({
    ...ligar(nome), className: 'controle', autoComplete: 'off', value: campos[nome],
    onChange: (e: { target: { value: string } }) => mudar({ [nome]: e.target.value }, nome),
  })
  const campo = (nome: string, rotulo: string, controle: ReactNode) => (
    <div className="campo-formulario">
      <label htmlFor={`${id}-${nome}`}>{rotulo}</label>
      {controle}
      {erroDe(nome)}
    </div>
  )

  // Quem jogou vem primeiro nas listas.
  const jogaram = new Set(partida?.atuacoes.map((a) => a.jogadorId))
  for (const jogador of Object.values(campos.escalacao?.titulares ?? {})) if (jogador !== null) jogaram.add(jogador)
  const nomeDo = (jogador: number) => dados.nomes.get(chaveDe(jogador) ?? '') ?? `Jogador ${jogador}`
  const citados = [
    ...campos.gols.flatMap((g) => [g.autor, g.assistencia]), ...campos.cartoes.map((c) => c.jogador), ...campos.lesoes.map((l) => l.jogador),
  ].filter(Boolean).map(Number)
  const todos = [...new Set([...elenco.map((j) => j.jogadorId), ...jogaram, ...citados])]
    .sort((a, b) => nomeDo(a).localeCompare(nomeDo(b), 'pt-BR'))
  const opcoes = (lista: number[]) => lista.map((j) => <option key={j} value={j}>{nomeDo(j)}</option>)
  const emGrupos = (
    <>
      {jogaram.size > 0 && <optgroup label={semAutores ? 'Jogaram' : 'Escalados'}>{opcoes(todos.filter((j) => jogaram.has(j)))}</optgroup>}
      {todos.some((j) => !jogaram.has(j)) && (
        <optgroup label={jogaram.size > 0 ? 'Outros do elenco' : 'Elenco'}>{opcoes(todos.filter((j) => !jogaram.has(j)))}</optgroup>
      )}
    </>
  )
  const escolha = (nome: string, rotulo: string, valor: string, vazio: string, aoMudar: (v: string) => void) =>
    campo(nome, rotulo, (
      <select {...ligar(nome)} className="controle" value={valor} onChange={(e) => aoMudar(e.target.value)}>
        <option value="">{vazio}</option>
        {emGrupos}
      </select>
    ))
  const minuto = (nome: string, valor: string, aoMudar: (v: string) => void) =>
    campo(nome, 'Minuto', (
      <input {...ligar(nome)} className="controle" inputMode="numeric" autoComplete="off" value={valor} onChange={(e) => aoMudar(e.target.value)} />
    ))

  const linhasDeGol = semAutores || todos.length === 0 ? 0 : quantosGols(campos.golsPro)
  const golEm = (i: number) => campos.gols[i] ?? { autor: '', assistencia: '', minuto: '' }
  const mudarGol = (i: number, mudanca: Partial<Campos['gols'][number]>) =>
    mudar({
      gols: Array.from({ length: Math.max(campos.gols.length, i + 1) }, (_, k) => (k === i ? { ...golEm(k), ...mudanca } : golEm(k))),
    }, `gols.${i}.autor`, `gols.${i}.assistencia`, `gols.${i}.minuto`)

  const naLiga = campos.tipo === 'liga'
  const temporada = dados.temporadas.find((t) => t.id === (partida?.temporadaId ?? dados.atual.id))!
  const pedePosicao = naLiga && posicaoNaLiga(dados.classificacoes, temporada).origem === 'digitada'
  const tem = (prefixo: string) => Object.keys(erros).some((n) => n.startsWith(prefixo))
  const competicao = campos.outra ? 'outra' : `${campos.tipo}|${campos.competicao}`
  const listaDeCompeticoes = conhecidas.some((c) => `${c.tipo}|${c.competicao}` === competicao) || campos.outra
    ? conhecidas : [{ competicao: campos.competicao, tipo: campos.tipo }, ...conhecidas]

  return (
    <form
      ref={formulario}
      className="formulario registro"
      noValidate
      onSubmit={aoEnviar}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          void salvar(true)
        }
      }}
    >
      {encerrada && <p className="aviso">Esta temporada está encerrada. Reabra a temporada, em Temporada, para mudar os jogos dela.</p>}
      {mostrarRecuperado && (
        <div className="aviso" role="status">
          <p>Você tinha começado este registro. O que digitou está aqui.</p>
          <Botao onClick={() => { setMostrarRecuperado(false); descartar() }}>Descartar rascunho</Botao>
        </div>
      )}

      {doSave ? (
        <div className="registro-dosave">
          <p>
            {partida.competicao}, {ondeEQuando(partida)}. <Rotulo natureza="jogo" entrada="importada" />
          </p>
          {partida.adversario === SEM_NOME && campo('adversario', 'Adversário', <input {...simples('adversario')} />)}
        </div>
      ) : (
        <>
          {campo('adversario', 'Adversário', (
            <>
              <input {...simples('adversario')} list={`${id}-adversarios`} />
              <datalist id={`${id}-adversarios`}>{adversarios.map((nome) => <option key={nome} value={nome} />)}</datalist>
            </>
          ))}
          <div className="par">
            <fieldset className="mando">
              <legend>Mando</legend>
              {(['casa', 'fora'] as const).map((mando) => (
                <label key={mando}>
                  <input type="radio" name="mando" checked={campos.mando === mando} onChange={() => mudar({ mando })} />
                  <span>{mando === 'casa' ? 'Em casa' : 'Fora'}</span>
                </label>
              ))}
            </fieldset>
            {campo('escolha', 'Competição', (
              <select
                {...ligar('escolha')}
                className="controle"
                value={competicao}
                onChange={(e) => {
                  const conhecida = listaDeCompeticoes.find((c) => `${c.tipo}|${c.competicao}` === e.target.value)
                  mudar(conhecida ? { ...conhecida, outra: false } : { outra: true, competicao: '', tipo: 'copa' }, 'competicao')
                }}
              >
                {listaDeCompeticoes.map((c) => <option key={`${c.tipo}|${c.competicao}`} value={`${c.tipo}|${c.competicao}`}>{c.competicao}</option>)}
                <option value="outra">Outra competição</option>
              </select>
            ))}
          </div>
          {campos.outra && (
            <div className="par">
              {campo('competicao', 'Nome da competição', <input {...simples('competicao')} />)}
              {campo('tipo', 'Tipo', (
                <select {...ligar('tipo')} className="controle" value={campos.tipo} onChange={(e) => mudar({ tipo: e.target.value as Campos['tipo'] })}>
                  <option value="liga">Liga</option>
                  <option value="copa">Copa</option>
                  <option value="amistoso">Amistoso</option>
                </select>
              ))}
            </div>
          )}
        </>
      )}

      {repetido && (
        <div className="aviso registro-repetido" role="status">
          <p>
            Já existe este jogo{repetido.chaveSave ? ', vindo do save' : ''}: {placarDe(repetido)}, {ondeEQuando(repetido)}.
            {!campos.data && ' Se for outro, informe a data dele.'}
          </p>
          <Botao onClick={() => abrirRepetido(repetido)}>{corrigindo ? 'Abrir esse jogo' : jaJogada(repetido) ? 'Completar esse jogo' : 'Pôr o placar nesse jogo'}</Botao>
        </div>
      )}

      <div className="registro-placar sobre-azul">
        {(['golsPro', 'golsContra'] as const).map((nome) => {
          const time = nome === 'golsPro' ? 'Tenerife' : campos.adversario.trim() || 'Adversário'
          return (
            <div key={nome} className={nome === 'golsContra' ? 'placar-outro' : undefined}>
              {doSave ? <span className="registro-time">{time}</span> : (
                <label className="registro-time" htmlFor={`${id}-${nome}`}><span className="so-leitor">Gols: </span>{time}</label>
              )}
              {doSave ? <b>{partida[nome]}</b> : (
                <input {...simples(nome)} inputMode="numeric" maxLength={2} onFocus={(e) => e.target.select()} />
              )}
            </div>
          )
        })}
      </div>
      {erroDe('golsPro')}
      {erroDe('golsContra')}

      {linhasDeGol > 0 && (
        <fieldset className="registro-gols">
          <legend>Gols do Tenerife, se quiser</legend>
          {Array.from({ length: linhasDeGol }, (_, i) => (
            <div key={i} className="registro-linha">
              {escolha(`gols.${i}.autor`, `${i + 1}º gol`, golEm(i).autor, 'Autor', (autor) => mudarGol(i, { autor }))}
              {escolha(`gols.${i}.assistencia`, 'Assistência', golEm(i).assistencia, 'Ninguém', (assistencia) => mudarGol(i, { assistencia }))}
              {minuto(`gols.${i}.minuto`, golEm(i).minuto, (m) => mudarGol(i, { minuto: m }))}
            </div>
          ))}
        </fieldset>
      )}

      {!doSave && (
        <Parte titulo={naLiga ? 'Data, rodada e posição' : 'Data'} resumo={campos.data ? diaEMes(campos.data) : null} abrir={tem('data') || tem('rodada') || tem('posicao')}>
          <div className="par">
            {campo('data', 'Data na carreira', <input {...simples('data')} type="date" />)}
            {naLiga && campo('rodada', 'Rodada', <input {...simples('rodada')} inputMode="numeric" />)}
            {pedePosicao && campo('posicao', 'Posição na tabela', <input {...simples('posicao')} inputMode="numeric" />)}
          </div>
        </Parte>
      )}

      <Parte titulo="Cartões e lesões" completar={doSave} resumo={contar(campos)} abrir={tem('cartoes') || tem('lesoes')}>
        {campos.cartoes.map((c, i) => {
          const trocar = (mudanca: Partial<typeof c>) =>
            mudar({ cartoes: campos.cartoes.map((x, k) => (k === i ? { ...x, ...mudanca } : x)) }, `cartoes.${i}.jogador`, `cartoes.${i}.minuto`)
          return (
            <div key={i} className="registro-linha">
              {escolha(`cartoes.${i}.jogador`, 'Cartão para', c.jogador, 'Escolher', (jogador) => trocar({ jogador }))}
              {campo(`cartoes.${i}.cor`, 'Cor', (
                <select {...ligar(`cartoes.${i}.cor`)} className="controle" value={c.cor} onChange={(e) => trocar({ cor: e.target.value as typeof c.cor })}>
                  <option value="amarelo">Amarelo</option>
                  <option value="vermelho">Vermelho</option>
                </select>
              ))}
              {minuto(`cartoes.${i}.minuto`, c.minuto, (m) => trocar({ minuto: m }))}
              <Botao tipo="discreto" onClick={() => { mudar({ cartoes: campos.cartoes.filter((_, k) => k !== i) }); setErros({}) }}>Remover cartão</Botao>
            </div>
          )
        })}
        {campos.lesoes.map((l, i) => {
          const trocar = (mudanca: Partial<typeof l>) =>
            mudar({ lesoes: campos.lesoes.map((x, k) => (k === i ? { ...x, ...mudanca } : x)) }, `lesoes.${i}.jogador`)
          return (
            <div key={i} className="registro-linha registro-lesao">
              {escolha(`lesoes.${i}.jogador`, 'Lesão de', l.jogador, 'Escolher', (jogador) => trocar({ jogador }))}
              {campo(`lesoes.${i}.descricao`, 'O que foi', (
                <input {...ligar(`lesoes.${i}.descricao`)} className="controle" autoComplete="off" maxLength={200} value={l.descricao} onChange={(e) => trocar({ descricao: e.target.value })} />
              ))}
              <Botao tipo="discreto" onClick={() => { mudar({ lesoes: campos.lesoes.filter((_, k) => k !== i) }); setErros({}) }}>Remover lesão</Botao>
            </div>
          )
        })}
        <div className="acoes">
          <Botao onClick={() => mudar({ cartoes: [...campos.cartoes, { jogador: '', cor: 'amarelo', minuto: '' }] })}>Adicionar cartão</Botao>
          <Botao onClick={() => mudar({ lesoes: [...campos.lesoes, { jogador: '', descricao: '' }] })}>Adicionar lesão</Botao>
        </div>
      </Parte>

      {elenco.length > 0 && (
        <Parte titulo="Escalação" resumo={campos.escalacao?.formacao ?? null}>
          <Escalacao
            valor={campos.escalacao}
            aoMudar={(escalacao) => mudar({ escalacao })}
            dados={dados}
            jogadores={todos}
            nomeDo={nomeDo}
          />
        </Parte>
      )}

      <Parte titulo="Observação" resumo={campos.observacao.trim() ? 'escrita' : null}>
        {campo('observacao', 'O que vale lembrar deste jogo', (
          <textarea {...ligar('observacao')} className="controle" rows={3} maxLength={2000} value={campos.observacao} onChange={(e) => mudar({ observacao: e.target.value })} />
        ))}
      </Parte>

      <div className="registro-pe">
        {falha && <p className="falha" role="alert">{falha}</p>}
        {outraTemporada && (
          <div className="aviso registro-outra" role="alert">
            <p>{outraTemporada.aviso} Se o ano estiver errado, corrija a data.</p>
            <div className="acoes">
              <Botao
                onClick={() => {
                  setOutraTemporada(null)
                  const data = formulario.current?.querySelector<HTMLElement>('[name="data"]')
                  data?.closest('details')?.setAttribute('open', '')
                  data?.focus()
                }}
              >
                Corrigir a data
              </Botao>
              <Botao onClick={() => void salvar(outraTemporada.exigirPlacar, true)}>Começar {outraTemporada.nova} e salvar</Botao>
            </div>
          </div>
        )}
        <div className="acoes">
          <Botao type="submit" tipo="principal" disabled={salvando || !!encerrada} title="Atalho: Enter ou Ctrl+Enter">Salvar jogo</Botao>
          {!doSave && !(partida && jaJogada(partida)) && (
            <Botao onClick={() => void salvar(false)} disabled={salvando} title="Guarda o jogo sem placar">Completar depois</Botao>
          )}
          {partida && !jaJogada(partida) && <Botao tipo="discreto" onClick={() => aoAbrir('novo')}>Registrar outro jogo</Botao>}
          {acao}
        </div>
      </div>
    </form>
  )
}

/** Quem é o dono de cada ID: vale o que o jogo já guardou; depois, quem está no elenco. */
function chavesDaPartida(partida: Partida | null, { jogadores }: DadosDaTemporada): (id: number) => string | undefined {
  const chaves = new Map<number, string>()
  for (const j of [...jogadores].sort((a, b) => Number(a.noElenco) - Number(b.noElenco))) chaves.set(j.jogadorId, j.id)
  const por = (id: number | null, chave: string | null | undefined) => void (id !== null && chave && chaves.set(id, chave))
  for (const [vaga, id] of Object.entries(partida?.escalacao?.titulares ?? {})) por(id, partida?.escalacao?.jogadorChaves?.[vaga])
  for (const r of [...(partida?.cartoes ?? []), ...(partida?.lesoes ?? []), ...(partida?.gols ?? []), ...(partida?.atuacoes ?? [])]) por(r.jogadorId, r.jogadorChave)
  for (const g of partida?.gols ?? []) por(g.assistenciaId, g.assistenciaChave)
  return (id) => chaves.get(id)
}

function contar({ cartoes, lesoes }: Campos): string | null {
  const partes = [
    cartoes.length > 0 && `${cartoes.length} ${cartoes.length === 1 ? 'cartão' : 'cartões'}`,
    lesoes.length > 0 && `${lesoes.length} ${lesoes.length === 1 ? 'lesão' : 'lesões'}`,
  ].filter(Boolean)
  return partes.length > 0 ? partes.join(', ') : null
}

/** Parte opcional do formulário, fechada até alguém precisar dela. `abrir` a força: há um erro dentro. */
function Parte({ titulo, resumo, abrir = false, completar = false, children }: {
  titulo: string; resumo: string | null; abrir?: boolean; completar?: boolean; children: ReactNode
}) {
  const [aberta, setAberta] = useState(false)
  return (
    <details className="registro-parte" open={aberta || abrir} onToggle={(e) => setAberta(e.currentTarget.open)}>
      <summary data-completar={completar || undefined}>
        <strong>{titulo}</strong> {resumo && <span>{resumo}</span>}
      </summary>
      {children}
    </details>
  )
}

function Escalacao({ valor, aoMudar, dados, jogadores, nomeDo }: {
  valor: Campos['escalacao']
  aoMudar: (v: Campos['escalacao']) => void
  dados: DadosDaTemporada
  jogadores: number[]
  nomeDo: (id: number) => string
}) {
  const id = useId()
  const doElenco = dados.jogadores.filter((j) => j.noElenco)
  if (!valor) {
    const ultima = ultimaEscalacao(dados.partidas, dados.taticas, new Set(doElenco.map((j) => j.jogadorId)))
    return (
      <>
        <p className="ausente">Nenhuma escalação neste jogo.</p>
        <Botao onClick={() => aoMudar(ultima ?? { formacao: '4-4-2', titulares: {} })}>
          {ultima ? 'Usar a última escalação' : 'Montar escalação'}
        </Botao>
      </>
    )
  }
  const { formacao, titulares } = valor
  function trocarFormacao(nova: Formacao) {
    const emCampo = new Set(Object.values(titulares))
    const candidatos = doElenco.filter((j) => emCampo.has(j.jogadorId)).map(dadosDe)
    aoMudar({ formacao: nova, titulares: preencherVagas(FORMACOES[nova], titulares, candidatos, dados.pesos, true) })
  }
  return (
    <div className="registro-escalacao">
      <label htmlFor={`${id}-formacao`}>Formação</label>
      <select id={`${id}-formacao`} className="controle" value={formacao} onChange={(e) => trocarFormacao(e.target.value as Formacao)}>
        {NOMES_DAS_FORMACOES.map((f) => <option key={f}>{f}</option>)}
      </select>
      {FORMACOES[formacao].map((vaga) => (
        <div key={vaga.chave} className="registro-vaga">
          <label htmlFor={`${id}-${vaga.chave}`}>{nomeDaVaga(vaga)}</label>
          <select
            id={`${id}-${vaga.chave}`}
            className="controle"
            value={titulares[vaga.chave] ?? ''}
            onChange={(e) => aoMudar({
              formacao,
              titulares: e.target.value ? escalar(titulares, vaga.chave, Number(e.target.value)) : { ...titulares, [vaga.chave]: null },
            })}
          >
            <option value="">Ninguém</option>
            {jogadores.map((j) => <option key={j} value={j}>{nomeDo(j)}</option>)}
          </select>
        </div>
      ))}
      <Botao tipo="discreto" onClick={() => aoMudar(null)}>Tirar a escalação</Botao>
    </div>
  )
}
