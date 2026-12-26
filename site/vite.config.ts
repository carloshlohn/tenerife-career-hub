import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'

/** Grava o sw.js com a lista dos arquivos desta versão: conteúdo novo, sw.js novo, e o navegador o troca. */
function semRede(): Plugin {
  return {
    name: 'sem-rede',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, pacote) {
      const pagina = pacote['index.html']
      if (pagina?.type !== 'asset') throw new Error('Sem index.html no pacote.')
      const html = String(pagina.source)
      const modelo = readFileSync(new URL('./sw.js', import.meta.url), 'utf8')
      const arquivos = Object.keys(pacote).filter((nome) => nome !== 'index.html').sort()
      const versao = createHash('sha256').update(JSON.stringify([modelo, html, arquivos])).digest('hex').slice(0, 16)
      const preencher = (marca: string, valor: unknown) => `const ${marca} = ${JSON.stringify(valor)}`
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: modelo
          .replace("const VERSAO = ''", preencher('VERSAO', versao))
          .replace('const ARQUIVOS = []', preencher('ARQUIVOS', arquivos))
          .replace('const DA_PAGINA = []', preencher('DA_PAGINA', arquivos.filter((nome) => html.includes(nome)))),
      })
    },
  }
}

export default defineConfig({
  // Caminhos relativos: o site funciona em qualquer subpasta do GitHub Pages.
  base: './',
  plugins: [react(), semRede()],
  test: {
    environment: 'jsdom',
    // e2e/ é do Playwright (`npm run e2e`).
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
})
