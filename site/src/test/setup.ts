import '@testing-library/jest-dom/vitest'
import 'fake-indexeddb/auto'
import { cleanup } from '@testing-library/react'
import { webcrypto } from 'node:crypto'
import { CompressionStream, DecompressionStream } from 'node:stream/web'
import { afterEach } from 'vitest'

// O jsdom pode não ter estas APIs do navegador; as do Node servem.
if (!globalThis.DecompressionStream) Object.assign(globalThis, { DecompressionStream })
if (!globalThis.CompressionStream) Object.assign(globalThis, { CompressionStream })
if (!globalThis.crypto?.subtle) Object.defineProperty(globalThis, 'crypto', { value: webcrypto })
// O Blob e o File do jsdom não têm stream(), que todo navegador tem.
if (!Blob.prototype.stream) {
  Blob.prototype.stream = function (this: Blob) {
    const blob = this
    return new ReadableStream({
      async start(controle) {
        controle.enqueue(new Uint8Array(await blob.arrayBuffer()))
        controle.close()
      },
    })
  }
}

// O jsdom não calcula tamanhos nem rola; sem isto, a Tabela virtual não desenharia nenhuma linha.
if (typeof window !== 'undefined') {
  Object.defineProperties(HTMLElement.prototype, {
    clientHeight: { configurable: true, get: () => 640 },
    clientWidth: { configurable: true, get: () => 1280 },
    scrollHeight: { configurable: true, get: () => 1_000_000 },
  })
  window.scrollTo = () => {}
  Element.prototype.scrollTo = function (this: Element, opcoes?: ScrollToOptions | number) {
    if (typeof opcoes === 'object') this.scrollTop = opcoes.top ?? this.scrollTop
    this.dispatchEvent(new Event('scroll'))
  }
}

afterEach(cleanup)
