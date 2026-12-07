import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { I18nProvider } from 'react-aria-components'
import './index.css'
import App from './App.tsx'

// Guarda la app en el dispositivo para abrirla y fichar sin red. Solo en el compilado y fuera
// del buzón público anónimo: quien abre el buzón sin sesión no instala la PWA interna.
if (import.meta.env.PROD && 'serviceWorker' in navigator && !window.location.pathname.startsWith('/buzon-anonimo')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Idioma de los controles de React Aria (fechas, calendario, búsqueda en listas). */}
    <I18nProvider locale="es-MX">
      <App />
    </I18nProvider>
  </StrictMode>,
)
