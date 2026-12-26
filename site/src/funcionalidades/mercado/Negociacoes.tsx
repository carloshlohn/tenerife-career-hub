// As transferências da carreira, com os alertas de cada uma, e os limites da filosofia.
import { useCallback, useState, type FormEvent } from 'react'
import { LIMITES_PADRAO, type LimitesFilosofia, type Transferencia } from '../../dados/modelos'
import { salvarFilosofia } from '../../dados/preferencias'
import { useRepo } from '../../dados/useRepo'
import { nomeDe } from '../../dominio/busca'
import { nomeDaTemporadaEm } from '../../dominio/calendario'
import { diaEMes } from '../../dominio/datas'
import { Vazio } from '../../estrutura/Pagina'
import { Botao } from '../../ui/Botao'
import { formatarDinheiro } from '../../ui/dinheiro'
import { Painel } from '../../ui/Painel'
import { carregarNegociacoes, TIPOS_DE_NEGOCIO, type DadosDasNegociacoes } from './dadosNegociacoes'
import { FormularioTransferencia } from './FormularioTransferencia'
import './negociacoes.css'
import { CampoNumero } from './partes'

export function Negociacoes() {
  const { dados, erro } = useRepo(carregarNegociacoes)
  const [aberto, setAberto] = useState<Transferencia | 'nova' | null>(null)
  const fechar = useCallback(() => setAberto(null), [])

  if (erro) return <p role="alert">Não deu para abrir as negociações. {erro.message}</p>
  if (!dados) return <p className="ausente">Abrindo as negociações.</p>

  const emOrdem = [...dados.transferencias].sort((a, b) => b.data.localeCompare(a.data) || b.criadoEm.localeCompare(a.criadoEm))
  const temporadas = [...new Set(emOrdem.map((t) => nomeDaTemporadaEm(t.data)))]
  const encerrada = (t: Transferencia) => dados.temporadas.some((x) => x.id === t.temporadaId && x.encerrada)
  const registrar = <Botao tipo="principal" onClick={() => setAberto('nova')}>Registrar transferência</Botao>

  return (
    <div className="negociacoes">
      {emOrdem.length === 0 ? (
        <Vazio acao={registrar}>
          Nenhuma transferência registrada. As que o próximo save mostrar aparecem como propostas na importação.
        </Vazio>
      ) : (
        <>
          <div className="acoes">{registrar}</div>
          {temporadas.map((temporada) => (
            <section key={temporada} aria-label={`Temporada ${temporada}`}>
              <h2>Temporada {temporada}</h2>
              {emOrdem.some((t) => nomeDaTemporadaEm(t.data) === temporada && encerrada(t)) && (
                <p className="ausente">Temporada encerrada. Reabra em Temporada para mudar estes registros.</p>
              )}
              <ul className="negocios">
                {emOrdem.filter((t) => nomeDaTemporadaEm(t.data) === temporada).map((t) => (
                  <Negocio key={t.id} t={t} dados={dados} aoAbrir={encerrada(t) ? undefined : () => setAberto(t)} />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      <Limites dados={dados} />
      {aberto && (
        <Painel titulo={aberto === 'nova' ? 'Registrar transferência' : 'Completar registro'} aoFechar={fechar}>
          <FormularioTransferencia existente={aberto === 'nova' ? undefined : aberto} aoFechar={fechar} />
        </Painel>
      )}
    </div>
  )
}

function Negocio({ t, dados, aoAbrir }: { t: Transferencia; dados: DadosDasNegociacoes; aoAbrir?: () => void }) {
  const { moeda } = dados
  const alertas = dados.alertas.filter((a) => a.transferenciaId === t.id)
  const comValor = t.tipo === 'compra' || t.tipo === 'venda'
  const falta = comValor && t.valor === null
  const entrada = t.sentido === 'entrada'
  const justificativa = alertas.find((a) => a.justificativa)?.justificativa
  return (
    <li>
      <div className="negocio-topo">
        <h3>{t.nome ?? 'Jogador sem nome'}</h3>
        <p>
          {entrada ? 'Chegada' : 'Saída'}: {TIPOS_DE_NEGOCIO[t.tipo].toLowerCase()}
          {t.clube && `, ${entrada ? 'de' : 'para'} ${t.clube}`}, em {diaEMes(t.data)}
        </p>
      </div>
      <dl>
        {comValor && <div><dt>Valor</dt><dd className={falta ? 'ausente' : undefined}>{formatarDinheiro(t.valor, moeda)}</dd></div>}
        {entrada && (
          <div><dt>Salário por semana</dt><dd className={t.salario === null ? 'ausente' : undefined}>{formatarDinheiro(t.salario, moeda)}</dd></div>
        )}
      </dl>
      {aoAbrir && (
        <Botao onClick={aoAbrir}>
          {falta ? 'Informar valor' : 'Editar'} <span className="so-leitor">de {t.nome}</span>
        </Botao>
      )}
      {alertas.length > 0 && (
        <div className="negocio-alertas">
          <ul className="alertas">
            {alertas.map((a) => <li key={a.id}>{a.mensagem}</li>)}
          </ul>
          {justificativa && <p>Justificativa: {justificativa}</p>}
        </div>
      )}
    </li>
  )
}

type Campos = Omit<LimitesFilosofia, 'maximoEmprestados' | 'maximoReforcos30'> & {
  /** Vazio volta ao padrão. */
  maximoEmprestados: number | null
  maximoReforcos30: number | null
}

function Limites({ dados }: { dados: DadosDasNegociacoes }) {
  const [limites, setLimites] = useState<Campos>(dados.filosofia)
  const [aviso, setAviso] = useState('')
  const nomes = new Map([...dados.deFora, ...dados.elenco].map((j) => [j.id, nomeDe(j)]))
  const candidatos = [...new Set([...dados.filosofia.protegidos, ...dados.elenco.map((j) => j.id)])]
  const mudar = (mudanca: Partial<Campos>) => {
    setLimites({ ...limites, ...mudanca })
    setAviso('')
  }
  function salvar(evento: FormEvent) {
    evento.preventDefault()
    const completos = {
      ...limites,
      maximoEmprestados: limites.maximoEmprestados ?? LIMITES_PADRAO.maximoEmprestados,
      maximoReforcos30: limites.maximoReforcos30 ?? LIMITES_PADRAO.maximoReforcos30,
    }
    setLimites(completos)
    salvarFilosofia(completos).then(
      () => setAviso('Limites salvos. Valem para os próximos registros.'),
      (erro: unknown) => setAviso(`Os limites não foram salvos. ${erro instanceof Error ? erro.message : ''}`),
    )
  }
  return (
    <details className="limites">
      <summary>Limites da filosofia</summary>
      <form onSubmit={salvar}>
        <p>Um negócio fora dos limites gera um alerta. Nada é bloqueado.</p>
        <div className="limites-numeros">
          <CampoNumero rotulo="Máximo de emprestados recebidos" dica={limites.maximoEmprestados === null ? `Em branco volta ao padrão: ${LIMITES_PADRAO.maximoEmprestados}` : undefined}
          valor={limites.maximoEmprestados} aoMudar={(v) => mudar({ maximoEmprestados: v })} />
          <CampoNumero rotulo="Máximo de reforços com 30 anos ou mais por temporada" dica={limites.maximoReforcos30 === null ? `Em branco volta ao padrão: ${LIMITES_PADRAO.maximoReforcos30}` : undefined}
          valor={limites.maximoReforcos30} aoMudar={(v) => mudar({ maximoReforcos30: v })} />
        </div>
        <label className="mercado-marcar">
          <input type="checkbox" checked={limites.exigirSaldoNaoNegativo} onChange={(e) => mudar({ exigirSaldoNaoNegativo: e.target.checked })} />
          Avisar quando as compras passarem das vendas na temporada
        </label>
        <fieldset>
          <legend>Não vender na primeira temporada</legend>
          {candidatos.map((id) => (
            <label key={id} className="mercado-marcar">
              <input
                type="checkbox" checked={limites.protegidos.includes(id)}
                onChange={(e) => mudar({
                  protegidos: e.target.checked ? [...limites.protegidos, id] : limites.protegidos.filter((p) => p !== id),
                })}
              />
              {nomes.get(id) ?? `Jogador ${id}`}
            </label>
          ))}
        </fieldset>
        <div className="acoes"><Botao type="submit">Salvar limites</Botao></div>
        <p role="status">{aviso}</p>
      </form>
    </details>
  )
}
