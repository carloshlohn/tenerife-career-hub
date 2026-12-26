import { useLayoutEffect, useRef, useState } from 'react'
import { Cadastro } from '../funcionalidades/elenco/Cadastro'
import { RegistrarJogo } from '../funcionalidades/temporada/Registrar'
import { Botao, BotaoLink } from '../ui/Botao'
import { Painel } from '../ui/Painel'
import { Vazio } from './Pagina'
import { AREAS, type Area } from './rotas'

export type TipoRegistro = 'jogo' | 'transferencia' | 'jogador'

const TIPOS: Record<TipoRegistro, { nome: string; detalhe: string; area: Area }> = {
  jogo: { nome: 'Jogo', detalhe: 'Adversário, mando e placar', area: 'temporada' },
  transferencia: { nome: 'Transferência', detalhe: 'Compra, venda, empréstimo ou jogador livre', area: 'mercado' },
  jogador: { nome: 'Jogador', detalhe: 'Nome, posição, idade e overall', area: 'elenco' },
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

/** A tarefa 11 põe aqui o formulário da transferência. */
function Formulario({ tipo, area, aoFechar, aoVoltar }: { tipo: TipoRegistro; area: Area; aoFechar: () => void; aoVoltar: () => void }) {
  if (tipo === 'jogador') {
    const concluir = () => {
      aoFechar()
      if (area !== 'elenco') window.location.hash = '#/elenco'
    }
    return <Cadastro aoSalvar={concluir} acao={<Botao onClick={aoVoltar}>Escolher outro registro</Botao>} />
  }
  if (tipo === 'jogo') {
    return <RegistrarJogo aoFechar={aoFechar} acao={<Botao tipo="discreto" onClick={aoVoltar}>Escolher outro registro</Botao>} />
  }
  const destino = AREAS.find((a) => a.chave === TIPOS[tipo].area)!
  return (
    <Vazio
      acao={
        <div className="acoes">
          <Botao onClick={aoVoltar} data-foco-inicial>Escolher outro registro</Botao>
          {destino.chave !== area && (
            <BotaoLink href={`#/${destino.chave}`} onClick={aoFechar}>Ver {destino.nome}</BotaoLink>
          )}
        </div>
      }
    >
      Este registro ainda não está disponível nesta versão do site.
    </Vazio>
  )
}
