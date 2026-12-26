// @vitest-environment node
// Só roda no computador de quem tem o arquivo de verdade:
//   TENERIFE_ARQUIVO=/caminho/tenerife-2026-07-01.json.gz npx vitest run src/dominio/busca.real.test.ts
import { readFile } from 'node:fs/promises'
import { expect, test } from 'vitest'
import { lerArquivo } from '../importadores/lerArquivo'
import { alcanceDo, comSinal, motivo, necessidades, nomeDe, sugerir, umaCasa } from './busca'
import { preencherVagas } from './escalacao'
import { FORMACOES } from './formacoes'
import { PERFIS } from './perfis'

const caminho = process.env.TENERIFE_ARQUIVO

test.skipIf(!caminho)('as sugestões para o elenco de verdade fazem sentido', async () => {
  const { dados, jogadores } = await lerArquivo(new Blob([new Uint8Array(await readFile(caminho!))]))
  const elencoIds = new Set(dados.elencoIds)
  const elenco = jogadores.filter((j) => elencoIds.has(j.id))
  const ctx = { hoje: dados.dataCarreira, elencoIds, pesos: PERFIS }
  const vagas = FORMACOES['4-4-2']
  const alcance = alcanceDo(elenco, ctx.hoje, dados.verbaSalarial, null)
  const vistos = new Set<number>()
  const linhas = [JSON.stringify(alcance)]
  for (const n of necessidades(elenco, preencherVagas(vagas, {}, elenco), vagas, ctx)) {
    const { sugestoes, total, escondidos } = sugerir(jogadores, n, alcance, ctx, vistos)
    linhas.push(`\n${n.tipo} ${n.posicao}: ${n.motivo} (${total} servem; escondidos ${JSON.stringify(escondidos)})`)
    expect(sugestoes).toHaveLength(3)
    for (const s of sugestoes) {
      const j = s.jogador
      vistos.add(j.id)
      expect(j.genero === 'M' && !j.aposentado && j.donoId === null && !elencoIds.has(j.id)).toBe(true)
      expect(j.salario!).toBeLessThanOrEqual(alcance.salario!)
      expect(j.overall).toBeLessThanOrEqual(alcance.overall!)
      linhas.push(
        `  ${s.caminho}: ${nomeDe(j)}, ${s.idade} anos, ${j.posicoes.join('/')}, ${j.overall}/${j.potencial}, encaixe ` +
        `${umaCasa(s.nota!)} (${comSinal(umaCasa(s.diferenca!))}), ${j.salario}/sem, ${j.clube ?? 'Livre'}, ${j.liga}, até ` +
        `${j.contratoAte}. ${motivo(s, n.referencia, PERFIS)}`,
      )
    }
  }
  console.log(linhas.join('\n'))
})
