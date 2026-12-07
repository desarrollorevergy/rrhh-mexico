import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/authContext.ts'
import { entryPath, MODULES, visibleSections } from '../navigation/modules.ts'
import { cx, Page, PageHeader } from '../ui/index.ts'

/**
 * Carcasa de un módulo con varias pantallas. Las pantallas salen de `sections` en modules.ts:
 * - En escritorio (≥1024 px) se navega desde la barra lateral.
 * - En móvil y tableta aparece la barra inferior, al alcance del pulgar.
 * Si el rol no ve ninguna pantalla, explica por qué; si se entra a la raíz del módulo sin pantalla
 * índice, lleva a la de entrada de su rol (entryPath).
 */
export function ModuleLayout({ path }: { path: string }) {
  const user = useAuth()
  const { pathname } = useLocation()
  const module = MODULES.find((item) => item.path === path)
  if (!module) throw new Error(`Módulo desconocido: ${path}`)

  const sections = visibleSections(module, user)

  if (sections.length === 0) {
    return (
      <Page>
        <PageHeader eyebrow={module.title.toUpperCase()} title="Sin acceso" subtitle={module.noAccess} />
      </Page>
    )
  }

  const atRoot = pathname === module.path || pathname === `${module.path}/`
  if (atRoot && !sections.some((section) => section.to === module.path)) return <Navigate to={entryPath(module, user)} replace />

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        <Outlet />
      </div>

      {sections.length > 1 && (
        <nav aria-label={module.title} className="flex shrink-0 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
          {sections.map(({ to, end, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx(
                  'flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-xs font-semibold',
                  'focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
                  isActive ? 'text-accent' : 'text-muted hover:text-text',
                )
              }
            >
              <Icon size={22} aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  )
}
