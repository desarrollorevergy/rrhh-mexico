import { Menu } from 'lucide-react'
import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/index.ts'
import { BrandLogo } from './BrandLogo.tsx'
import { Breadcrumbs } from './Breadcrumbs.tsx'
import { SiteSwitcher } from './SiteSwitcher.tsx'
import { UserMenu } from './UserMenu.tsx'
import { ViewAsNotice } from './ViewAsNotice.tsx'

// El selector de usuario de prueba solo existe en desarrollo; en producción ni se descarga.
const DevUserSwitcher = import.meta.env.DEV ? lazy(() => import('../dev/DevUserSwitcher.tsx')) : null

/**
 * Cabecera común: menú (móvil y tableta), logo, migas de pan (desde 768 px), «Ver como», sede, cuenta.
 * Alto fijo de 56 px. Tiene que caber en 360 px (Android pequeño): por debajo de 480 px la sede pasa
 * al menú de la cuenta y el aviso de «Ver como» baja a una franja propia (ViewAsNotice `bar`).
 */
export function Header({ onOpenMenu }: { onOpenMenu: () => void }) {
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface px-2 min-[700px]:px-4">
      <Button variant="ghost" square aria-label="Abrir menú de navegación" onClick={onOpenMenu} className="lg:hidden">
        <Menu size={20} aria-hidden="true" />
      </Button>

      <Link
        to="/"
        title="Inicio"
        className="flex h-10 shrink-0 items-center rounded-control px-1 focus-visible:outline-2 focus-visible:outline-accent"
      >
        <BrandLogo />
      </Link>

      <div className="hidden min-w-0 flex-1 border-l border-border pl-3 md:block">
        <Breadcrumbs />
      </div>
      <div className="flex-1 md:hidden" />

      <ViewAsNotice variant="chip" />
      <div className="shrink-0 max-[479px]:hidden">
        <SiteSwitcher />
      </div>
      {DevUserSwitcher && (
        <Suspense fallback={null}>
          <DevUserSwitcher />
        </Suspense>
      )}
      <UserMenu />
    </header>
  )
}
