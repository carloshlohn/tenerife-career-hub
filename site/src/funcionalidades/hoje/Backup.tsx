// Onde o usuário vê que os dados estão salvos, faz cópias e restaura.
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import {
  baixavel,
  conferirBackup,
  copiasDeSeguranca,
  COPIAS_NA_PASTA,
  ErroBackup,
  exportar,
  gravaEmPasta,
  JOGOS_ENTRE_BACKUPS,
  registrarBackup,
  registrosComProblema,
  restaurar,
  salvarNaPasta,
  situacaoBackup,
  vincularArquivo,
} from '../../dados/backup'
import { ErroArmazenamento } from '../../dados/repositorios'
import { useRepo } from '../../dados/useRepo'
import { ErroImportacao } from '../../importadores/lerArquivo'
import { Botao } from '../../ui/Botao'
import { Painel } from '../../ui/Painel'
import './Backup.css'

const quando = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
export const comSegundos = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' })
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

export function mensagemDe(erro: unknown): string {
  if (erro instanceof ErroBackup || erro instanceof ErroImportacao || erro instanceof ErroArmazenamento) return erro.message
  return 'Não foi possível concluir. Recarregue a página e tente de novo.'
}

export function baixar(arquivo: Blob, nome: string) {
  const endereco = URL.createObjectURL(arquivo)
  const link = document.createElement('a')
  link.href = endereco
  link.download = nome
  link.click()
  // Depois do clique, para o navegador ter tempo de começar o download.
  setTimeout(() => URL.revokeObjectURL(endereco), 1000)
}

async function baixarCopia() {
  const agora = new Date()
  baixar(await exportar(), baixavel(agora))
  await registrarBackup(agora.toISOString())
}

/** Uma ação de cada vez, com o resultado ou o erro escrito. */
function useAcao() {
  const [ocupado, setOcupado] = useState(false)
  const [aviso, setAviso] = useState('')
  const [erro, setErro] = useState('')
  // Vale na hora, antes de a tela redesenhar.
  const emCurso = useRef(false)
  async function executar(acao: () => Promise<unknown>, feito = '') {
    if (emCurso.current) return
    emCurso.current = true
    setOcupado(true)
    setAviso('')
    setErro('')
    try {
      await acao()
      setAviso(feito)
    } catch (falha) {
      // Fechar a janela de escolher pasta não é um erro.
      if (!(falha instanceof DOMException && falha.name === 'AbortError')) setErro(mensagemDe(falha))
    } finally {
      emCurso.current = false
      setOcupado(false)
    }
  }
  return { ocupado, aviso, erro, executar }
}

/** Entra nas pendências de Hoje. Sem lembrete a dar, mostra o que vier dentro. */
export function LembreteBackup({ children }: { children: ReactNode }) {
  const { dados } = useRepo(situacaoBackup)
  const { ocupado, erro, executar } = useAcao()
  if (!dados || dados.jogosDesde < JOGOS_ENTRE_BACKUPS) return children
  return (
    <div className="vazio">
      <p>Você registrou {dados.jogosDesde} jogos desde o último backup. Baixe uma cópia para não perdê-los.</p>
      <Botao ocupado={ocupado} onClick={() => executar(baixarCopia)}>
        Baixar cópia agora
      </Botao>
      {erro && (
        <p className="backup-erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

type Protecao = 'verificando' | 'concedida' | 'negada' | 'indisponivel'

const PROTECAO: Record<Protecao, string> = {
  verificando: 'Verificando a proteção dos dados…',
  concedida: 'Proteção concedida: o navegador não apaga os dados sozinho.',
  negada: 'Proteção não concedida: o navegador pode apagar os dados se faltar espaço. Mantenha um backup recente.',
  indisponivel: 'Este navegador não oferece proteção dos dados. Mantenha um backup recente.',
}

/** Pede ao navegador que não apague os dados para liberar espaço. */
function useProtecao() {
  const [protecao, setProtecao] = useState<Protecao>('verificando')
  async function pedir() {
    const armazenamento = navigator.storage
    if (!armazenamento?.persist) return setProtecao('indisponivel')
    try {
      const concedida = (await armazenamento.persisted()) || (await armazenamento.persist())
      setProtecao(concedida ? 'concedida' : 'negada')
    } catch {
      setProtecao('negada')
    }
  }
  useEffect(() => {
    void pedir()
  }, [])
  return { protecao, pedir }
}

interface Escolhido {
  arquivo: File
  geradoEm: string
  jogos: number
  jogadores: number
}

export function Backup() {
  const { dados: situacao, erro: erroDeLeitura } = useRepo(situacaoBackup)
  const { dados: problemas } = useRepo(registrosComProblema)
  const { ocupado, aviso, erro, executar } = useAcao()
  const { protecao, pedir } = useProtecao()
  const [escolhido, setEscolhido] = useState<Escolhido | null>(null)
  const seletor = useRef<HTMLInputElement>(null)
  // O nome pode vir vazio (a raiz de um disco): o que vale é haver pasta.
  const temPasta = typeof situacao?.pasta === 'string'

  function conferir(evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0]
    // Permite escolher o mesmo arquivo outra vez.
    evento.target.value = ''
    if (!arquivo) return
    void executar(async () => setEscolhido({ arquivo, ...(await conferirBackup(arquivo)) }))
  }

  async function baixarDeAntes(em: string) {
    const copia = (await copiasDeSeguranca()).find((c) => c.em === em)
    if (copia) baixar(copia.arquivo, baixavel(new Date(em), 'antes-da-restauracao'))
  }

  const falha = (erro || erroDeLeitura) && (
    <p className="backup-erro" role="alert">
      {erro || mensagemDe(erroDeLeitura)}
    </p>
  )

  function substituir({ arquivo }: Escolhido) {
    setEscolhido(null)
    void executar(() => restaurar(arquivo), 'Backup restaurado. Os dados de antes ficaram guardados neste navegador.')
  }

  return (
    <div className="backup">
      <p>Tudo o que você registra é salvo automaticamente neste navegador.</p>
      <ul>
        {situacao && (
          <li>
            {situacao.ultimoEm ? `Último backup: ${quando(situacao.ultimoEm)}.` : 'Você ainda não fez backup.'}
          </li>
        )}
        <li>{PROTECAO[protecao]}</li>
        {temPasta && (
          <li>
            Cópias na pasta {situacao?.pasta ? `“${situacao.pasta}”` : 'escolhida'}: ficam as {COPIAS_NA_PASTA} mais
            novas.
          </li>
        )}
      </ul>

      <div className="backup-acoes">
        <Botao ocupado={ocupado} onClick={() => executar(baixarCopia, 'Cópia baixada.')}>
          Baixar cópia
        </Botao>
        <Botao ocupado={ocupado} onClick={() => seletor.current?.click()}>
          Restaurar backup
        </Botao>
        <input ref={seletor} type="file" accept=".json" aria-label="Arquivo de backup" hidden onChange={conferir} />
        {gravaEmPasta() && temPasta && (
          <Botao ocupado={ocupado} onClick={() => executar(salvarNaPasta, 'Cópia gravada na pasta.')}>
            Salvar cópia na pasta
          </Botao>
        )}
        {gravaEmPasta() && (
          <Botao ocupado={ocupado} onClick={() => executar(vincularArquivo, 'Cópia gravada na pasta.')}>
            {temPasta ? 'Trocar pasta' : 'Escolher pasta para cópias'}
          </Botao>
        )}
        {situacao?.copiasDeSeguranca.map((em) => (
          <Botao key={em} ocupado={ocupado} onClick={() => executar(() => baixarDeAntes(em))}>
            Baixar dados de antes de {comSegundos(em)}
          </Botao>
        ))}
        {protecao === 'negada' && (
          <Botao tipo="discreto" onClick={() => void pedir()}>
            Pedir proteção
          </Botao>
        )}
      </div>

      <p className="backup-nota">A base de busca de jogadores não entra na cópia: ela volta ao importar o save.</p>
      <p role="status">{aviso}</p>
      {!escolhido && falha}
      {problemas && problemas.length > 0 && (
        <div className="backup-erro">
          <p>
            Atenção: uma cópia feita agora é entregue, mas não vai poder ser restaurada enquanto{' '}
            {plural(problemas.length, 'este registro não for corrigido', 'estes registros não forem corrigidos')}:
          </p>
          <ul>
            {problemas.slice(0, 5).map((p) => (
              <li key={p} aria-label={p}>
                {p}
              </li>
            ))}
          </ul>
          {problemas.length > 5 && <p>E mais {problemas.length - 5}.</p>}
        </div>
      )}

      {escolhido && (
        <Painel
          titulo="Restaurar backup"
          aoFechar={() => setEscolhido(null)}
          rodape={
            <>
              <Botao ocupado={ocupado} onClick={() => executar(baixarCopia)}>
                Baixar os dados atuais
              </Botao>
              <Botao tipo="principal" ocupado={ocupado} onClick={() => substituir(escolhido)}>
                Substituir os dados
              </Botao>
            </>
          }
        >
          <p>
            Cópia de {quando(escolhido.geradoEm)}, com {plural(escolhido.jogos, 'jogo', 'jogos')} e{' '}
            {plural(escolhido.jogadores, 'jogador', 'jogadores')}.
          </p>
          <p>
            Tudo o que está no site hoje será substituído, menos a base de busca. Antes, o site guarda os dados atuais
            para você baixar.
          </p>
          {falha}
        </Painel>
      )}
    </div>
  )
}
