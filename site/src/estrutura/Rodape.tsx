import { useState } from 'react'
import { escolherTema, TEMAS, temaEscolhido, type Tema } from '../ui/tema'

/** Pé de todas as páginas: a escolha do tema, fora do caminho. */
export function Rodape() {
  const [tema, setTema] = useState(temaEscolhido)
  return (
    <footer className="rodape">
      <label htmlFor="tema">Tema do site</label>
      <select
        id="tema"
        className="controle"
        value={tema}
        onChange={(e) => {
          const novo = e.target.value as Tema
          escolherTema(novo)
          setTema(novo)
        }}
      >
        {TEMAS.map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
      </select>
    </footer>
  )
}
