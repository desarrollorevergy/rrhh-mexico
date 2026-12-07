import { ExternalLink, House } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/authContext.ts'
import {
  entryPath,
  isModuleAvailable,
  isModuleVisible,
  MODULE_GROUPS,
  MODULES,
  moduleOfPath,
  visibleSections,
  type AppModule,
} from '../navigation/modules.ts'
import { cx } from '../ui/index.ts'

// En escritorio, 32 px por módulo y 28 px por pantalla del módulo: con todos los módulos, la
// configuración y un módulo desplegado, la barra cabe en un portátil (≈620 px útiles) sin desplazarse.
// En el menú deslizante del móvil, más alto (40 / 36 px) para el dedo.
const ITEM =
  'flex min-h-10 lg:min-h-8 w-full items-center gap-3 rounded-control px-3 text-sm font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'
const IDLE = 'text-secondary hover:bg-accent-soft hover:text-text'
const ACTIVE = 'bg-accent-soft-strong font-semibold text-accent'

/**
 * Árbol de navegación de la plataforma: Inicio y los módulos que ve el rol, por grupos (modules.ts,
 * MODULE_GROUPS). El módulo activo despliega sus pantallas. Lo usan la barra lateral (escritorio) y el menú deslizante (móvil).
 * `collapsed`: solo iconos, con el nombre como etiqueta accesible y como tooltip.
 */
export function NavTree({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const user = useAuth()
  const { pathname } = useLocation()
  const current = moduleOfPath(pathname)
  const groups = MODULE_GROUPS.map((group) => ({
    ...group,
    modules: MODULES.filter((module) => module.group === group.id && isModuleVisible(module, user)),
  })).filter((group) => group.modules.length > 0)

  return (
    <nav aria-label="Navegación principal" className="flex flex-col gap-0.5 p-2">
      <NavLink
        to="/"
        end
        onClick={onNavigate}
        title={collapsed ? 'Inicio' : undefined}
        aria-label={collapsed ? 'Inicio' : undefined}
        className={({ isActive }) => cx(ITEM, isActive ? ACTIVE : IDLE, collapsed && 'justify-center px-0')}
      >
        <House size={18} aria-hidden="true" className="shrink-0" />
        {!collapsed && 'Inicio'}
      </NavLink>

      {groups.map((group) => (
        <div key={group.id} role="group" aria-labelledby={collapsed ? undefined : `nav-${group.id}`} aria-label={collapsed ? group.label : undefined}>
          {collapsed ? (
            <hr className="my-1.5 border-border" />
          ) : (
            <p id={`nav-${group.id}`} className="mt-2 mb-0.5 px-3 text-overline text-muted uppercase lg:mt-1.5">
              {group.label}
            </p>
          )}
          <ul className="flex flex-col gap-0.5">
            {group.modules.map((module) => (
              <li key={module.num}>
                <ModuleItem
                  module={module}
                  available={isModuleAvailable(module, user)}
                  active={current?.num === module.num}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )
}

function ModuleItem({
  module,
  available,
  active,
  collapsed,
  onNavigate,
}: {
  module: AppModule
  available: boolean
  active: boolean
  collapsed: boolean
  onNavigate?: () => void
}) {
  const user = useAuth()
  const Icon = module.icon
  const label = collapsed ? module.title : undefined

  if (!available) {
    return (
      <span aria-disabled="true" title={`${module.title}: próximamente`} className={cx(ITEM, 'cursor-default text-faint', collapsed && 'justify-center px-0')}>
        <Icon size={18} aria-hidden="true" className="shrink-0" />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate">{module.title}</span>
            <span className="text-xs font-normal">Pronto</span>
          </>
        )}
        {collapsed && <span className="sr-only">{module.title}: próximamente</span>}
      </span>
    )
  }

  if (module.external) {
    return (
      <a href={module.path} title={label ?? `Abrir ${module.title} (aplicación externa)`} aria-label={label} className={cx(ITEM, IDLE, collapsed && 'justify-center px-0')}>
        <Icon size={18} aria-hidden="true" className="shrink-0" />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate">{module.title}</span>
            <ExternalLink size={14} aria-hidden="true" className="shrink-0 text-muted" />
          </>
        )}
      </a>
    )
  }

  const sections = visibleSections(module, user)
  const first = entryPath(module, user)

  return (
    <>
      <Link
        to={first}
        onClick={onNavigate}
        title={label}
        aria-label={label}
        // «true» y no «page»: marca el módulo en el que se está, no necesariamente su pantalla de entrada.
        aria-current={active ? 'true' : undefined}
        className={cx(ITEM, active ? ACTIVE : IDLE, collapsed && 'justify-center px-0')}
      >
        <Icon size={18} aria-hidden="true" className="shrink-0" />
        {!collapsed && <span className="min-w-0 flex-1 truncate">{module.title}</span>}
      </Link>

      {active && !collapsed && sections.length > 1 && (
        <ul className="my-0.5 ml-[1.375rem] flex flex-col gap-0.5 border-l border-border pl-2">
          {sections.map((section) => (
            <li key={section.to}>
              <NavLink
                to={section.to}
                end={section.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cx(
                    'flex min-h-9 items-center rounded-control lg:min-h-7 px-3 text-sm focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent',
                    isActive ? 'font-semibold text-accent' : 'text-secondary hover:bg-accent-soft hover:text-text',
                  )
                }
              >
                {section.label}
              </NavLink>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
