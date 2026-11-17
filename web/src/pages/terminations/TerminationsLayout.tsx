import { ClipboardCheck, FileText, Laptop, Wallet } from 'lucide-react'
import { Navigate, NavLink, Outlet, useLocation } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'

// Solicitudes de Baja con su menú inferior. Cada rol ve solo sus pantallas (la API lo vuelve a
// comprobar). El colaborador sin otro rol no tiene acceso al módulo.
export default function TerminationsLayout() {
  const { roles } = useAuth()
  const { pathname } = useLocation()

  const items = [
    // Responsable (su equipo directo) y RRHH: crear y seguir las suyas.
    ...(hasRole(roles, 'supervisor', 'rrhh')
      ? [{ to: '/bajas/mias', label: 'Mis solicitudes', icon: FileText }]
      : []),
    // RRHH (todas) y Dirección (despidos).
    ...(hasRole(roles, 'rrhh', 'direccion') ? [{ to: '/bajas/revision', label: 'Revisión', icon: ClipboardCheck }] : []),
    ...(hasRole(roles, 'controlling', 'almacen') ? [{ to: '/bajas/adeudos', label: 'Adeudos', icon: Wallet }] : []),
    ...(hasRole(roles, 'it') ? [{ to: '/bajas/it', label: 'IT', icon: Laptop }] : []),
  ]

  if (items.length === 0) {
    return (
      <div className="px-4 py-10 text-text min-[700px]:px-10">
        <h1 className="text-2xl font-bold">Sin acceso</h1>
        <p className="mt-2 text-muted">Este módulo es para responsables, RRHH, Dirección, Controlling, Almacén e IT.</p>
      </div>
    )
  }

  // La entrada al módulo lleva a la primera pantalla de su rol.
  if (pathname === '/bajas' || pathname === '/bajas/') return <Navigate to={items[0]!.to} replace />

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto">
        <Outlet />
      </div>

      {items.length > 1 && (
        <nav aria-label="Solicitudes de baja" className="flex shrink-0 border-t border-border bg-surface">
          {items.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              className={({ isActive }) =>
                `flex flex-1 flex-col items-center gap-0.5 py-2 text-xs font-semibold focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
                  isActive ? 'text-accent' : 'text-muted hover:text-text'
                }`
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
