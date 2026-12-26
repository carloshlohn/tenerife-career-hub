// Dinheiro da temporada: a verba do último save, o que veio depois, a folha e os lançamentos.
import { useState, type FormEvent } from 'react'
import type { Contas } from '../../contrato/arquivoSave'
import { novoRegistro, type Lancamento, type Moeda, type Temporada } from '../../dados/modelos'
import { obterMoeda } from '../../dados/preferencias'
import { repos } from '../../dados/repositorios'
import { lerFontesDaVerba, removerLancamento, salvarLancamento } from '../../dados/transferencias'
import { useRepo } from '../../dados/useRepo'
import { nomeDaCategoria, resumirContas, type LinhaDeConta } from '../../dominio/contas'
import { diaEMes } from '../../dominio/datas'
import { emDinheiro, resumoFinanceiro, verbaDaTemporada } from '../../dominio/financas'
import { PRIMEIRA_TEMPORADA } from '../../dominio/temporada'
import { BotaoImportar } from '../../estrutura/importacao'
import { Botao } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import '../mercado/mercado.css'
import { CampoNumero, Controle } from '../mercado/partes'
import './financas.css'

async function carregar() {
  const [fontes, jogadores, moeda] = await Promise.all([lerFontesDaVerba(), repos.jogadores.listar(), obterMoeda()])
  return { fontes, jogadores, moeda }
}

const TIPOS = {
  compra: 'Compra', venda: 'Venda', entrada: 'Outra entrada', saida: 'Outra saída',
} as const

const tipoDe = (l: Lancamento) => (l.tipo === 'outro' ? TIPOS[l.valor < 0 ? 'saida' : 'entrada'] : TIPOS[l.tipo])

/** `atual`: é a temporada em jogo, a única cujo elenco se conhece. */
export function Financas({ temporada, atual }: { temporada: Temporada; atual: boolean }) {
  const { dados, erro } = useRepo(carregar)
  const [falha, setFalha] = useState<string | null>(null)
  if (erro) return <p role="alert">Não deu para ler as finanças. {erro.message}</p>
  if (!dados) return <p className="ausente">Abrindo as finanças.</p>

  const { moeda, fontes } = dados
  const elenco = dados.jogadores.filter((j) => j.noElenco).map((j) => j.jogador)
  const daqui = <T extends { temporadaId: string }>(lista: T[]) => lista.filter((r) => r.temporadaId === temporada.id)
  const lancamentos = daqui(fontes.lancamentos).sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm))
  const verba = verbaDaTemporada(temporada, fontes)
  const { save, gastos, recebidos, salarios } = verba
  const total = (valores: number[]) => valores.reduce((a, b) => a + b, 0)
  const semValor = daqui(fontes.transferencias).filter((t) => (t.tipo === 'compra' || t.tipo === 'venda') && t.valor === null)
  const semValorFora = verba.semValor
  // Os campos não existem na importação feita antes de o site guardar as verbas; nulos, o save é que não as trouxe.
  // Só a última importação é completada ao importar o mesmo save.
  const faltaReimportar = save !== null && save.criadoEm === fontes.base.save?.criadoEm &&
    [save.verba, save.verbaInicial, save.verbaSalarial].includes(undefined)
  const doMercado = lancamentos.filter((l) => l.tipo !== 'outro')

  const comContas = daqui(fontes.importacoes).filter((i) => i.contas != null).sort((a, b) => a.dataCarreira.localeCompare(b.dataCarreira) || a.criadoEm.localeCompare(b.criadoEm)).at(-1)
  const { saldoMercado, folha } = resumoFinanceiro(lancamentos, elenco)
  const semSalario = elenco.filter((j) => j.salario === null).length

  const dinheiro = (valor: number | null | undefined) =>
    valor == null ? <span className="ausente">não informado</span> : formatarDinheiro(valor, moeda)
  /** Sem nenhum valor conhecido não há soma; com alguns, ela é parcial. */
  const somaDe = (valor: number, conhecidos: number, faltam: number) => {
    if (faltam === 0) return dinheiro(valor)
    const falta = `(falta o valor de ${faltam})`
    return conhecidos === 0
      ? <span className="ausente">não informado {falta}</span>
      : <>{dinheiro(valor)}<span className="ausente">, parcial {falta}</span></>
  }
  const numeros = [
    [save ? `Verba no save de ${diaEMes(save.dataCarreira)}` : 'Verba de transferências', dinheiro(verba.verba)],
    ...(save
      ? [
          ['Gasto desde o save', somaDe(total(gastos), gastos.length, semValorFora.filter((t) => t.tipo === 'compra').length)],
          ['Recebido desde o save', somaDe(total(recebidos), recebidos.length, semValorFora.filter((t) => t.tipo === 'venda').length)],
          ...(salarios > 0 ? [['Salário de um ano de quem chegou', dinheiro(salarios)]] as const : []),
        ] as const
      : []),
    ...(verba.estimada
      ? [['Verba restante estimada', <>{dinheiro(verba.restante)}{semValorFora.length > 0 && <span className="ausente"> (falta o valor de {semValorFora.length})</span>}</>]] as const
      : []),
    ['Vendas menos compras na temporada', somaDe(saldoMercado, doMercado.length, semValor.length)],
    ['Verba inicial da temporada', dinheiro(save?.verbaInicial)],
    ...(atual
      ? [
          ['Verba de salários por semana', dinheiro(save?.verbaSalarial)],
          ['Folha do elenco por semana', dinheiro(elenco.length > semSalario ? folha : null)],
        ] as const
      : []),
  ] as const

  return (
    <div className="financas">
      <dl>
        {numeros.map(([nome, valor]) => (
          <div key={nome}><dt>{nome}</dt><dd>{valor}</dd></div>
        ))}
      </dl>
      {save && (
        <p className="temporada-nota">
          A verba já desconta o que veio no save, o que foi registrado antes dele e o que o elenco dele mostra; gasto e
          recebido contam só o resto.
        </p>
      )}
      {faltaReimportar && (
        <p className="aviso">
          <span>Importe o save outra vez para trazer a verba que falta aqui.</span>
          <BotaoImportar tipo="comum" />
        </p>
      )}
      {atual && save?.verbaSalarial != null && (
        <p className="temporada-nota">
          A verba de salários é a de transferências dividida por 52 semanas; a folha é outra conta, a soma dos salários do elenco.
        </p>
      )}
      {semValor.length > 0 && (
        <p className="aviso">
          <span>Há compra ou venda cujo valor o save não informou. <a href="#/mercado/negociacoes">Ver em Negociações</a></span>
        </p>
      )}
      {atual && semSalario > 0 && elenco.length > semSalario && (
        <p className="temporada-nota">
          Folha parcial: {semSalario === 1 ? 'um jogador está' : `${semSalario} jogadores estão`} sem salário informado.
        </p>
      )}
      {lancamentos.length === 0 ? (
        <p className="ausente">Nenhum lançamento nesta temporada.</p>
      ) : (
        <ul className="lancamentos">
          {lancamentos.map((l) => (
            <li key={l.id}>
              <span>
                {l.descricao ?? tipoDe(l)}
                <small>{tipoDe(l)}, {diaEMes(l.data)}</small>
              </span>
              <b>{formatarDinheiro(emDinheiro(l), moeda)}</b>
              {l.transferenciaId === null && !temporada.encerrada && (
                <Botao
                  tipo="discreto"
                  onClick={() => {
                    setFalha(null)
                    removerLancamento(l.id).catch((e: Error) => setFalha(`O lançamento não foi apagado. ${e.message}`))
                  }}
                >
                  Apagar <span className="so-leitor">{l.descricao ?? tipoDe(l)}</span>
                </Botao>
              )}
            </li>
          ))}
        </ul>
      )}
      {comContas?.contas && <ContasDoClube contas={comContas.contas} hoje={comContas.dataCarreira} moeda={moeda} primeira={temporada.inicio === PRIMEIRA_TEMPORADA} />}
      {falha && <p className="falha" role="alert">{falha}</p>}
      {!temporada.encerrada && <NovoLancamento temporada={temporada} hoje={save?.dataCarreira ?? temporada.inicio} moeda={moeda} />}
    </div>
  )
}

/** Receitas e despesas como o save as soma, e os últimos lançamentos. Conta à parte da verba. */
function ContasDoClube({ contas, hoje, moeda, primeira }: { contas: Contas; hoje: string; moeda: Moeda; primeira: boolean }) {
  const resumo = resumirContas(contas)
  const movimentos = [...contas.movimentos].reverse()
  if (movimentos.length === 0 && (!resumo || resumo.receitas.length + resumo.despesas.length === 0 && resumo.semTipo === 0)) return null
  const lado = (titulo: string, linhas: LinhaDeConta[]) => linhas.length > 0 && (
    <div>
      <h4>{titulo}</h4>
      <dl>
        {linhas.map((l) => <div key={l.nome}><dt>{l.nome}</dt><dd>{formatarDinheiro(l.valor, moeda)}</dd></div>)}
      </dl>
    </div>
  )
  return (
    <section className="contas" aria-label="Contas do clube">
      <h3>Contas do clube</h3>
      <p className="temporada-nota">
        Do save de {diaEMes(hoje)}. São as contas do clube e não são a verba de transferências: uma não explica a outra.
        {!primeira && ' O save não diz desde quando soma.'}
      </p>
      {resumo ? (
        <>
          <div className="contas-lados">{lado('Receitas', resumo.receitas)}{lado('Despesas', resumo.despesas)}</div>
          {resumo.semTipo > 0 && (
            <p className="temporada-nota">O save ainda traz {formatarDinheiro(resumo.semTipo, moeda)} sem dizer se entrou ou saiu.</p>
          )}
        </>
      ) : <p className="ausente">Os totais deste save não puderam ser lidos.</p>}
      {movimentos.length > 0 && (
        <details>
          <summary>Ver {movimentos.length === 1 ? 'o movimento' : `os ${movimentos.length} ${contas.movimentosCompletos ? 'movimentos' : 'últimos movimentos'}`}</summary>
          <ul className="lancamentos">
            {movimentos.map((m, i) => (
              <li key={i}>
                <span>
                  {nomeDaCategoria(m.categoria)}
                  <small>{m.tipo === 'receita' ? 'Receita' : 'Despesa'}, {m.data ? diaEMes(m.data) : 'sem data no save'}</small>
                </span>
                <b>{formatarDinheiro(m.tipo === 'receita' ? m.valor : -m.valor, moeda)}</b>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

function NovoLancamento({ temporada, hoje, moeda }: { temporada: Temporada; hoje: string; moeda: string }) {
  const [tipo, setTipo] = useState<keyof typeof TIPOS>('saida')
  const [valor, setValor] = useState<number | null>(null)
  const [descricao, setDescricao] = useState('')
  const [data, setData] = useState(hoje)
  const [aviso, setAviso] = useState<{ texto: string; falhou: boolean } | null>(null)
  const fim = `${Number(temporada.inicio.slice(0, 4)) + 1}-06-30`

  async function salvar(evento: FormEvent) {
    evento.preventDefault()
    if (!valor) return setAviso({ texto: 'Digite o valor.', falhou: true })
    if (data < temporada.inicio || data > fim) {
      return setAviso({ texto: 'Use uma data desta temporada.', falhou: true })
    }
    const outro = tipo === 'entrada' || tipo === 'saida'
    try {
      await salvarLancamento({
        ...novoRegistro('jogo', 'manual'), temporadaId: temporada.id, data, transferenciaId: null,
        tipo: outro ? 'outro' : tipo, valor: tipo === 'saida' ? -valor : valor, descricao: descricao.trim() || null,
      })
      setValor(null)
      setDescricao('')
      setAviso({ texto: 'Lançamento salvo.', falhou: false })
    } catch (erro) {
      setAviso({ texto: `O lançamento não foi salvo. ${(erro as Error).message}`, falhou: true })
    }
  }

  return (
    <details>
      <summary>Adicionar lançamento</summary>
      <form noValidate onSubmit={(e) => void salvar(e)} onChange={() => setAviso(null)}>
        <p className="temporada-nota">As compras e vendas registradas em Negociações já entram sozinhas.</p>
        <Controle rotulo="Tipo de lançamento">
          {(id) => (
            <select id={id} className="controle" value={tipo} onChange={(e) => setTipo(e.target.value as keyof typeof TIPOS)}>
              {Object.entries(TIPOS).map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
            </select>
          )}
        </Controle>
        <CampoNumero dinheiro rotulo={`Valor do lançamento (${moeda})`} valor={valor} aoMudar={setValor} />
        <Controle rotulo="Descrição">
          {(id) => <input id={id} className="controle" autoComplete="off" maxLength={200} value={descricao} onChange={(e) => setDescricao(e.target.value)} />}
        </Controle>
        <Controle rotulo="Data do lançamento">
          {(id) => <input id={id} className="controle" type="date" min={temporada.inicio} max={fim} value={data} onChange={(e) => setData(e.target.value)} />}
        </Controle>
        <div className="acoes"><Botao type="submit">Salvar lançamento</Botao></div>
        <p role="status" className={aviso?.falhou ? 'falha' : undefined}>{aviso?.texto}</p>
      </form>
    </details>
  )
}
