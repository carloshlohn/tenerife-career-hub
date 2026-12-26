import { useCallback, useEffect, useState } from 'react'
import { useRepo } from '../../dados/useRepo'
import type { Acontecimento } from '../../dados/modelos'
import type { Jogado } from '../../dominio/mar'
import { jaJogada } from '../../dominio/mar'
import { Assunto } from '../../estrutura/Pagina'
import { LinhaDoMar } from '../../ui/LinhaDoMar'
import { JogoAberto } from '../hoje/JogoAberto'
import { Cronica } from './Cronica'
import { carregarHistoria, escreverCronica, reescrever, type Entrada } from './dadosHistoria'
import './Historia.css'
import { Marcos } from './Marcos'
import { Recordes } from './Recordes'
import { Registro } from './Registro'
import { Temporadas } from './Temporadas'

const SEM_JOGOS: Jogado[] = []

export function Historia({ registrar }: { registrar: () => void }) {
  const { dados, erro } = useRepo(carregarHistoria)
  const [jogo, setJogo] = useState<Jogado | null>(null)
  const [registro, setRegistro] = useState<Acontecimento | null>(null)
  const [falha, setFalha] = useState<string | null>(null)
  const fechar = useCallback(() => { setJogo(null); setRegistro(null) }, [])
  const avisar = useCallback((e: unknown) => setFalha((e as Error).message), [])

  const faltaEscrever = dados?.faltaEscrever
  useEffect(() => {
    if (faltaEscrever) escreverCronica().catch(avisar)
  }, [faltaEscrever, dados, avisar])

  function ver({ acontecimento }: Entrada) {
    const partida = acontecimento.tipo === 'resultado' && dados?.partidas.find((p) => p.id === acontecimento.refId)
    if (partida && jaJogada(partida)) setJogo(partida)
    else setRegistro(acontecimento)
  }

  return (
    <div className="historia">
      {/* A faixa do título é montada aqui para a linha do mar emendar nela. */}
      <header className="pagina-topo sobre-azul">
        <div>
          <h1 tabIndex={-1}>História</h1>
          <p>A memória da carreira. Os textos são ficção escrita sobre o que foi registrado.</p>
        </div>
      </header>
      <LinhaDoMar jogos={dados?.liga ?? SEM_JOGOS} semPlacar={dados?.semPlacar} aoAbrir={setJogo} />
      <div className="pagina-corpo">
        {erro && <p className="historia-erro" role="alert">Não foi possível ler os seus dados: {erro.message}</p>}
        {falha && <p className="historia-erro" role="alert">Não foi possível guardar o texto: {falha}</p>}
        {dados && (
          <>
            <Assunto titulo="Crônica">
              <Cronica
                entradas={dados.cronica}
                registrar={registrar}
                aoVer={ver}
                aoReescrever={(id) => { setFalha(null); reescrever(id).catch(avisar) }}
              />
            </Assunto>
            <Assunto titulo="Temporadas encerradas">
              <Temporadas temporadas={dados.temporadas} partidas={dados.partidas} />
            </Assunto>
            <Assunto titulo="Recordes">
              <Recordes partidas={dados.partidas} nomes={dados.nomes} aoAbrir={setJogo} />
            </Assunto>
          </>
        )}
        <Assunto titulo="Marcos do clube">
          <Marcos />
        </Assunto>
      </div>
      {jogo && dados && <JogoAberto jogo={jogo} nomes={dados.nomes} aoFechar={fechar} />}
      {registro && dados && <Registro acontecimento={registro} dados={dados} aoFechar={fechar} />}
    </div>
  )
}
