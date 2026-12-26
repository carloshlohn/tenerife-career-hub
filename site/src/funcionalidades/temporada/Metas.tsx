import { useId, useState, type FormEvent } from 'react'
import { novoRegistro, type Meta, type Temporada } from '../../dados/modelos'
import { salvarMeta } from '../../dados/temporadas'
import { nomeDaTemporadaEm } from '../../dominio/calendario'
import { metasDa, metasSeguintes } from '../../dominio/temporada'
import { Botao } from '../../ui/Botao'

export const NOME_DA_SITUACAO: Record<Meta['situacao'], string> = {
  aberta: 'Em aberto', cumprida: 'Cumprida', naoCumprida: 'Não cumprida',
}

/** As metas da temporada e o que vem depois. */
export function Metas({ temporada, guardadas }: { temporada: Temporada; guardadas: Meta[] }) {
  const [editando, setEditando] = useState<string | null>(null)
  const [falha, setFalha] = useState<string | null>(null)
  const metas = metasDa(temporada, guardadas)
  const seguintes = metasSeguintes(temporada)

  async function salvar(meta: Meta) {
    setFalha(null)
    try {
      await salvarMeta(temporada, meta)
      setEditando(null)
    } catch (erro) {
      setFalha(`A meta não foi salva. ${(erro as Error).message}`)
    }
  }
  const nova = (): Meta => ({ ...novoRegistro('jogo', 'manual'), temporadaId: temporada.id, descricao: '', situacao: 'aberta' })

  return (
    <div className="metas">
      {metas.length === 0 && editando !== 'nova' && <p className="ausente">Nenhuma meta nesta temporada.</p>}
      <ul>
        {metas.map((meta) => (
          <li key={meta.id}>
            {editando === meta.id ? (
              <EditarMeta meta={meta} aoSalvar={salvar} aoCancelar={() => setEditando(null)} aoRemover={() => void salvar({ ...meta, arquivado: true })} />
            ) : (
              <>
                <p className={`meta-${meta.situacao}`}>{meta.descricao}</p>
                {temporada.encerrada ? <span className="temporada-nota">{NOME_DA_SITUACAO[meta.situacao]}</span> : (
                  <div className="acoes">
                    <select
                      className="controle"
                      aria-label={`Situação da meta: ${meta.descricao}`}
                      value={meta.situacao}
                      onChange={(e) => void salvar({ ...meta, situacao: e.target.value as Meta['situacao'] })}
                    >
                      {Object.entries(NOME_DA_SITUACAO).map(([valor, nome]) => <option key={valor} value={valor}>{nome}</option>)}
                    </select>
                    <Botao tipo="discreto" onClick={() => setEditando(meta.id)}>Editar <span className="so-leitor">meta: {meta.descricao}</span></Botao>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {editando === 'nova' && <EditarMeta meta={nova()} aoSalvar={salvar} aoCancelar={() => setEditando(null)} />}
      {falha && <p className="falha" role="alert">{falha}</p>}
      {!temporada.encerrada && editando === null && <Botao onClick={() => setEditando('nova')}>Adicionar meta</Botao>}
      {seguintes.length > 0 && (
        <details>
          <summary>Próximas temporadas</summary>
          <dl>
            {seguintes.map((m) => (
              <div key={m.inicio}><dt>{nomeDaTemporadaEm(m.inicio)}</dt><dd>{m.descricao}</dd></div>
            ))}
          </dl>
          <p className="temporada-nota">Você pode mudar cada uma quando a temporada começar.</p>
        </details>
      )}
    </div>
  )
}

function EditarMeta({ meta, aoSalvar, aoCancelar, aoRemover }: {
  meta: Meta; aoSalvar: (m: Meta) => Promise<void>; aoCancelar: () => void; aoRemover?: () => void
}) {
  const id = useId()
  const [descricao, setDescricao] = useState(meta.descricao)
  const [erro, setErro] = useState(false)
  function salvar(evento: FormEvent) {
    evento.preventDefault()
    if (descricao.trim() === '') return setErro(true)
    void aoSalvar({ ...meta, descricao: descricao.trim() })
  }
  return (
    <form className="formulario" noValidate onSubmit={salvar} onKeyDown={(e) => e.key === 'Escape' && aoCancelar()}>
      <label htmlFor={id}>{aoRemover ? 'Meta' : 'Nova meta'}</label>
      <input
        id={id} className="controle" autoFocus autoComplete="off" maxLength={200} value={descricao}
        aria-invalid={erro || undefined} aria-describedby={erro ? `${id}-erro` : undefined}
        onChange={(e) => { setDescricao(e.target.value); setErro(false) }}
      />
      {erro && <p id={`${id}-erro`} className="falha">Escreva a meta.</p>}
      <div className="acoes">
        <Botao type="submit" tipo="principal">Salvar meta</Botao>
        <Botao tipo="discreto" onClick={aoCancelar}>Cancelar</Botao>
        {aoRemover && <Botao tipo="discreto" onClick={aoRemover}>Remover meta</Botao>}
      </div>
    </form>
  )
}
