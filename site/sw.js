// Faz o site abrir sem rede depois da primeira visita. O vite.config.ts preenche as três linhas abaixo.
const VERSAO = ''
const ARQUIVOS = []
/** Os arquivos que o index.html desta versão cita. */
const DA_PAGINA = []

// O endereço do GitHub Pages é dividido com outros sites do mesmo dono: só mexemos nas caixas com este nome.
const PREFIXO = 'tenerife-career-hub:'
const CAIXA = PREFIXO + VERSAO
const ESPERA_DA_REDE = 4000

/** Guarda a versão inteira ou nada: se falhar, o navegador tenta de novo na próxima visita. */
async function guardar() {
  const pagina = self.registration.scope
  const caixa = await caches.open(CAIXA)
  try {
    // `reload`: nada de cópia que o navegador já tinha.
    await caixa.addAll([pagina, ...ARQUIVOS].map((endereco) => new Request(endereco, { cache: 'reload' })))
    const html = await (await caixa.match(pagina)).text()
    if (DA_PAGINA.some((nome) => !html.includes(nome))) throw new Error('A página no servidor ainda é a de outra versão.')
  } catch (erro) {
    await caches.delete(CAIXA)
    throw erro
  }
}

self.addEventListener('install', (evento) => {
  evento.waitUntil(guardar().then(() => self.skipWaiting()))
})

self.addEventListener('activate', (evento) => {
  evento.waitUntil(limpar().then(() => self.clients.claim()))
})

async function limpar() {
  const nomes = await caches.keys()
  // Outra versão a caminho já pode ter aberto a caixa dela: quem limpa é ela, quando entrar. A lista vem antes
  // desta pergunta para nenhuma caixa nova passar entre as duas.
  if (self.registration.installing || self.registration.waiting) return
  await Promise.all(nomes.filter((n) => n.startsWith(PREFIXO) && n !== CAIXA).map((n) => caches.delete(n)))
}

/** A cópia guardada, se houver. Uma falha do armazenamento vale como não haver: a rede continua servindo. */
const guardado = (pedido) =>
  caches.open(CAIXA).then((caixa) => caixa.match(pedido, { ignoreVary: true })).catch(() => undefined)

/** A página vem sempre da rede, para a versão nova chegar na visita seguinte; a guardada só sem rede. */
async function abrirPagina(pedido) {
  const copia = await guardado(self.registration.scope)
  if (!copia) return fetch(pedido)
  const desistir = new AbortController()
  const espera = setTimeout(() => desistir.abort(), ESPERA_DA_REDE)
  try {
    // `no-cache`: pergunta ao servidor, mesmo que o navegador ainda ache a cópia dele recente.
    const resposta = await fetch(pedido.url, { cache: 'no-cache', signal: desistir.signal })
    // Lida inteira aqui, para uma rede que cai no meio não entregar meia página.
    return resposta.ok ? new Response(await resposta.blob(), resposta) : copia
  } catch {
    return copia
  } finally {
    clearTimeout(espera)
  }
}

self.addEventListener('fetch', (evento) => {
  const { request } = evento
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return
  // Os arquivos levam o conteúdo no nome: a cópia guardada nunca fica velha.
  evento.respondWith(
    request.mode === 'navigate' ? abrirPagina(request) : guardado(request).then((copia) => copia ?? fetch(request)),
  )
})
