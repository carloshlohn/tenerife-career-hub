// Os fluxos do dia a dia num navegador de verdade, com a carreira fictícia: com rede e, depois, sem ela.
import { expect, test, type Page } from '@playwright/test'
import { cp, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gerarArquivoFicticio } from '../scripts/gerar-ficticio.mjs'

const BASE = '/tenerife-career-hub/'
const CONSTRUIDO = fileURLToPath(new URL('../dist', import.meta.url))
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.woff': 'font/woff',
}

/** Como o GitHub Pages: o site numa subpasta, com os mesmos dez minutos de cópia no navegador. */
async function servir(pasta: string, porta = 0): Promise<{ endereco: string; porta: number; parar: () => Promise<void> }> {
  const servidor: Server = createServer((pedido, resposta) => {
    const caminho = new URL(pedido.url!, 'http://local').pathname
    const arquivo = resolve(pasta, caminho.slice(BASE.length) || 'index.html')
    const dentro = caminho.startsWith(BASE) && arquivo.startsWith(resolve(pasta) + sep)
    ;(dentro ? readFile(arquivo) : Promise.reject(new Error('fora do site'))).then(
      (conteudo) => {
        resposta.writeHead(200, {
          'content-type': TIPOS[extname(arquivo)] ?? 'application/octet-stream', 'cache-control': 'max-age=600',
        })
        resposta.end(conteudo)
      },
      () => resposta.writeHead(404).end(),
    )
  })
  await new Promise<void>((pronto) => servidor.listen(porta, '127.0.0.1', pronto))
  const escolhida = (servidor.address() as { port: number }).port
  return {
    endereco: `http://127.0.0.1:${escolhida}${BASE}`,
    porta: escolhida,
    parar: () =>
      new Promise<void>((pronto) => {
        servidor.close(() => pronto())
        servidor.closeAllConnections()
      }),
  }
}

/** Espera a cópia para uso sem rede ficar pronta e no comando da página. */
const prontoSemRede = (page: Page) =>
  page.waitForFunction(async () => {
    await navigator.serviceWorker.ready
    return navigator.serviceWorker.controller !== null
  })

/** Registrar à mão fica no pé de toda página. */
const registrar = (page: Page) => page.locator('footer').getByRole('button', { name: 'Registrar à mão' })
const area = (page: Page, nome: string) => page.getByRole('navigation', { name: 'Áreas' }).getByRole('link', { name: nome })

async function importar(page: Page, dataCarreira: string) {
  await area(page, 'Hoje').click()
  await page.getByLabel('Arquivo do save').setInputFiles({
    name: `tenerife-${dataCarreira}.json.gz`, mimeType: 'application/gzip', buffer: gerarArquivoFicticio({ dataCarreira }),
  })
  const painel = page.getByRole('dialog', { name: 'Conferir importação' })
  await painel.getByRole('button', { name: 'Importar', exact: true }).click()
  await expect(painel).toBeHidden()
  await expect(page.getByText(/^Última importação: carreira em/)).toBeVisible()
}

/** O leitor gravou um arquivo na pasta: o site avisa ao abrir, e nada entra sem a prévia. */
async function acharNaPasta(page: Page, dataCarreira: string, aviso: string) {
  await area(page, 'Hoje').click()
  // Uma pasta de verdade do navegador, no lugar da que o usuário escolheria.
  const abrirPasta = () => { Object.assign(window, { showDirectoryPicker: () => navigator.storage.getDirectory() }) }
  await page.addInitScript(abrirPasta)
  await page.evaluate(async (dados) => {
    const pasta = await navigator.storage.getDirectory()
    const escrita = await (await pasta.getFileHandle(dados.nome, { create: true })).createWritable()
    await escrita.write(Uint8Array.from(dados.bytes))
    await escrita.close()
  }, { nome: `tenerife-${dataCarreira}.json.gz`, bytes: [...gerarArquivoFicticio({ dataCarreira })] })
  await page.reload()
  await page.getByRole('button', { name: 'Escolher a pasta dos arquivos' }).click()
  // A escolha fica no pé da página, e o aviso, no topo.
  await expect(page.getByText(aviso)).toBeInViewport()
  await page.reload()
  await page.getByRole('status').filter({ hasText: aviso }).getByRole('button', { name: 'Importar' }).click()
  const painel = page.getByRole('dialog', { name: 'Conferir importação' })
  await painel.getByRole('button', { name: 'Importar', exact: true }).click()
  await expect(painel).toBeHidden()
  await expect(page.getByText(aviso)).toBeHidden()
}

async function registrarJogo(page: Page, adversario: string) {
  await registrar(page).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Jogo/ }).click()
  const painel = page.getByRole('dialog', { name: 'Registrar jogo' })
  await painel.getByLabel('Adversário', { exact: true }).fill(adversario)
  await painel.getByLabel('Gols: Tenerife').fill('2')
  await painel.getByLabel(`Gols: ${adversario}`).fill('1')
  await painel.getByRole('button', { name: 'Salvar jogo' }).click()
  await expect(painel.getByText(`Tenerife 2 x 1 ${adversario}`)).toBeVisible()
  await painel.getByRole('button', { name: 'Concluir' }).click()
}

async function verEstatisticas(page: Page) {
  await area(page, 'Estatísticas').click()
  await expect(page.getByRole('table', { name: 'Números dos jogadores' }).getByRole('row').nth(1)).toBeVisible()
  await page.getByRole('navigation', { name: 'Estatísticas' }).getByRole('link', { name: 'Time' }).click()
  await expect(page.getByRole('table', { name: 'Contra a liga' })).toBeVisible()
}

async function buscarVolante(page: Page) {
  await area(page, 'Mercado').click()
  await page.getByRole('navigation', { name: 'Mercado' }).getByRole('link', { name: 'Buscar' }).click()
  await page.getByLabel('Posição').selectOption({ label: 'Volante' })
  await page.getByLabel('Só quem está ao alcance').uncheck()
  await expect(page.getByRole('status').filter({ hasText: /\d+ jogador/ })).toBeVisible()
  await expect(page.getByRole('table', { name: 'Jogadores encontrados' }).getByRole('row').nth(1)).toBeVisible()
}

/** Uma compra que estoura o saldo da temporada: o alerta avisa, e o registro é salvo mesmo assim. */
async function negocioComAlerta(page: Page, nome: string) {
  await registrar(page).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Transferência/ }).click()
  const painel = page.getByRole('dialog', { name: 'Registrar transferência' })
  await painel.getByLabel('Nome do jogador').fill(nome)
  await painel.getByLabel(/^Valor \(/).fill('900000000')
  await painel.getByRole('button', { name: 'Registrar transferência' }).click()
  await expect(painel.getByText(/alertas? da filosofia/)).toBeVisible()
  await painel.getByRole('button', { name: 'Registrar mesmo assim' }).click()
  await expect(painel.getByText('Transferência registrada')).toBeVisible()
  await painel.getByRole('button', { name: 'Concluir' }).click()
}

/** Baixa uma cópia, registra um jogo e volta à cópia: o jogo some, e o resto fica. */
async function restaurarBackup(page: Page, antes: string, depois: string) {
  await area(page, 'Hoje').click()
  const baixando = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Baixar cópia', exact: true }).click()
  const copia = await (await baixando).path()
  await registrarJogo(page, depois)
  await area(page, 'Temporada').click()
  await expect(page.getByRole('link', { name: new RegExp(depois) })).toBeVisible()

  await area(page, 'Hoje').click()
  await page.getByLabel('Arquivo de backup').setInputFiles(copia)
  const painel = page.getByRole('dialog', { name: 'Restaurar backup' })
  await painel.getByRole('button', { name: 'Substituir os dados' }).click()
  await expect(page.getByText(/^Backup restaurado/)).toBeVisible()
  await area(page, 'Temporada').click()
  await expect(page.getByRole('link', { name: new RegExp(antes) })).toBeVisible()
  await expect(page.getByRole('link', { name: new RegExp(depois) })).toHaveCount(0)
}

/** Falhas de código, que a tela pode não mostrar. */
function vigiar(page: Page): string[] {
  const falhas: string[] = []
  page.on('pageerror', (erro) => falhas.push(erro.message))
  return falhas
}

test('importar, registrar, buscar, negociar e restaurar; e tudo de novo sem rede', async ({ page, context }) => {
  const site = await servir(CONSTRUIDO)
  const falhas = vigiar(page)
  await page.goto(site.endereco)
  await prontoSemRede(page)

  await importar(page, '2026-10-15')
  await acharNaPasta(page, '2026-10-20', 'Save de 20/10 encontrado.')
  await verEstatisticas(page)
  await registrarJogo(page, 'Ilha Serrana')
  await buscarVolante(page)
  await negocioComAlerta(page, 'Teste Zandrel')
  await restaurarBackup(page, 'Ilha Serrana', 'Porto Fictício')

  // Sem rede de verdade: o servidor sai do ar, e o navegador também se diz desligado.
  await site.parar()
  await context.setOffline(true)
  await page.goto(`${site.endereco}#/hoje`)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Hoje' })).toBeAttached()

  await importar(page, '2026-11-15')
  await verEstatisticas(page)
  await registrarJogo(page, 'Vale Inventado')
  await buscarVolante(page)
  await negocioComAlerta(page, 'Outro Quivaro')
  await restaurarBackup(page, 'Vale Inventado', 'Monte Suposto')
  // As fontes também vêm da cópia guardada.
  expect(await page.evaluate(() => document.fonts.ready.then(() => [...document.fonts].some((f) => f.status === 'error')))).toBe(false)
  expect(falhas).toEqual([])
})

test('uma versão nova publicada chega na visita seguinte e passa a valer sem rede', async ({ page, context }) => {
  const pasta = await mkdtemp(join(tmpdir(), 'tenerife-e2e-'))
  await cp(CONSTRUIDO, pasta, { recursive: true })
  const site = await servir(pasta)
  try {
    await page.goto(site.endereco)
    await prontoSemRede(page)
    const caixas = () => page.evaluate(() => caches.keys())
    const [antiga] = await caixas()

    // A publicação seguinte, como um build novo: o código muda de nome, o antigo some do servidor, e a página e o
    // sw.js passam a citar o novo.
    const trocar = async (nome: string, trocas: [string | RegExp, string][]) => {
      const arquivo = join(pasta, nome)
      let texto = await readFile(arquivo, 'utf8')
      for (const [de, para] of trocas) texto = texto.replaceAll(de, para)
      await writeFile(arquivo, texto)
    }
    const antigos = (await readdir(join(pasta, 'assets'))).filter((nome) => /^index-.*\.(js|css)$/.test(nome))
    expect(antigos).toHaveLength(2)
    const novoNome = (nome: string) => nome.replace('index-', 'index-novo-')
    for (const nome of antigos) await rename(join(pasta, 'assets', nome), join(pasta, 'assets', novoNome(nome)))
    const nomes = antigos.map((nome): [string, string] => [nome, novoNome(nome)])
    await trocar('index.html', [...nomes, [/<title>.*<\/title>/g, '<title>Versão nova</title><meta name="versao" content="2">']])
    await trocar('sw.js', [...nomes, [/const VERSAO = "\w+"/g, 'const VERSAO = "seguinte"']])

    await page.reload()
    await expect(page.locator('meta[name="versao"]')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: 'Hoje' })).toBeAttached()
    await expect.poll(caixas).toEqual(['tenerife-career-hub:seguinte'])
    expect(antiga).toMatch(/^tenerife-career-hub:/)
    const guardados = () => page.evaluate(async () =>
      (await (await caches.open('tenerife-career-hub:seguinte')).keys()).map((p) => p.url.split('/').at(-1)!))
    for (const nome of antigos) {
      expect(await guardados()).toContain(novoNome(nome))
      expect(await guardados()).not.toContain(nome)
    }

    await site.parar()
    await context.setOffline(true)
    await page.reload()
    await expect(page.locator('meta[name="versao"]')).toHaveCount(1)
    await expect(page.getByRole('heading', { level: 1, name: 'Hoje' })).toBeAttached()
  } finally {
    await site.parar()
    await rm(pasta, { recursive: true, force: true })
  }
})
