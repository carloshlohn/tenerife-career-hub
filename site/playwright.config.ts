import { defineConfig } from '@playwright/test'

// Os fluxos rodam contra o site construído (`npm run e2e` constrói antes), servido em /tenerife-career-hub/.
export default defineConfig({
  testDir: 'e2e',
  timeout: 120_000,
  workers: 1,
  reporter: 'list',
  use: {
    locale: 'pt-BR',
    viewport: { width: 1280, height: 900 },
    // Para usar um Chromium já instalado, sem baixar outro.
    launchOptions: process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {},
    trace: 'retain-on-failure',
  },
})
