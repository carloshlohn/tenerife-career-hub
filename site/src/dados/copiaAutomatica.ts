// Cópias feitas pela importação: na pasta vinculada, depois de gravar, e a de antes de arquivar.
import { COPIAS_DE_SEGURANCA, gravarNaPasta, registrarBackup, type Pasta } from './backup'
import { novoRegistro } from './modelos'
import { repos } from './repositorios'

export type CopiaNaPasta = 'semPasta' | 'semPermissao' | 'gravada' | 'falhou'

/** Grava na pasta vinculada se a permissão ainda vale. Não pede permissão nem lança erro. */
export async function copiarSePermitido(): Promise<CopiaNaPasta> {
  try {
    const estado = (await repos.preferencias.obter('backup:estado'))?.valor as { pasta?: Pasta } | undefined
    if (!estado?.pasta) return 'semPasta'
    if ((await estado.pasta.queryPermission({ mode: 'readwrite' })) !== 'granted') return 'semPermissao'
    const agora = new Date()
    await gravarNaPasta(estado.pasta, agora)
    await registrarBackup(agora.toISOString())
    return 'gravada'
  } catch {
    return 'falhou'
  }
}

// O prefixo "backup:" mantém o registro fora do backup.
const ANTES_DE_ARQUIVAR = 'backup:antes-de-arquivar'

export interface CopiaDeAntes {
  em: string
  texto: string
}

/** Os dados de antes das últimas voltas a um save antigo, da mais nova para a mais antiga. */
export async function copiasDeAntes(): Promise<CopiaDeAntes[]> {
  return ((await repos.preferencias.obter(ANTES_DE_ARQUIVAR))?.valor as CopiaDeAntes[] | undefined) ?? []
}

/** Guarda mais uma e mantém as três últimas. Chame dentro de uma transação. */
export async function guardarCopiaDeAntes(copia: CopiaDeAntes): Promise<void> {
  const copias = [copia, ...(await copiasDeAntes())].slice(0, COPIAS_DE_SEGURANCA)
  await repos.preferencias.salvar({ ...novoRegistro('jogo', 'gerada'), id: ANTES_DE_ARQUIVAR, valor: copias })
}
