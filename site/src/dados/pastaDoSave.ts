// A pasta em que o leitor grava os arquivos (File System Access, no Chrome e no Edge): o site a lembra e procura nela um
// save mais novo. Só lê, e nada é importado daqui.
import { lerCabecalhoDe } from '../importadores/lerArquivo'
import { novoRegistro } from './modelos'
import { repos } from './repositorios'

type Permissao = 'granted' | 'denied' | 'prompt'
interface Entrada { kind: string; name: string; getFile?(): Promise<File> }

/** O que se usa da pasta. Estes tipos não vêm no TypeScript. */
export interface PastaDoSave {
  name: string
  queryPermission(opcoes: { mode: 'read' }): Promise<Permissao>
  requestPermission(opcoes: { mode: 'read' }): Promise<Permissao>
  values(): AsyncIterable<Entrada>
}
type Escolher = (opcoes: { id: string; mode: 'read' }) => Promise<PastaDoSave>
const escolhedor = () => (globalThis as { showDirectoryPicker?: Escolher }).showDirectoryPicker

export const lePasta = () => escolhedor() !== undefined

// O prefixo "backup:" mantém o registro fora do backup: a pasta só vale neste navegador.
const ID = 'backup:pasta-do-save'

export const obterPastaDoSave = async () => ((await repos.preferencias.obter(ID))?.valor as PastaDoSave | undefined) ?? null
const guardar = (valor: PastaDoSave) => repos.preferencias.salvar({ ...novoRegistro('jogo', 'manual'), id: ID, valor })

/** Precisa vir de um clique. Fechar a escolha sem escolher não muda nada. */
export async function escolherPastaDoSave(): Promise<PastaDoSave | null> {
  try {
    const pasta = await escolhedor()!({ id: 'tenerife-saves', mode: 'read' })
    await guardar(pasta)
    return pasta
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === 'AbortError') return null
    throw erro
  }
}

export const esquecerPastaDoSave = () => repos.preferencias.remover(ID)

export type Procura =
  | { situacao: 'novo'; data: string; arquivo: File }
  | { situacao: 'nada' | 'permissao' | 'falhou' }

const DO_LEITOR = /^tenerife-(\d{4}-\d{2}-\d{2})\b.*\.json\.gz$/i

/** Se há na pasta um arquivo que ainda não foi importado e é mais novo. Só pede permissão com `pedir`, num clique. */
export async function procurarSave(pasta: PastaDoSave, pedir = false): Promise<Procura> {
  try {
    const modo = { mode: 'read' } as const
    let permissao = await pasta.queryPermission(modo)
    if (permissao !== 'granted' && pedir) permissao = await pasta.requestPermission(modo)
    if (permissao !== 'granted') return { situacao: 'permissao' }

    let data = ''
    let daData: Entrada[] = []
    for await (const entrada of pasta.values()) {
      const dia = entrada.kind === 'file' ? DO_LEITOR.exec(entrada.name)?.[1] : undefined
      if (dia === undefined || dia < data) continue
      daData = dia === data ? [...daData, entrada] : [entrada]
      data = dia
    }
    // Inclui as arquivadas: quem voltou a carreira já viu aquele save.
    const vistas = await repos.importacoes.listar({ arquivados: true })
    const ultima = vistas.filter((i) => !i.arquivado).sort((a, b) => a.dataCarreira.localeCompare(b.dataCarreira)).at(-1)
    if (data === '' || (ultima && data < ultima.dataCarreira)) return { situacao: 'nada' }

    const lidos = (await Promise.all(daData.map(async (e) => {
      // Arquivo estragado, ou que saiu da pasta no meio da procura, não derruba a procura dos outros.
      try {
        const arquivo = await e.getFile!()
        return [{ arquivo, cabecalho: await lerCabecalhoDe(arquivo) }]
      } catch {
        return []
      }
    }))).flat()
    const maisNovo = lidos.sort((a, b) =>
      Date.parse(a.cabecalho.geradoEm) - Date.parse(b.cabecalho.geradoEm) || a.arquivo.lastModified - b.arquivo.lastModified).at(-1)
    if (!maisNovo || vistas.some((i) => i.sha256 === maisNovo.cabecalho.sha256)) return { situacao: 'nada' }
    // Da mesma data, só interessa o que foi lido depois do importado.
    const lidoAntes = ultima?.dataCarreira === data && Date.parse(maisNovo.cabecalho.geradoEm) < Date.parse(ultima.geradoEm)
    return lidoAntes ? { situacao: 'nada' } : { situacao: 'novo', data, arquivo: maisNovo.arquivo }
  } catch {
    return { situacao: 'falhou' }
  }
}
