// O arquivo novo na pasta do leitor: o aviso ao abrir o site e a escolha da pasta.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  escolherPastaDoSave, esquecerPastaDoSave, lePasta, obterPastaDoSave, procurarSave, type Procura,
} from '../../dados/pastaDoSave'
import { useRepo } from '../../dados/useRepo'
import { pedirImportacao } from '../../estrutura/importacao'
import { ultimaImportacao } from '../../importadores/aplicar'
import { Botao } from '../../ui/Botao'

const diaCurto = (data: string) => data.split('-').reverse().slice(0, 2).join('/')

// O aviso fica no topo, e a escolha, dentro de Importar: as duas falam da mesma procura.
let pastaFalhou = false
const ouvintes = new Set<() => void>()
function dizerFalha(falhou: boolean) {
  pastaFalhou = falhou
  for (const avisar of ouvintes) avisar()
}
const usePastaFalhou = () => useSyncExternalStore(
  (avisar) => {
    ouvintes.add(avisar)
    return () => ouvintes.delete(avisar)
  },
  () => pastaFalhou,
)

const SEM_ACESSO = 'O navegador não liberou a pasta. Tente outra ou continue escolhendo o arquivo.'

/** Procura ao abrir, ao voltar para a aba e depois de cada importação. */
export function AvisoDaPasta() {
  const { dados: pasta } = useRepo(obterPastaDoSave)
  const { dados: ultima } = useRepo(ultimaImportacao)
  const [procura, setProcura] = useState<Procura | null>(null)
  /** A procura veio de um clique, que sempre merece resposta. */
  const [pedida, setPedida] = useState(false)
  const [falha, setFalha] = useState('')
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
    const achado = pasta && lePasta() ? await procurarSave(pasta, pedir) : null
    setPedida(pedir)
    setProcura(achado)
    dizerFalha(achado?.situacao === 'falhou')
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
          {pedida
            ? 'O navegador não deu permissão para olhar a pasta. Libere o acesso nas configurações do site, no navegador, ou use Importar save.'
            : 'O navegador pede a sua permissão para olhar a pasta dos saves.'}
          <Botao onClick={() => void procurar(true)}>Procurar save novo</Botao>
        </p>
      )}
      {procura?.situacao === 'nada' && pedida && <p>Nenhum save novo na pasta.</p>}
      {procura?.situacao === 'falhou' && (
        <p>
          A pasta {pasta?.name ? `“${pasta.name}”` : 'dos saves'} não foi encontrada. Ela pode ter sido movida ou apagada.
          <Botao onClick={() => { setFalha(''); escolherPastaDoSave().catch(() => setFalha(SEM_ACESSO)) }}>Escolher outra pasta</Botao>
        </p>
      )}
      {falha && <p>{falha}</p>}
    </div>
  )
}

/** Dentro de Importar. Sem suporte no navegador, não aparece. */
export function EscolhaDaPasta() {
  const { dados: pasta } = useRepo(obterPastaDoSave)
  const [falha, setFalha] = useState('')
  const sumiu = usePastaFalhou()
  if (!lePasta()) return null
  const fazer = (acao: () => Promise<unknown>) => () => {
    setFalha('')
    acao().catch(() => setFalha(SEM_ACESSO))
  }
  return (
    <div className="importar-pasta">
      <p className="importar-nota">
        {pasta && sumiu
          ? 'O site não conseguiu abrir a pasta escolhida e não está procurando save novo. Escolha a pasta de novo.'
          : pasta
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
