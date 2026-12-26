// Registrar uma transferência, ou completar uma já registrada. O alerta da filosofia avisa e deixa seguir.
import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { chaveJogador, novoRegistro, type Alerta, type DadosJogador, type Transferencia } from '../../dados/modelos'
import {
  alertasDaMudanca, alertasDaTransferencia, apagarTransferencia, mudarTransferencia, registrarTransferencia,
} from '../../dados/transferencias'
import { useRepo } from '../../dados/useRepo'
import { nomeDe, procurarPorNome } from '../../dominio/busca'
import { inicioDaTemporada, janelaDe } from '../../dominio/calendario'
import { diaEMes } from '../../dominio/datas'
import { idade } from '../../dominio/encaixe'
import { deduzirNaVerba, registrosParecidos } from '../../dominio/negocios'
import { PRIMEIRA_TEMPORADA, temporadaNova } from '../../dominio/temporada'
import { Botao, BotaoLink } from '../../ui/Botao'
import { carregarNegociacoes, TIPOS_DE_NEGOCIO, type DadosDasNegociacoes } from './dadosNegociacoes'
import './negociacoes.css'
import './mercado.css'
import { CampoNumero, clubeDe, Controle, siglas } from './partes'

interface Propriedades {
  /** O registro a completar; sem ele, é um novo. */
  existente?: Transferencia
  aoFechar: () => void
  /** Outra ação no pé do formulário. */
  acao?: ReactNode
}

export function FormularioTransferencia(props: Propriedades) {
  const { dados, erro } = useRepo(carregarNegociacoes)
  // Cada "Registrar outra" começa um formulário limpo.
  const [vez, setVez] = useState(0)
  /** O registro que já existia e passou a ser completado, com o que já tinha sido digitado. */
  const [completando, setCompletando] = useState<Transferencia>()
  if (!dados) {
    return (
      <div className="transferencia" data-foco-inicial tabIndex={-1}>
        {erro ? <p className="falha" role="alert">Não foi possível ler os dados. {erro.message}</p> : <p className="ausente">Abrindo os jogadores.</p>}
        {props.acao}
      </div>
    )
  }
  return (
    <Formulario
      key={completando?.id ?? vez}
      dados={dados}
      {...props}
      existente={completando ?? props.existente}
      completando={completando !== undefined}
      aoCompletar={setCompletando}
      aoRecomecar={() => {
        setCompletando(undefined)
        setVez(vez + 1)
      }}
    />
  )
}

const TIPOS_POR_SENTIDO = {
  entrada: ['compra', 'emprestimo', 'livre'],
  saida: ['venda', 'emprestimo', 'livre'],
} as const

const OUTRO = 'outro'
const mensagem = (erro: unknown) => (erro instanceof Error ? erro.message : 'Recarregue a página e tente de novo.')

function Formulario({
  dados, existente, completando, aoFechar, acao, aoRecomecar, aoCompletar,
}: Propriedades & {
  completando: boolean
  dados: DadosDasNegociacoes; aoRecomecar: () => void; aoCompletar: (registro: Transferencia) => void
}) {
  const { elenco, deFora, moeda } = dados
  const [sentido, setSentido] = useState<Transferencia['sentido']>(existente?.sentido ?? 'entrada')
  const [tipo, setTipo] = useState<Transferencia['tipo']>(existente?.tipo ?? 'compra')
  const [nome, setNome] = useState('')
  const [escolhido, setEscolhido] = useState<DadosJogador | null>(null)
  const [quemSai, setQuemSai] = useState('')
  const [clube, setClube] = useState(existente?.clube ?? '')
  const [valor, setValor] = useState(existente?.valor ?? null)
  const [salario, setSalario] = useState(existente?.salario ?? null)
  const [data, setData] = useState(existente?.data ?? dados.hoje)
  const [justificativa, setJustificativa] = useState(existente?.justificativa ?? '')
  const [alertas, setAlertas] = useState<Alerta[] | null>(null)
  const [erro, setErro] = useState<{ campo: 'jogador' | 'data' | 'verba' | null; texto: string } | null>(null)
  const [salvo, setSalvo] = useState<{ alertas: number } | null>(null)
  const [apagando, setApagando] = useState(false)
  /** A resposta do usuário sobre a verba; sem ela, vale a do registro ou a dedução. */
  const [naVerbaEscolhida, setNaVerbaEscolhida] = useState<boolean | null>(null)
  const ocupado = useRef(false)
  const formulario = useRef<HTMLFormElement>(null)
  const topo = useRef<HTMLParagraphElement>(null)

  const entrada = sentido === 'entrada'
  const comValor = tipo === 'compra' || tipo === 'venda'
  const digitado = entrada || quemSai === OUTRO
  const jogador = entrada ? escolhido : (elenco.find((j) => String(j.id) === quemSai) ?? null)
  // Quem o save já pôs no elenco e ninguém registrou como chegada também pode ser escolhido.
  const registrados = new Set(
    dados.transferencias
      .filter((t) => t.sentido === 'entrada' && inicioDaTemporada(t.data) === inicioDaTemporada(data || dados.hoje))
      .map((t) => t.jogadorChave),
  )
  const chegaveis = [...deFora, ...elenco.filter((j) => !registrados.has(chaveJogador(j.id, j.nascimento)))]
  const achados = !existente && entrada && !escolhido ? procurarPorNome(chegaveis, nome, 5) : []

  const quem = existente ? existente.nome ?? '' : jogador ? nomeDe(jogador) : digitado ? nome.trim() : ''
  const { save } = dados.verba
  // O que veio do save, ou foi registrado antes dele, a verba dele já conta: não há o que perguntar.
  const contado = !!save && !!existente && (existente.entrada === 'importada' || existente.criadoEm < save.criadoEm)
  const deducao = deduzirNaVerba(
    existente
      ? { ...existente, tipo }
      : {
          id: '', sentido, tipo, nome: quem, jogadorId: jogador?.id ?? 0,
          jogadorChave: jogador ? chaveJogador(jogador.id, jogador.nascimento) : undefined,
        },
    dados.verba,
  )
  /** Null: ninguém sabe ainda, e o usuário precisa responder. */
  const naVerba = naVerbaEscolhida ?? existente?.naVerbaDoSave ?? (deducao.duvida ? null : deducao.sim)
  const pergunta = save && !contado && comValor
  const marca = save && !contado && naVerba !== null ? { naVerbaDoSave: naVerba } : {}

  // Cada passo tem um conteúdo novo: o foco acompanha.
  useLayoutEffect(() => {
    if (alertas || salvo) topo.current?.focus()
  }, [alertas, salvo])

  function semResposta(): boolean {
    if (!pergunta || naVerba !== null) return false
    setErro({ campo: 'verba', texto: 'Escolha se a verba do último save já conta este negócio.' })
    return true
  }

  function montar(): Transferencia | null {
    if (existente) {
      if (data !== existente.data && inicioDaTemporada(data) !== inicioDaTemporada(existente.data)) {
        setErro({ campo: 'data', texto: 'Use uma data da mesma temporada; para mudar de temporada, apague e registre de novo.' })
        return null
      }
      if (semResposta()) return null
      return {
        ...existente, ...marca, tipo, clube: clube.trim() || null, valor: comValor ? valor : null,
        ...(data !== existente.data && { data, janela: janelaDe(data) }),
        salario: entrada ? salario : existente.salario, justificativa: justificativa.trim() || null,
      }
    }
    if (!quem) {
      setErro({ campo: 'jogador', texto: 'Diga quem é o jogador.' })
      return null
    }
    if (!data || data < PRIMEIRA_TEMPORADA) {
      setErro({ campo: 'data', texto: 'Use uma data a partir de 1º de julho de 2026.' })
      return null
    }
    if (semResposta()) return null
    const inicio = inicioDaTemporada(data)
    return {
      ...novoRegistro('jogo', 'manual'),
      ...marca,
      jogadorId: jogador?.id ?? 0,
      ...(jogador && { jogadorChave: chaveJogador(jogador.id, jogador.nascimento) }),
      nome: quem,
      sentido,
      tipo,
      valor: comValor ? valor : null,
      salario: entrada ? salario : null,
      clube: clube.trim() || null,
      data,
      temporadaId: (dados.temporadas.find((t) => inicioDaTemporada(t.inicio) === inicio) ?? temporadaNova(inicio)).id,
      janela: janelaDe(data),
      justificativa: justificativa.trim() || null,
    }
  }

  async function seguir(confirmado: boolean) {
    if (ocupado.current) return
    const t = montar()
    if (!t) {
      setTimeout(() => formulario.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }
    ocupado.current = true
    setErro(null)
    const opcoes = { jogador: jogador ?? undefined }
    try {
      if (!confirmado) {
        const avisos = existente ? await alertasDaMudanca(t) : await alertasDaTransferencia(t, opcoes)
        if (avisos.length > 0) {
          setAlertas(avisos)
          return
        }
      }
      if (existente) {
        await mudarTransferencia(t)
        aoFechar()
      } else {
        const feitos = await registrarTransferencia(t, opcoes)
        setAlertas(null)
        setSalvo({ alertas: feitos.length })
      }
    } catch (falha) {
      setErro({ campo: null, texto: `A transferência não foi salva. ${mensagem(falha)}` })
    } finally {
      ocupado.current = false
    }
  }

  const enviar = (evento: FormEvent) => {
    evento.preventDefault()
    void seguir(alertas !== null)
  }

  if (salvo) {
    return (
      <div className="transferencia">
        <p ref={topo} tabIndex={-1} role="status" className="transferencia-salva">Transferência registrada</p>
        <p>
          {salvo.alertas > 0 && 'O alerta ficou guardado e entra na História. '}
          O elenco muda quando você importar o próximo save.
        </p>
        <div className="acoes">
          <Botao tipo="principal" onClick={aoFechar}>Concluir</Botao>
          <BotaoLink href="#/mercado/negociacoes" onClick={aoFechar}>Ver negociações</BotaoLink>
          <Botao tipo="discreto" onClick={aoRecomecar}>Registrar outra</Botao>
        </div>
      </div>
    )
  }

  const parecidos = !existente && data
    ? registrosParecidos(
        {
          jogadorId: jogador?.id ?? 0, jogadorChave: jogador ? chaveJogador(jogador.id, jogador.nascimento) : undefined,
          nome: jogador ? nomeDe(jogador) : digitado ? nome : '', sentido, tipo, data,
        },
        dados.transferencias,
        dados.verba.apelidosDe,
      )
    : []
  const parecido = (parecidos.find((p) => p.certo) ?? parecidos[0])?.t
  /** Passa para o registro que já existia, sem perder o que foi digitado agora e faltava nele. */
  const completar = (t: Transferencia) => {
    // Uma compra ou venda com valor, completando um registro sem custo ou empréstimo, leva o tipo junto.
    const comDinheiro = t.tipo === 'compra' || t.tipo === 'venda'
    aoCompletar({
      ...t,
      tipo: !comDinheiro && comValor && valor !== null ? tipo : t.tipo,
      ...(data !== dados.hoje && { data, janela: janelaDe(data) }),
      ...(naVerbaEscolhida !== null && { naVerbaDoSave: naVerbaEscolhida }),
      valor: t.valor ?? (comValor ? valor : null), salario: t.salario ?? (entrada ? salario : null),
      clube: t.clube ?? (clube.trim() || null), justificativa: t.justificativa ?? (justificativa.trim() || null),
    })
  }
  const repeticao = parecido && (
    <div className="transferencia-apagar">
      <p>
        Já há um registro de {parecido.nome ?? 'um jogador'} nesta temporada. Se for o mesmo negócio, registrar outro
        contaria duas vezes.
      </p>
      <div className="acoes">
        <Botao tipo="principal" onClick={() => completar(parecido)}>Completar o registro existente</Botao>
        <Botao type="submit">Registrar outro</Botao>
      </div>
    </div>
  )

  if (alertas) {
    return (
      <form className="transferencia" onSubmit={enviar}>
        <p ref={topo} tabIndex={-1} className="transferencia-titulo">
          {alertas.length === 1 ? 'Um alerta da filosofia' : `${alertas.length} alertas da filosofia`}
        </p>
        <ul className="alertas">
          {alertas.map((a) => <li key={a.id}>{a.mensagem}</li>)}
        </ul>
        <p>A decisão é sua. Se registrar, o alerta entra na História do clube.</p>
        <Controle rotulo="Justificativa (se quiser)">
          {(id) => (
            <textarea id={id} className="controle" rows={3} maxLength={2000} value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
          )}
        </Controle>
        {erro && <p className="falha" role="alert">{erro.texto}</p>}
        {repeticao}
        <div className="acoes">
          {!parecido && <Botao tipo="principal" type="submit">{existente ? 'Salvar mesmo assim' : 'Registrar mesmo assim'}</Botao>}
          <Botao onClick={() => setAlertas(null)}>Voltar e mudar</Botao>
        </div>
      </form>
    )
  }

  const idadeDele = jogador && data ? idade(jogador, data) : null
  const campoTipo = (
    <Controle rotulo="Tipo">
      {(id) => (
        <select id={id} className="controle" value={tipo} onChange={(e) => setTipo(e.target.value as Transferencia['tipo'])}>
          {TIPOS_POR_SENTIDO[sentido].map((t) => <option key={t} value={t}>{TIPOS_DE_NEGOCIO[t]}</option>)}
        </select>
      )}
    </Controle>
  )
  const campoData = (
    <Controle rotulo="Data no jogo">
      {(id) => (
        <input
          id={id} className="controle" type="date" min={PRIMEIRA_TEMPORADA} value={data}
          aria-invalid={erro?.campo === 'data' || undefined}
          onChange={(e) => { setData(e.target.value); setErro(null) }}
        />
      )}
    </Controle>
  )

  return (
    <form ref={formulario} className="transferencia" noValidate onSubmit={enviar}>
      {existente && completando ? (
        <>
          <p><strong>{existente.nome ?? 'Jogador sem nome'}</strong>: {entrada ? 'chegada' : 'saída'}. Confira e salve.</p>
          {campoTipo}
        </>
      ) : existente ? (
        <p>
          <strong>{existente.nome ?? 'Jogador sem nome'}</strong>: {entrada ? 'chegada' : 'saída'},{' '}
          {TIPOS_DE_NEGOCIO[existente.tipo].toLowerCase()}, em {diaEMes(existente.data)}.
        </p>
      ) : (
        <>
          <fieldset className="transferencia-sentido">
            <legend>Movimento</legend>
            {(['entrada', 'saida'] as const).map((s) => (
              <label key={s}>
                <input
                  type="radio" name="sentido" checked={sentido === s} data-foco-inicial={sentido === s || undefined}
                  onChange={() => {
                    setSentido(s)
                    setNaVerbaEscolhida(null)
                    setTipo(TIPOS_POR_SENTIDO[s][0])
                    setErro(null)
                  }}
                />
                {s === 'entrada' ? 'Chegada' : 'Saída'}
              </label>
            ))}
          </fieldset>
          {campoTipo}
          {!entrada && (
            <Controle rotulo="Quem sai">
              {(id) => (
                <select
                  id={id} className="controle" value={quemSai} aria-invalid={(erro?.campo === 'jogador' && quemSai === '') || undefined}
                  onChange={(e) => { setQuemSai(e.target.value); setNaVerbaEscolhida(null); setErro(null) }}
                >
                  <option value="">Escolha o jogador</option>
                  {elenco.map((j) => <option key={j.id} value={j.id}>{nomeDe(j)}</option>)}
                  <option value={OUTRO}>Outro, fora do elenco</option>
                </select>
              )}
            </Controle>
          )}
          {digitado && (
            <Controle rotulo="Nome do jogador">
              {(id) => (
                <input
                  id={id} className="controle" autoComplete="off" maxLength={80}
                  value={escolhido && entrada ? nomeDe(escolhido) : nome}
                  aria-invalid={erro?.campo === 'jogador' || undefined}
                  onChange={(e) => { setNome(e.target.value); setEscolhido(null); setNaVerbaEscolhida(null); setErro(null) }}
                />
              )}
            </Controle>
          )}
          {achados.length > 0 && (
            <ul className="transferencia-achados" aria-label="Jogadores com este nome">
              {achados.map((j) => (
                <li key={`${j.id}:${j.nascimento}`}>
                  <button type="button" onClick={() => { setEscolhido(j); setSalario(j.salario); setClube(clubeDe(j) ?? ''); setErro(null) }}>
                    <strong>{nomeDe(j)}</strong>
                    <span>{[siglas(j), `overall ${j.overall}`, clubeDe(j)].filter(Boolean).join(', ')}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {entrada && (
            <p className="transferencia-nota">
              {escolhido
                ? `${idadeDele === null ? 'Idade não informada' : `${idadeDele} anos`}, overall ${escolhido.overall}. Para trocar, apague o nome.`
                : 'Escolha um nome da lista para conferir também idade e encaixe.'}
            </p>
          )}
        </>
      )}
      <Controle rotulo={entrada ? 'Clube de origem' : 'Clube de destino'}>
        {(id) => <input id={id} className="controle" autoComplete="off" maxLength={80} value={clube} onChange={(e) => setClube(e.target.value)} />}
      </Controle>
      {comValor && <CampoNumero dinheiro rotulo={`Valor (${moeda})`} valor={valor} aoMudar={setValor} dica="Em branco: não informado" />}
      {entrada && <CampoNumero dinheiro rotulo={`Salário por semana (${moeda})`} valor={salario} aoMudar={setSalario} />}
      {(!existente || completando) && campoData}
      {save && comValor && (existente || quem) && (
        contado ? (
          <p className="transferencia-nota">A verba do último save ({diaEMes(save.dataCarreira)}) já conta este negócio.</p>
        ) : (
          <fieldset className="transferencia-sentido">
            <legend>A verba do último save ({diaEMes(save.dataCarreira)}) já conta este negócio?</legend>
            {([true, false] as const).map((sim) => (
              <label key={String(sim)}>
                <input
                  type="radio" name="na-verba" checked={naVerba === sim} aria-invalid={erro?.campo === 'verba' || undefined}
                  onChange={() => { setNaVerbaEscolhida(sim); setErro(null) }}
                />
                {sim ? 'Sim' : 'Não'}
              </label>
            ))}
            <p className="transferencia-nota">
              {naVerbaEscolhida === null && existente?.naVerbaDoSave !== undefined && existente.naVerbaDoSave !== deducao.sim
                ? 'Foi marcado assim no registro.'
                : deducao.motivo}
              {naVerba === null && ' Escolha Sim se ele já tinha saído quando você salvou o jogo.'}
            </p>
          </fieldset>
        )
      )}
      {repeticao}
      {erro && <p className="falha" role="alert">{erro.texto}</p>}
      <div className="acoes">
        {!parecido && <Botao tipo="principal" type="submit">{existente ? 'Salvar registro' : 'Registrar transferência'}</Botao>}
        {existente && !apagando && <Botao tipo="discreto" onClick={() => setApagando(true)}>Apagar registro</Botao>}
        {acao}
      </div>
      {existente && apagando && (
        <div className="transferencia-apagar">
          <p>Apagar o registro de {existente.nome ?? 'um jogador'}? O dinheiro, os alertas e os textos dele saem junto.</p>
          <div className="acoes">
            <Botao
              onClick={() => void apagarTransferencia(existente.id).then(aoFechar, (falha: unknown) => setErro({ campo: null, texto: `O registro não foi apagado. ${mensagem(falha)}` }))}
            >
              Apagar de vez
            </Botao>
            <Botao tipo="discreto" onClick={() => setApagando(false)}>Manter</Botao>
          </div>
        </div>
      )}
    </form>
  )
}
