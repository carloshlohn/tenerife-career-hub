// O único caminho para registrar uma transferência, venha ela da importação ou do formulário.
import { novoRegistro, type NovoRegistro, type Transferencia } from './modelos'
import { emTransacao, repos } from './repositorios'

/** Grava a transferência e o acontecimento dela. Os alertas da filosofia entram aqui (tarefa 11). */
export function registrarTransferencia(t: NovoRegistro<Transferencia>): Promise<void> {
  return emTransacao(async () => {
    await repos.transferencias.salvar(t)
    await repos.acontecimentos.salvar({
      ...novoRegistro('jogo', t.entrada),
      id: `transferencia:${t.id}`,
      tipo: 'transferencia',
      data: t.data,
      temporadaId: t.temporadaId,
      refId: t.id,
      dados: { nome: t.nome, sentido: t.sentido, tipo: t.tipo, clube: t.clube, valor: t.valor },
    })
  })
}
