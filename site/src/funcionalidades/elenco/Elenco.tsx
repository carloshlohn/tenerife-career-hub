import { useEffect, useRef } from 'react'
import { useRepo } from '../../dados/useRepo'
import { Pagina, Vazio } from '../../estrutura/Pagina'
import { useRota } from '../../estrutura/rotas'
import { BotaoLink } from '../../ui/Botao'
import { carregarElenco } from './dadosElenco'
import './elenco.css'
import { Jogador } from './Jogador'
import { Lista } from './Lista'

export function Elenco({ registrar }: { registrar: () => void }) {
  const { resto, parametros } = useRota()
  const { dados, erro, carregando } = useRepo(carregarElenco)
  const aberto = resto[0]
  // O mesmo ID pode ter pertencido a outro jogador: na dúvida, vale quem está no elenco.
  const jogador =
    dados?.jogadores.find((j) => j.id === aberto) ??
    dados?.jogadores
      .filter((j) => String(j.jogadorId) === aberto)
      .sort((a, b) => Number(b.noElenco) - Number(a.noElenco))[0]

  const anterior = useRef(aberto)
  useEffect(() => {
    if (anterior.current === aberto) return
    anterior.current = aberto
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
  }, [aberto])

  if (erro) {
    return (
      <Pagina titulo="Elenco" resumo="Quem você tem e onde cada um joga.">
        <Vazio acao={<BotaoLink href="#/hoje">Ver seus dados</BotaoLink>}>
          Não foi possível ler o elenco: {erro.message}
        </Vazio>
      </Pagina>
    )
  }
  if (aberto === undefined) {
    return <Lista dados={dados} posicaoAberta={parametros.get('posicao')} registrar={registrar} />
  }
  if (!dados || !jogador) {
    return (
      <Pagina titulo="Elenco" resumo="Quem você tem e onde cada um joga.">
        <Vazio acao={<BotaoLink href="#/elenco">Ver elenco</BotaoLink>}>
          {carregando ? 'Abrindo o jogador.' : 'Este jogador não está entre os guardados.'}
        </Vazio>
      </Pagina>
    )
  }
  return <Jogador key={jogador.id} registro={jogador} dados={dados} />
}
