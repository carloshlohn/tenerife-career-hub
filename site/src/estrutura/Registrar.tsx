import { useLayoutEffect, useRef, useState } from 'react'
import { Cadastro } from '../funcionalidades/elenco/Cadastro'
import { FormularioTransferencia } from '../funcionalidades/mercado/FormularioTransferencia'
import { RegistrarJogo } from '../funcionalidades/temporada/Registrar'
import { Botao } from '../ui/Botao'
import { Painel } from '../ui/Painel'
import type { Area } from './rotas'

export type TipoRegistro = 'jogo' | 'transferencia' | 'jogador'

const TIPOS: Record<TipoRegistro, { nome: string; detalhe: string }> = {
  jogo: { nome: 'Jogo', detalhe: 'Adversário, mando e placar' },
  transferencia: { nome: 'Transferência', detalhe: 'Compra, venda, empréstimo ou jogador livre' },
  jogador: { nome: 'Jogador', detalhe: 'Nome, posição, idade e overall' },
}

interface Propriedades {
  /** Tipo já escolhido por quem abriu. Sem ele, o painel começa pela escolha. */
  tipo: TipoRegistro | null
  /** Área em que o usuário está. */
  area: Area
  aoFechar: () => void
}

/** Escolha do que registrar e, depois, o formulário do tipo. */
export function Registrar({ tipo: inicial, area, aoFechar }: Propriedades) {
  const [tipo, setTipo] = useState(inicial)
  const ultimo = useRef(inicial)
  const corpo = useRef<HTMLDivElement>(null)

  // O botão que tinha o foco some a cada passo.
  useLayoutEffect(() => {
    corpo.current?.querySelector<HTMLElement>('[data-foco-inicial]')?.focus()
  }, [tipo])

  function escolher(novo: TipoRegistro) {
    ultimo.current = novo
    setTipo(novo)
  }

  return (
    <Painel titulo={tipo ? `Registrar ${TIPOS[tipo].nome.toLowerCase()}` : 'Registrar'} aoFechar={aoFechar}>
      <div ref={corpo}>
        {tipo ? (
          <Formulario tipo={tipo} area={area} aoFechar={aoFechar} aoVoltar={() => setTipo(null)} />
        ) : (
          <ul className="escolhas">
            {(Object.keys(TIPOS) as TipoRegistro[]).map((t) => (
              <li key={t}>
                <button type="button" onClick={() => escolher(t)} data-foco-inicial={t === (ultimo.current ?? 'jogo') || undefined}>
                  <strong>{TIPOS[t].nome}</strong>
                  <span>{TIPOS[t].detalhe}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Painel>
  )
}

function Formulario({ tipo, area, aoFechar, aoVoltar }: { tipo: TipoRegistro; area: Area; aoFechar: () => void; aoVoltar: () => void }) {
  if (tipo === 'jogador') {
    const concluir = () => {
      aoFechar()
      if (area !== 'elenco') window.location.hash = '#/elenco'
    }
    return <Cadastro aoSalvar={concluir} acao={<Botao onClick={aoVoltar}>Escolher outro registro</Botao>} />
  }
  const voltar = <Botao tipo="discreto" onClick={aoVoltar}>Escolher outro registro</Botao>
  return tipo === 'jogo'
    ? <RegistrarJogo aoFechar={aoFechar} acao={voltar} />
    : <FormularioTransferencia aoFechar={aoFechar} acao={voltar} />
}
