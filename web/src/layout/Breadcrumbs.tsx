import { ChevronRight } from 'lucide-react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/authContext.ts'
import { entryPath, moduleOfPath, sectionOfPath, visibleSections } from '../navigation/modules.ts'
import { usePublishedPageLabel } from '../navigation/pageLabel.ts'
import { useSite } from '../site/sites.ts'
import { cx } from '../ui/index.ts'

/**
 * Último tramo de la ruta cuando no es una pantalla de la navegación («/empleados/12/editar» → «Editar»).
 * Las páginas de detalle dan su propio nombre con usePageLabel (folio o persona).
 */
function leafLabel(pathname: string): string {
  const last = pathname.split('/').filter(Boolean).at(-1) ?? ''
  if (last === 'nuevo' || last === 'nueva') return last === 'nuevo' ? 'Nuevo' : 'Nueva'
  if (last === 'editar') return 'Editar'
  return 'Detalle'
}

interface Crumb {
  label: string
  to?: string
}

/**
 * Migas de pan: «RRHH México › Contratación › Revisión › Detalle». Salen de modules.ts, así que
 * cualquier módulo o pantalla nueva aparece sin tocar este componente. Solo en pantallas anchas:
 * en móvil la cabecera de cada página ya dice dónde se está.
 */
export function Breadcrumbs() {
  const user = useAuth()
  const { pathname } = useLocation()
  const { site } = useSite()
  const module = moduleOfPath(pathname)
  const pageLabel = usePublishedPageLabel(pathname)

  const crumbs: Crumb[] = [{ label: site ? `RRHH ${site.name}` : 'Inicio', to: '/' }]
  if (module) {
    const sections = visibleSections(module, user)
    const section = sectionOfPath(module, pathname)
    crumbs.push({ label: module.title, to: entryPath(module, user) })
    // Con una sola pantalla visible, la pantalla y el módulo son lo mismo: no se repite.
    if (section && sections.length > 1) crumbs.push({ label: section.label, to: section.to })
    const atSection = section ? pathname === section.to : pathname === module.path
    if (!atSection) crumbs.push({ label: pageLabel ?? leafLabel(pathname) })
  }

  return (
    <nav aria-label="Ruta" className="min-w-0">
      <ol className="flex min-w-0 items-center gap-1 text-sm">
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1
          return (
            // Por debajo de 1024 px (tableta) no caben todas: solo la pantalla actual.
            <li key={`${crumb.label}-${index}`} className={cx('flex min-w-0 items-center gap-1', !last && 'max-lg:hidden')}>
              {index > 0 && <ChevronRight size={14} aria-hidden="true" className="shrink-0 text-faint max-lg:hidden" />}
              {last || !crumb.to ? (
                <span aria-current={last ? 'page' : undefined} className="truncate font-semibold text-text">
                  {crumb.label}
                </span>
              ) : (
                <Link to={crumb.to} className="truncate rounded text-secondary hover:text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent">
                  {crumb.label}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
