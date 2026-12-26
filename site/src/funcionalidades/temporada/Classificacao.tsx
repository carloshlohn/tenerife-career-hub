import { useId, useState, type FormEvent } from 'react'
import type { Temporada } from '../../dados/modelos'
import { salvarPosicao } from '../../dados/temporadas'
import { diaEMes } from '../../dominio/datas'
import { TENERIFE, type Posicao } from '../../dominio/temporada'
import { Botao } from '../../ui/Botao'
import { Valor } from '../../ui/Valor'

/** Vizinhos do Tenerife mostrados de cada lado antes de abrir a tabela inteira. */
const VIZINHOS = 3

/** A tabela do save ou, sem ela, a posição que o usuário digita. */
export function Classificacao({ posicao, temporada, jogosDaLiga }: {
  posicao: Posicao; temporada: Temporada; jogosDaLiga: number
}) {
  const [inteira, setInteira] = useState(false)
  const { tabela } = posicao
  if (!tabela) return <PosicaoDigitada key={temporada.id} temporada={temporada} />

  const linhas = [...tabela.linhas].sort((a, b) => a.posicao - b.posicao)
  const onde = linhas.findIndex((l) => l.clubeId === TENERIFE)
  const primeira = Math.max(0, Math.min(onde - VIZINHOS, linhas.length - 2 * VIZINHOS - 1))
  const visiveis = inteira ? linhas : linhas.slice(primeira, primeira + 2 * VIZINHOS + 1)
  const empatados = visiveis.some((l, i) => i > 0 && visiveis[i - 1]!.pontos === l.pontos)
  const depois = jogosDaLiga - (posicao.linha?.jogos ?? jogosDaLiga)
  return (
    <>
      <table className="classificacao">
        <caption className="so-leitor">Classificação da liga em {diaEMes(tabela.data)}</caption>
        <thead>
          <tr>
            <th scope="col"><span className="so-leitor">Posição</span></th>
            <th scope="col">Clube</th>
            <th scope="col"><abbr title="Jogos">J</abbr></th>
            <th scope="col" className="classificacao-ved"><abbr title="Vitórias">V</abbr></th>
            <th scope="col" className="classificacao-ved"><abbr title="Empates">E</abbr></th>
            <th scope="col" className="classificacao-ved"><abbr title="Derrotas">D</abbr></th>
            <th scope="col"><abbr title="Saldo de gols">SG</abbr></th>
            <th scope="col"><abbr title="Pontos">Pts</abbr></th>
          </tr>
        </thead>
        <tbody>
          {visiveis.map((l) => {
            const saldo = l.golsPro - l.golsContra
            return (
              <tr key={l.clubeId} className={l.clubeId === TENERIFE ? 'sobre-azul' : undefined}>
                <td>{l.posicao}</td>
                <th scope="row"><Valor>{l.clube}</Valor></th>
                <td>{l.jogos}</td>
                <td className="classificacao-ved">{l.vitorias}</td>
                <td className="classificacao-ved">{l.empates}</td>
                <td className="classificacao-ved">{l.derrotas}</td>
                <td>{saldo > 0 ? `+${saldo}` : saldo < 0 ? `−${-saldo}` : 0}</td>
                <td><strong>{l.pontos}</strong></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <p className="temporada-nota">
        Do save de {diaEMes(tabela.data)}.{empatados && ' Entre clubes com os mesmos pontos, a ordem do jogo pode ser outra.'}
        {depois > 0 && ` Ainda não conta ${depois === 1 ? 'o último jogo registrado' : `os últimos ${depois} jogos registrados`}: importe o save para atualizar.`}
      </p>
      {linhas.length > visiveis.length || inteira ? (
        <Botao onClick={() => setInteira(!inteira)} aria-expanded={inteira}>
          {inteira ? 'Mostrar só a parte do Tenerife' : `Mostrar os ${linhas.length} clubes`}
        </Botao>
      ) : null}
    </>
  )
}

function PosicaoDigitada({ temporada }: { temporada: Temporada }) {
  const id = useId()
  const [texto, setTexto] = useState(String(temporada.posicaoDigitada ?? ''))
  const [aviso, setAviso] = useState<{ erro: boolean; texto: string } | null>(null)
  if (temporada.encerrada) {
    return <p>Posição final: <Valor>{temporada.posicaoDigitada === null ? null : `${temporada.posicaoDigitada}º`}</Valor></p>
  }
  async function salvar(evento: FormEvent) {
    evento.preventDefault()
    const valor = texto.trim() === '' ? null : Number(texto)
    if (valor !== null && !(Number.isInteger(valor) && valor >= 1 && valor <= 30)) {
      return setAviso({ erro: true, texto: 'Use um número de 1 a 30.' })
    }
    try {
      await salvarPosicao(temporada, valor)
      setAviso({ erro: false, texto: 'Posição salva.' })
    } catch (erro) {
      setAviso({ erro: true, texto: `A posição não foi salva. ${(erro as Error).message}` })
    }
  }
  return (
    <form className="posicao-digitada" noValidate onSubmit={(e) => void salvar(e)}>
      <label htmlFor={id}>Posição do Tenerife na liga</label>
      <div className="acoes">
        <input
          id={id} className="controle" inputMode="numeric" autoComplete="off" maxLength={2} value={texto}
          aria-invalid={aviso?.erro || undefined} aria-describedby={`${id}-nota`}
          onChange={(e) => { setTexto(e.target.value); setAviso(null) }}
        />
        <Botao type="submit">Salvar posição</Botao>
      </div>
      {aviso && <p role="status" className={aviso.erro ? 'falha' : undefined}>{aviso.texto}</p>}
      <p id={`${id}-nota`} className="temporada-nota">Ao importar o save, a tabela completa entra aqui e vale no lugar deste número.</p>
    </form>
  )
}
