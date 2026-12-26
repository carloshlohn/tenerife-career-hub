import { useCallback, useEffect, useRef, useState } from 'react'
import { useAtalhoR } from './estrutura/atalhoR'
import { useAtalhos } from './estrutura/atalhos'
import { Busca } from './estrutura/Busca'
import { BotaoImportar } from './estrutura/importacao'
import { Registrar, type TipoRegistro } from './estrutura/Registrar'
import { Rodape } from './estrutura/Rodape'
import { AREAS, useRota } from './estrutura/rotas'
import './estrutura/estrutura.css'
import { Elenco } from './funcionalidades/elenco/Elenco'
import { Estatisticas } from './funcionalidades/estatisticas/Estatisticas'
import { Historia } from './funcionalidades/historia/Historia'
import { Hoje } from './funcionalidades/hoje/Hoje'
import { Mercado } from './funcionalidades/mercado/Mercado'
import { Temporada } from './funcionalidades/temporada/Temporada'
import { Botao } from './ui/Botao'

export function App() {
  const { area } = useRota()
  const atalhoR = useAtalhoR()
  const [aberto, setAberto] = useState<'registrar' | 'busca' | null>(null)
  const [tipo, setTipo] = useState<TipoRegistro | null>(null)
  const registrar = useCallback((novo: TipoRegistro | null) => {
    setTipo(novo)
    setAberto('registrar')
  }, [])
  const escolherRegistro = useCallback(() => registrar(null), [registrar])
  const registrarJogo = () => registrar('jogo')
  const buscar = useCallback(() => setAberto('busca'), [])
  const fechar = useCallback(() => setAberto(null), [])
  useAtalhos({ registrar: escolherRegistro, buscar })

  const principal = useRef<HTMLElement>(null)
  const areaAnterior = useRef(area)
  useEffect(() => {
    document.title = `${AREAS.find((a) => a.chave === area)!.nome} · CD Tenerife Career Hub`
    if (areaAnterior.current === area) return
    areaAnterior.current = area
    window.scrollTo(0, 0)
    principal.current?.querySelector('h1')?.focus()
  }, [area])

  return (
    <div className="app">
      <Botao className="pular" onClick={() => principal.current?.querySelector('h1')?.focus()}>
        Ir para o conteúdo
      </Botao>
      <header className="topo sobre-azul">
        <span className="marca">Tenerife</span>
        <nav className="areas" aria-label="Áreas">
          {AREAS.map((a) => (
            <a key={a.chave} href={`#/${a.chave}`} aria-current={a.chave === area ? 'page' : undefined}>
              {a.nome}
            </a>
          ))}
        </nav>
        <div className="topo-acoes">
          <Botao onClick={buscar} aria-keyshortcuts="Control+K" title="Atalho: Ctrl+K">
            Buscar
          </Botao>
          <BotaoImportar />
        </div>
      </header>
      <main ref={principal}>
        {area === 'hoje' && <Hoje />}
        {area === 'elenco' && <Elenco registrar={() => registrar('jogador')} />}
        {area === 'estatisticas' && <Estatisticas />}
        {area === 'mercado' && <Mercado />}
        {area === 'temporada' && <Temporada registrar={registrarJogo} />}
        {area === 'historia' && <Historia />}
      </main>
      <Rodape>
        <Botao tipo="discreto" onClick={escolherRegistro} aria-keyshortcuts={atalhoR ? 'R' : undefined} title={atalhoR ? 'Atalho: R' : undefined}>
          Registrar à mão
        </Botao>
      </Rodape>
      {aberto === 'registrar' && <Registrar tipo={tipo} area={area} aoFechar={fechar} />}
      {aberto === 'busca' && <Busca aoFechar={fechar} />}
    </div>
  )
}
