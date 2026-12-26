import { expect, test } from 'vitest'
import { partida } from '../../dados/backup.test-util'
import { novoRegistro } from '../../dados/modelos'
import { repos } from '../../dados/repositorios'
import { carregarHistoria } from './dadosHistoria'

test('a linha do mar da História também separa os jogos que só a tabela conhece', async () => {
  const importada = novoRegistro('jogo', 'importada')
  await repos.temporadas.salvar({
    ...importada, id: 't1', inicio: '2026-07-01', fim: null, encerrada: false, resumo: null, posicaoDigitada: null, verbaTransferencias: null,
  })
  await repos.partidas.salvar(partida('p1', '2026-08-01T00:00:00.000Z'))
  await repos.classificacoes.salvar({
    ...importada, data: '2026-10-01', temporadaId: 't1',
    linhas: [{ clubeId: 260, clube: null, posicao: 3, jogos: 8, vitorias: 5, empates: 1, derrotas: 2, golsPro: 9, golsContra: 5, pontos: 16 }],
  })
  const { liga, semPlacar } = await carregarHistoria()
  expect([liga.length, semPlacar]).toEqual([1, 7])
})
