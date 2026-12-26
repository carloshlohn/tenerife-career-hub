// As escolhas do usuário que não são da carreira em si.
import { useState, type FormEvent } from 'react'
import { novoRegistro } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { useRepo } from '../../dados/useRepo'
import { ligarAtalhoR, useAtalhoR } from '../../estrutura/atalhoR'
import { Botao } from '../../ui/Botao'

const lerNome = async () => {
  const valor = (await repos.preferencias.obter('treinador'))?.valor
  return typeof valor === 'string' ? valor : ''
}

function NomeDoTreinador({ guardado }: { guardado: string }) {
  const [nome, setNome] = useState(guardado)
  // O nome guardado pode mudar por fora, ao restaurar um backup.
  const [visto, setVisto] = useState(guardado)
  if (visto !== guardado) {
    setVisto(guardado)
    setNome(guardado)
  }
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')

  async function salvar(evento: FormEvent) {
    evento.preventDefault()
    const limpo = nome.trim()
    setAviso('')
    setErro('')
    try {
      if (limpo) await repos.preferencias.salvar({ ...novoRegistro('jogo', 'manual'), id: 'treinador', valor: limpo })
      else await repos.preferencias.remover('treinador')
      setNome(limpo)
      setAviso(limpo ? 'Nome salvo.' : 'Sem nome: a História diz “o treinador”.')
    } catch (falha) {
      setErro(`O nome não foi salvo. ${(falha as Error).message}`)
    }
  }

  return (
    <form onSubmit={(e) => void salvar(e)}>
      <label>
        Nome do treinador
        <input
          className="controle"
          autoComplete="off"
          maxLength={60}
          value={nome}
          onChange={(e) => {
            setNome(e.target.value)
            setAviso('')
          }}
        />
      </label>
      <Botao type="submit">Salvar nome</Botao>
      <p>Aparece nos textos que a História escrever daqui em diante.</p>
      <p role="status">{aviso}</p>
      {erro && <p className="backup-erro" role="alert">{erro}</p>}
    </form>
  )
}

export function Opcoes() {
  const { dados: nome } = useRepo(lerNome)
  const atalho = useAtalhoR()
  const [atalhoSalvo, setAtalhoSalvo] = useState(true)
  return (
    <div className="opcoes">
      {nome !== undefined && <NomeDoTreinador guardado={nome} />}
      <label className="marcar">
        <input type="checkbox" checked={!atalho} onChange={(e) => setAtalhoSalvo(ligarAtalhoR(!e.target.checked))} />
        Desligar atalho R
      </label>
      {!atalhoSalvo && <p role="alert">O navegador não deixou salvar esta escolha: ela vale até você fechar a página.</p>}
    </div>
  )
}
