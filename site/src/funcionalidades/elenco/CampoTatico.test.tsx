import { render } from '@testing-library/react'
import { expect, test } from 'vitest'
import { gerarCarreiraFicticia } from '../../../scripts/gerar-ficticio.mjs'
import type { DadosJogador } from '../../dados/modelos'
import { lugares } from '../../dominio/escalacao'
import { CampoTatico } from './CampoTatico'

test('a camisa mostra o número e, sem ele, o overall', () => {
  const dados = gerarCarreiraFicticia()
  const [goleiro, zagueiro] = dados.linhas
    .map((l) => Object.fromEntries(dados.colunas.map((c, i) => [c, l[i]])) as unknown as DadosJogador)
    .filter((j) => ['GK', 'CB'].includes(j.posicoes[0]!))
    .filter((j, i, todos) => todos.findIndex((o) => o.posicoes[0] === j.posicoes[0]) === i) as [DadosJogador, DadosJogador]
  const elenco = [{ ...goleiro, overall: 71 }, { ...zagueiro, overall: 68 }]
  const ocupados = lugares('4-4-2', { gol: elenco[0]!.id, 'zag-e': elenco[1]!.id }, elenco, undefined)
  const { container } = render(
    <CampoTatico
      rotuloPreencher="Preencher vagas" lesionados={new Map()} hoje="2026-07-01"
      formacao="4-4-2" ocupados={ocupados} elenco={elenco} numeros={new Map([[elenco[0]!.id, 13]])}
      selecionada={null} aoEscolher={() => {}} aoTrocarFormacao={() => {}}
    />,
  )
  const camisas = [...container.querySelectorAll('.camisa text')].map((t) => t.textContent)
  expect(camisas).toContain('13')
  expect(camisas).toContain('68')
  expect(camisas).not.toContain('71')
})
