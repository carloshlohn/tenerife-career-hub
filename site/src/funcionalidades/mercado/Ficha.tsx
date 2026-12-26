import { useState, type FormEvent } from 'react'
import type { DadosJogador } from '../../dados/modelos'
import { CONFIANCA_MINIMA, nomeDe, playstylesUteis, referenciaDe, umaCasa } from '../../dominio/busca'
import { encaixe, explicar, idade } from '../../dominio/encaixe'
import { POSICAO } from '../../dominio/formacoes'
import { podePedirEmprestado } from '../../dominio/emprestimo'
import { funcaoDe } from '../../dominio/perfis'
import { precoEstimado } from '../../dominio/preco'
import { Botao } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { Painel } from '../../ui/Painel'
import {
  chaveDe, corrigirNome, deixarDeObservar, observar, OBSERVADO_NOVO, type CamposDoObservado, type DadosDoMercado,
} from './dadosMercado'
import type { Alvo } from './Melhores'
import { PRIORIDADES } from './Observados'
import { PAISES } from './paises'
import { CampoNumero, clubeDe, contraQuem, Controle, comoCabe, descreverContrato, descreverCusto, descreverPotencial, descreverPreco, porSemana, siglas, SOBRE_O_PRECO } from './partes'

interface Propriedades {
  dados: DadosDoMercado
  jogador: DadosJogador
  alvo: Alvo
  aoFechar: () => void
}

/** Tudo sobre um alvo: o encaixe explicado, os dados do jogo e o que o usuário anota sobre ele. */
export function Ficha({ dados, jogador: j, alvo, aoFechar }: Propriedades) {
  const { base, elenco, titulares, vagas, ctx, moeda, verba, verbaEstimada, observados } = dados
  const posicao = alvo.posicao ?? j.posicoes[0] ?? null
  const guardado = observados.get(chaveDe(j))
  const [campos, setCampos] = useState<CamposDoObservado>(() =>
    guardado
      ? { prioridade: guardado.prioridade, preco: guardado.preco, precoMaximo: guardado.precoMaximo, anotacao: guardado.anotacao }
      : OBSERVADO_NOVO)
  const [nome, setNome] = useState(j.nome ?? '')
  const [aviso, setAviso] = useState<{ texto: string; falhou: boolean } | null>(null)

  async function gravar(acao: () => Promise<void>, pronto: string) {
    try {
      await acao()
      setAviso({ texto: pronto, falhou: false })
    } catch (erro) {
      setAviso({ texto: `Não deu para salvar. ${erro instanceof Error ? erro.message : 'Tente de novo.'}`, falhou: true })
    }
  }
  function salvar(evento: FormEvent) {
    evento.preventDefault()
    const anotacao = campos.anotacao?.trim() || null
    void gravar(() => observar(j, { ...campos, anotacao }), guardado ? 'Alterações salvas.' : 'Na lista de observados.')
  }

  const titular = posicao
    ? (elenco.find((e) => e.id === alvo.contra) ?? referenciaDe(posicao, elenco, titulares, vagas, ctx.pesos)?.jogador ?? null)
    : null
  const conta = posicao && encaixe(j, funcaoDe(posicao), ctx.pesos)
  const doTitular = posicao && titular ? encaixe(titular, funcaoDe(posicao), ctx.pesos).nota : null
  const uteis = playstylesUteis(j, posicao)
  const anos = idade(j, ctx.hoje)
  const preco = precoEstimado(j, ctx.hoje)
  const suaVerba = verba !== null && `sua verba${verbaEstimada ? ' estimada' : ''} de ${formatarDinheiro(verba, moeda)}`
  const mudar = (mudanca: Partial<CamposDoObservado>) => {
    setCampos({ ...campos, ...mudanca })
    setAviso(null)
  }

  return (
    <Painel
      titulo={nomeDe(j)}
      aoFechar={aoFechar}
      rodape={
        <>
          <Botao tipo="principal" type="submit" form="observar">{guardado ? 'Salvar' : 'Observar'}</Botao>
          {guardado && (
            <Botao onClick={() => void gravar(() => deixarDeObservar(guardado), 'Fora da lista de observados.')}>Deixar de observar</Botao>
          )}
        </>
      }
    >
      <div className="alvo">
        {conta && posicao && (
          <section>
            <p className="sugestao-nota">
              <span className="placar-numero">{conta.nota === null ? '–' : umaCasa(conta.nota)}</span>
              <span>
                {conta.nota === null ? 'encaixe não informado' : `encaixe como ${POSICAO[posicao].nome.toLowerCase()}`}
                {conta.nota !== null && doTitular !== null && titular && (
                  <><br />{contraQuem(conta.nota - doTitular, `de ${nomeDe(titular)}`)}</>
                )}
              </span>
            </p>
            {conta.nota !== null && conta.confianca < CONFIANCA_MINIMA && (
              <p>Pouco confiável: só {Math.round(conta.confianca)}% do peso tem dado.</p>
            )}
            {titular && <p>{explicar(j, titular, funcaoDe(posicao), ctx.pesos).frase}</p>}
            {uteis.length > 0 && <p>PlayStyles úteis na função: {uteis.join(', ')}.</p>}
          </section>
        )}
        <dl className="alvo-dados">
          <dt>Clube</dt><dd>{clubeDe(j) ?? 'não informado'}{j.liga && `, ${j.liga}`}</dd>
          <dt>Contrato</dt><dd>{descreverContrato(j, ctx.hoje).replace(/^contrato /, '')}</dd>
          {j.donoId !== null && <><dt>Empréstimo</dt><dd>emprestado ao clube atual</dd></>}
          <dt>Salário</dt><dd>{porSemana(j.salario, moeda).replace(/^salário /, '')}</dd>
          <dt>Cláusula</dt><dd>{formatarDinheiro(j.clausula, moeda)}</dd>
          <dt>Preço</dt><dd>{descreverPreco(j, preco, moeda)}</dd>
          <dt>Custo no primeiro ano</dt><dd>
            {descreverCusto(j, preco, moeda)}
            {suaVerba && preco && j.salario !== null && `; ${comoCabe(j, preco, verba)} ${suaVerba}`}
          </dd>
          <dt>Idade</dt><dd>{anos === null ? 'não informada' : `${anos} anos`}</dd>
          <dt>Posições</dt><dd>{siglas(j) || 'não informadas'}</dd>
          <dt>Overall</dt><dd>{j.overall}, {descreverPotencial(j, ctx.hoje)}</dd>
          <dt>País</dt><dd>{PAISES.get(j.nacionalidadeId ?? NaN) ?? 'não informado'}</dd>
        </dl>
        {preco && <p className="mercado-sobre-o-preco">{SOBRE_O_PRECO}</p>}
        {podePedirEmprestado(j, base, ctx.hoje) && (
          <p>Dá para pedir emprestado: é jovem e está fora dos 18 melhores do clube. Ele pode recusar, e o save não informa se o jogador está disponível.</p>
        )}
        <form id="observar" onSubmit={salvar}>
          <h3>{guardado ? 'Você está observando' : 'Observar'}</h3>
          <Controle rotulo="Prioridade">
            {(id) => (
              <select id={id} className="controle" value={campos.prioridade} onChange={(e) => mudar({ prioridade: e.target.value as CamposDoObservado['prioridade'] })}>
                {Object.entries(PRIORIDADES).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
              </select>
            )}
          </Controle>
          <div className="alvo-precos">
            <CampoNumero dinheiro rotulo="Preço no jogo" valor={campos.preco} aoMudar={(preco) => mudar({ preco })} />
            <CampoNumero dinheiro rotulo="Pagar até" valor={campos.precoMaximo} aoMudar={(precoMaximo) => mudar({ precoMaximo })} />
          </div>
          {campos.preco !== null && verba !== null && campos.preco > verba && <p className="mercado-aviso">O preço passa da sua verba{verbaEstimada && ' estimada'}.</p>}
          <Controle rotulo="Anotação">
            {(id) => <textarea id={id} className="controle" rows={3} maxLength={2000} value={campos.anotacao ?? ''} onChange={(e) => mudar({ anotacao: e.target.value })} />}
          </Controle>
        </form>
        <form className="alvo-nome" onSubmit={(e) => { e.preventDefault(); void gravar(() => corrigirNome(j, nome), 'Nome salvo. Vale também para as próximas importações.') }}>
          <Controle rotulo={j.nome === null ? 'Nome (o save não trouxe)' : 'Corrigir nome'}>
            {(id) => <input id={id} className="controle" autoComplete="off" maxLength={80} value={nome} onChange={(e) => setNome(e.target.value)} />}
          </Controle>
          <Botao type="submit">Salvar nome</Botao>
        </form>
        <p role="status" className={aviso?.falhou ? 'alvo-aviso alvo-falha' : 'alvo-aviso'}>{aviso?.texto}</p>
      </div>
    </Painel>
  )
}
