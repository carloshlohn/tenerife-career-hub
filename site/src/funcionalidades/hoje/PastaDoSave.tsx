// O arquivo novo na pasta do leitor: o aviso ao abrir o site e a escolha da pasta.
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  escolherPastaDoSave, esquecerPastaDoSave, lePasta, obterPastaDoSave, procurarSave, type Procura,
} from '../../dados/pastaDoSave'
import { useRepo } from '../../dados/useRepo'
import { pedirImportacao } from '../../estrutura/importacao'
import { ultimaImportacao } from '../../importadores/aplicar'
import { Botao } from '../../ui/Botao'

const diaCurto = (data: string) => data.split('-').reverse().slice(0, 2).join('/')

/** Procura ao abrir, ao voltar para a aba e depois de cada importação. */
export function AvisoDaPasta() {
  const { dados: pasta } = useRepo(obterPastaDoSave)
  const { dados: ultima } = useRepo(ultimaImportacao)
  const [procura, setProcura] = useState<Procura | null>(null)
  const aviso = useRef<HTMLDivElement>(null)
  // Quem acabou de escolher a pasta está no pé da página: o aviso vem até a vista.
  const semPasta = useRef(false)
  useEffect(() => {
    if (pasta === null) semPasta.current = true
    if (pasta && semPasta.current && procura?.situacao === 'novo') {
      semPasta.current = false
      aviso.current?.scrollIntoView?.({ block: 'center' })
    }
  }, [pasta, procura])
  const versao = ultima === undefined ? undefined : (ultima?.sha256 ?? '')
  const procurar = useCallback(async (pedir = false) => {
    setProcura(pasta && lePasta() ? await procurarSave(pasta, pedir) : null)
  }, [pasta])

  useEffect(() => {
    if (versao === undefined) return
    void procurar()
    const voltou = () => { if (document.visibilityState === 'visible') void procurar() }
    document.addEventListener('visibilitychange', voltou)
    return () => document.removeEventListener('visibilitychange', voltou)
  }, [procurar, versao])

  return (
    <div ref={aviso} className="aviso-da-pasta" role="status">
      {procura?.situacao === 'novo' && (
        <p>
          <strong>Save de {diaCurto(procura.data)} encontrado.</strong>
          <Botao tipo="principal" onClick={() => pedirImportacao(procura.arquivo)}>Importar</Botao>
        </p>
      )}
      {procura?.situacao === 'permissao' && (
        <p>
          O navegador pede a sua permissão para olhar a pasta dos saves.
          <Botao onClick={() => void procurar(true)}>Procurar save novo</Botao>
        </p>
      )}
    </div>
  )
}

/** Dentro de Importar. Sem suporte no navegador, não aparece. */
export function EscolhaDaPasta() {
  const { dados: pasta } = useRepo(obterPastaDoSave)
  const [falha, setFalha] = useState('')
  if (!lePasta()) return null
  const fazer = (acao: () => Promise<unknown>) => () => {
    setFalha('')
    acao().catch(() => setFalha('O navegador não liberou a pasta. Tente outra ou continue escolhendo o arquivo.'))
  }
  return (
    <div className="importar-pasta">
      <p className="importar-nota">
        {pasta
          ? `O site procura save novo na pasta${pasta.name ? ` “${pasta.name}”` : ' escolhida'} ao abrir. Nada entra sem você conferir.`
          : 'Escolha a pasta “Tenerife Career Hub”, dentro de Downloads, onde o leitor grava. O site avisa quando houver save novo.'}
      </p>
      <div className="importar-acoes">
        <Botao onClick={fazer(escolherPastaDoSave)}>{pasta ? 'Trocar a pasta dos arquivos' : 'Escolher a pasta dos arquivos'}</Botao>
        {pasta && <Botao tipo="discreto" onClick={fazer(esquecerPastaDoSave)}>Parar de procurar</Botao>}
      </div>
      {falha && <p className="importar-erro" role="alert">{falha}</p>}
    </div>
  )
}
