// A tela principal de Elenco: campo e lista lado a lado; abaixo, observações, mudanças e comparação.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Formacao, Titulares } from '../../dados/modelos'
import { atuaNaPosicao, observar } from '../../dominio/diretor'
import { encaixe, idade, rotuloPotencial } from '../../dominio/encaixe'
import { escalar, lugares, nomeDaVaga, preencherVagas, titularesNa } from '../../dominio/escalacao'
import { maioresMudancas, resumoTemporada, totaisParciais } from '../../dominio/estatisticas'
import { FORMACOES, POSICAO } from '../../dominio/formacoes'
import { funcaoDe } from '../../dominio/perfis'
import { Assunto, Vazio } from '../../estrutura/Pagina'
import { Botao, BotaoLink } from '../../ui/Botao'
import { Tabela } from '../../ui/Tabela'
import { CampoTatico } from './CampoTatico'
import { COLUNAS_DA_TEMPORADA, COLUNAS_DA_TEMPORADA_ESTREITAS, colunasDaFicha, colunasDaPosicao, type Linha } from './colunas'
import { Comparacao } from './Comparacao'
import { dadosDe, dataCurta, fontesDosTotais, nomeDe, taticaVazia, umaCasa, usarTatica, type DadosDoElenco } from './dadosElenco'
import { Mudancas } from './Mudancas'
import { maisUrgente, Observacoes } from './Observacoes'
import { Pesos } from './Pesos'
import { useJanela } from './useJanela'

const abrirJogador = (l: Linha) => { window.location.hash = `#/elenco/${l.chave}` }
const abrirPosicao = (chave: string | null) => {
  window.location.hash = chave === null ? '#/elenco' : `#/elenco?posicao=${chave}`
}
const VAZIO: Linha[] = []
const ABAIXO_DA_CONFIANCA = 80

interface Propriedades {
  /** `undefined` enquanto os dados não chegam. */
  dados: DadosDoElenco | undefined
  posicaoAberta: string | null
  registrar: () => void
}

export function Lista({ dados, posicaoAberta, registrar }: Propriedades) {
  const [modo, setModo] = useState<'ficha' | 'temporada'>('ficha')
  const [incluirOutros, setIncluirOutros] = useState(false)
  const [ajustando, setAjustando] = useState(false)
  const [falha, setFalha] = useState<string | null>(null)
  const titulo = useRef<HTMLHeadingElement>(null)
  const tituloDoCampo = useRef<HTMLHeadingElement>(null)
  const estreita = useJanela('(max-width: 899.98px)')
  const focarPosicao = useRef(false)

  const doElenco = useMemo(() => dados?.jogadores.filter((j) => j.noElenco) ?? [], [dados])
  const elenco = useMemo(() => doElenco.map(dadosDe), [doElenco])
  const tatica = useMemo(() => dados?.taticas.find((t) => t.ativa) ?? taticaVazia(), [dados])
  const pesos = dados?.pesos
  const ocupados = useMemo(() => lugares(tatica.formacao, tatica.titulares, elenco, pesos), [tatica, elenco, pesos])
  const aberta = ocupados.find((l) => l.vaga.chave === posicaoAberta) ?? null
  const mudancas = useMemo(() => (dados ? maioresMudancas(dados.fotos, dados.temporadaId) : []), [dados])

  const temJogos = dados?.partidas.some((p) => p.temporadaId === dados.temporadaId && p.atuacoes.length > 0) ?? false
  // Antes do primeiro jogo oficial, os números que existem são os da pré-temporada.
  const soAmistosos = temJogos && !dados!.jogosNaTabela[dados!.temporadaId] &&
    !dados!.partidas.some((p) => p.temporadaId === dados!.temporadaId && p.tipo !== 'amistoso' && p.atuacoes.length > 0)
  const base = useMemo(() => {
    if (!dados) return VAZIO
    const mudancaDe = new Map(mudancas.map((m) => [m.jogadorChave, m.diferenca]))
    return doElenco.map((registro): Linha => {
      const j = dadosDe(registro)
      const ref = { jogadorId: registro.jogadorId, jogadorChave: registro.id }
      const resumo = resumoTemporada(ref, dados.partidas, dados.temporadaId)
      const total = soAmistosos && resumo.amistosos ? resumo.amistosos : resumo.total
      const parcial = totaisParciais(ref, fontesDosTotais(dados, dados.temporadaId))[soAmistosos ? 'amistosos' : 'oficiais']
      // Zero só quando se sabe que é zero.
      const semDado = !temJogos || (total.jogos === 0 && parcial)
      return {
        chave: registro.id, id: registro.jogadorId, nome: nomeDe(j), overall: j.overall,
        mudanca: mudancaDe.get(registro.id) ?? null,
        posicoes: j.posicoes.map((p) => POSICAO[p].sigla).join(', ') || null,
        idade: idade(j, dados.hoje), potencial: j.potencial, cresce: rotuloPotencial(j, dados.hoje) === 'margem',
        salario: j.salario, contrato: j.contratoAte,
        jogos: semDado ? null : total.jogos, gols: semDado ? null : total.gols,
        assistencias: semDado ? null : total.assistencias, nota: total.nota, parcial,
        encaixe: null, diferenca: null, poucosDados: false, titular: false,
      }
    })
  }, [dados, doElenco, mudancas, temJogos, soAmistosos])

  const linhas = useMemo(() => {
    if (!aberta) return base
    const { posicao } = aberta.vaga
    return base.flatMap((linha, i): Linha[] => {
      const j = elenco[i]!
      const titular = j.id === aberta.titular?.id
      if (!incluirOutros && !titular && !atuaNaPosicao(j, posicao)) return []
      const { nota, confianca } = encaixe(j, funcaoDe(posicao), pesos)
      return [{
        ...linha, titular, encaixe: nota, poucosDados: confianca < ABAIXO_DA_CONFIANCA,
        diferenca: nota === null || aberta.nota === null ? null : nota - aberta.nota,
      }]
    })
  }, [aberta, base, elenco, pesos, incluirOutros])

  /** `focar`: quem recebe o foco se der certo, quando o botão usado vai sumir da tela. */
  async function gravar(formacao: Formacao, titulares: Titulares, focar?: () => void) {
    try {
      await usarTatica(formacao, titulares)
      setFalha(null)
      focar?.()
    } catch (erro) {
      setFalha(`A escalação não foi salva. ${(erro as Error).message}`)
    }
  }

  const focarTitulo = () => titulo.current?.focus({ preventScroll: true })

  const chaveAberta = aberta?.vaga.chave ?? null
  const temTemporada = temJogos || mudancas.length > 0
  const naTemporada = modo === 'temporada' && temTemporada
  const moeda = dados?.moeda ?? '$'
  const colunas = useMemo(() => {
    if (chaveAberta !== null) {
      return colunasDaPosicao((id) => void gravar(tatica.formacao, escalar(tatica.titulares, chaveAberta, id), focarTitulo))
    }
    if (!naTemporada) return colunasDaFicha(moeda)
    return estreita ? COLUNAS_DA_TEMPORADA_ESTREITAS : COLUNAS_DA_TEMPORADA
  }, [chaveAberta, naTemporada, estreita, moeda, tatica])

  // Vindo de uma observação, lá embaixo, o foco vai para a posição que se abriu.
  function mostrarPosicao() {
    window.scrollTo(0, 0)
    focarTitulo()
  }
  useEffect(() => {
    if (chaveAberta === null) return
    // No telefone, as opções abrem abaixo do campo, fora da vista.
    if (window.matchMedia?.('(max-width: 639.98px)').matches) titulo.current?.scrollIntoView()
    else if (focarPosicao.current) mostrarPosicao()
    focarPosicao.current = false
  }, [chaveAberta])
  function fecharPosicao() {
    // A camisa continua na tela: o foco volta a ela.
    document.querySelector<HTMLElement>('.campo-lugar[aria-pressed="true"]')?.focus()
    abrirPosicao(null)
  }
  function verPosicao(chave: string) {
    if (chave === chaveAberta) return mostrarPosicao()
    focarPosicao.current = true
    abrirPosicao(chave)
  }

  const observacoes = useMemo(
    () => (dados && elenco.length > 0 ? observar(elenco, tatica, dados.hoje, FORMACOES[tatica.formacao], dados.pesos) : []),
    [dados, elenco, tatica],
  )
  const urgente = maisUrgente(observacoes, ocupados)
  const temVaga = ocupados.some((l) => l.titular === null)
  const outraFormacao = (formacao: Formacao) => titularesNa(formacao, tatica, dados?.taticas ?? [], elenco, pesos)
  const desde = mudancas.length === 0 ? undefined : dados?.fotos
    .filter((f) => f.temporadaId === dados.temporadaId).map((f) => f.data).sort()[0]
  const semElenco = dados !== undefined && elenco.length === 0
  const chaveDe = (id: number | undefined) => doElenco.find((j) => j.jogadorId === id)?.id

  return (
    <div className="elenco">
      <h1 className="so-leitor" tabIndex={-1}>Elenco</h1>
      <div className="elenco-duas">
        <CampoTatico
          tituloRef={tituloDoCampo}
          formacao={tatica.formacao}
          ocupados={ocupados}
          elenco={elenco}
          numeros={new Map(doElenco.map((j) => [j.jogadorId, j.numero]))}
          selecionada={chaveAberta}
          atencao={aberta ? undefined : urgente?.lugar.titular?.id}
          aoEscolher={(chave) => abrirPosicao(chave === chaveAberta ? null : chave)}
          aoTrocarFormacao={(f) => void gravar(f, outraFormacao(f))}
          aoPreencher={
            temVaga && elenco.length > 0
              ? () => void gravar(
                  tatica.formacao,
                  preencherVagas(FORMACOES[tatica.formacao], semSaidos(tatica.titulares, elenco), elenco, pesos),
                  () => tituloDoCampo.current?.focus({ preventScroll: true }),
                )
              : undefined
          }
        />
        <section className="elenco-lista" aria-label="Lista">
          {falha && <p className="falha" role="alert">{falha}</p>}
          {aberta ? (
            <div className="posicao-aberta">
              <div className="posicao-titulo">
                <h2 ref={titulo} tabIndex={-1}>{nomeDaVaga(aberta.vaga)}</h2>
                <Botao onClick={fecharPosicao}>Ver elenco todo</Botao>
              </div>
              <p>
                {aberta.titular ? (
                  <>
                    <strong>{nomeDe(aberta.titular)}</strong> é o titular: {descreverIdade(idade(aberta.titular, dados!.hoje))},
                    {' '}encaixe {aberta.nota === null ? 'não informado' : umaCasa(aberta.nota)},
                    {' '}contrato {aberta.titular.contratoAte === null ? 'não informado' : `até ${aberta.titular.contratoAte}`}.
                    {aberta.foraDePosicao && ' Está fora de posição.'}
                  </>
                ) : 'Sem titular. Escolha alguém da lista.'}
              </p>
              <div className="acoes">
                <BotaoLink tipo="principal" href={`#/mercado?posicao=${aberta.vaga.posicao}`}>Buscar substituto</BotaoLink>
                {aberta.titular && (
                  <Botao onClick={() => void gravar(tatica.formacao, { ...tatica.titulares, [aberta.vaga.chave]: null }, focarTitulo)}>
                    Tirar do campo
                  </Botao>
                )}
                <label className="marcar">
                  <input type="checkbox" checked={incluirOutros} onChange={(e) => setIncluirOutros(e.target.checked)} />
                  Incluir quem não atua aqui
                </label>
              </div>
            </div>
          ) : (
            <>
              {urgente && (
                <div className="aviso-diretor">
                  <strong>{urgente.observacao.mensagem}</strong>
                  <BotaoLink tipo="principal" href={`#/mercado?posicao=${urgente.lugar.vaga.posicao}`}>Buscar substituto</BotaoLink>
                </div>
              )}
              <div className="lista-topo">
                {temTemporada && (
                  <div className="modos" role="group" aria-label="O que mostrar na lista">
                    <button type="button" aria-pressed={!naTemporada} onClick={() => setModo('ficha')}>Ver ficha</button>
                    <button type="button" aria-pressed={naTemporada} onClick={() => setModo('temporada')}>Ver temporada</button>
                  </div>
                )}
                <Botao className="ao-fim" onClick={registrar}>Registrar jogador</Botao>
              </div>
            </>
          )}
          <Tabela
            key={chaveAberta ?? (naTemporada && estreita ? 'temporada-estreita' : modo)}
            legenda={aberta ? `Opções para ${nomeDaVaga(aberta.vaga)}` : 'Jogadores do elenco'}
            colunas={colunas}
            linhas={linhas}
            idLinha={(l) => l.chave}
            ordem={{ chave: aberta ? 'encaixe' : naTemporada && estreita ? 'jogos' : 'overall', sentido: 'decrescente' }}
            aoAbrir={abrirJogador}
            selecionada={chaveDe(aberta ? aberta.titular?.id : urgente?.lugar.titular?.id)}
            vazio={
              !dados ? undefined : aberta ? (
                <Vazio acao={<Botao onClick={() => setIncluirOutros(true)}>Mostrar todos os jogadores</Botao>}>
                  Ninguém no elenco atua nesta posição.
                </Vazio>
              ) : (
                <Vazio acao={<BotaoLink href="#/hoje">Ver como importar o save</BotaoLink>}>
                  Nenhum jogador no elenco. Importe o save ou registre o primeiro à mão: nome, posição, idade e overall
                  bastam para começar.
                </Vazio>
              )
            }
          />
          {!aberta && naTemporada && (
            <p className="nota-de-rodape">
              {desde && !estreita && `Evolução do overall desde ${dataCurta(desde)}. `}
              {soAmistosos
                ? 'Jogos, gols, assistências e nota dos amistosos do save. Com o primeiro jogo oficial, só os oficiais contam aqui.'
                : temJogos && 'Jogos, gols, assistências e nota: só jogos oficiais do save. Os amistosos ficam na ficha de cada jogador.'}
            </p>
          )}
          {!aberta && !naTemporada && base.some((l) => l.cresce) && (
            <p className="nota-de-rodape">Potencial em azul: ainda pode crescer (até 24 anos).</p>
          )}
        </section>
      </div>
      {dados && !semElenco && (
        <div className="elenco-abaixo">
          <Assunto titulo="Observações do diretor">
            <Observacoes observacoes={observacoes} ocupados={ocupados} chaveDe={chaveDe} aoVerPosicao={verPosicao} />
          </Assunto>
          <Assunto titulo="Altas e quedas">
            <Mudancas mudancas={mudancas} nomes={new Map(base.map((l) => [l.chave, l.nome]))} />
          </Assunto>
          <Assunto titulo="Comparar formações">
            <Comparacao
              atual={tatica.formacao}
              elenco={elenco}
              pesos={dados.pesos}
              titularesNa={outraFormacao}
              aoUsar={(f) => { void gravar(f, outraFormacao(f)); window.scrollTo(0, 0) }}
            />
          </Assunto>
          <Assunto titulo="Pesos do encaixe">
            <p className="texto-assunto">
              O encaixe é a média dos atributos, com um peso para cada um conforme a função. Os pesos são uma opinião,
              não a fórmula do jogo.
            </p>
            <Botao onClick={() => setAjustando(true)}>Ajustar pesos</Botao>
          </Assunto>
        </div>
      )}
      {ajustando && dados && <Pesos pesos={dados.pesos} aoFechar={() => setAjustando(false)} />}
    </div>
  )
}

const descreverIdade = (anos: number | null) => (anos === null ? 'idade não informada' : `${anos} anos`)

/** Lugar de quem saiu do elenco conta como vaga. */
const semSaidos = (titulares: Titulares, elenco: { id: number }[]): Titulares =>
  Object.fromEntries(Object.entries(titulares).map(([c, id]) => [c, elenco.some((j) => j.id === id) ? id : null]))
