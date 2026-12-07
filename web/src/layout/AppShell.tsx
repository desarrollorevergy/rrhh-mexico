import { Outlet } from 'react-router-dom'
import { SitePickerPage } from '../pages/SitePickerPage.tsx'
import { SiteProvider } from '../site/SiteProvider.tsx'
import { useSite } from '../site/sites.ts'
import { Header } from './Header.tsx'
import { Sidebar } from './Sidebar.tsx'
import { useMobileNav } from './useMobileNav.tsx'
import { ViewAsNotice } from './ViewAsNotice.tsx'

/**
 * Carcasa común de toda la plataforma:
 *   ┌──────────── cabecera (menú · logo · migas · sede · cuenta) ────────────┐
 *   │ barra lateral (≥1024 px, plegable) │ contenido de la pantalla (scroll) │
 *   └────────────────────────────────────┴────────────────────────────────────┘
 * En móvil y tableta la barra lateral pasa a un menú deslizante que abre el botón de la cabecera.
 */
export function AppShell() {
  return (
    <SiteProvider>
      <Shell />
    </SiteProvider>
  )
}

function Shell() {
  const { site } = useSite()
  const mobileNav = useMobileNav()

  // Sin sede guardada en este dispositivo, antes que cualquier pantalla (también si se entra por un
  // enlace directo) se elige la sede, a pantalla completa y sin carcasa. Después se ve la pantalla pedida.
  if (!site) return <SitePickerPage />

  return (
    <div className="flex h-dvh flex-col bg-bg text-text">
      <a
        href="#contenido"
        className="sr-only z-(--layer-skip) rounded-control bg-primary px-4 py-2 font-semibold text-on-primary focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Saltar al contenido
      </a>
      <Header onOpenMenu={mobileNav.open} />
      <ViewAsNotice variant="bar" />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main id="contenido" tabIndex={-1} className="min-w-0 flex-1 overflow-y-auto focus:outline-none">
          <Outlet />
        </main>
      </div>
      {mobileNav.drawer}
    </div>
  )
}
