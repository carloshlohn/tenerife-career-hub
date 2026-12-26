import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './ui/fontes.css'
import './ui/tokens.css'
import { App } from './App'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Depois da primeira visita, o site abre sem rede (ver sw.js).
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Sem ele, o site só deixa de abrir fora da rede.
    navigator.serviceWorker.register('./sw.js').catch(() => {})
  })
}
