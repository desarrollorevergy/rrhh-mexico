import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { CARD } from './classes.ts'
import { cx } from './cx.ts'

// Patrón del sistema para solicitudes y registros: lista compacta (ListRow) → página de detalle con
// toda la información, el seguimiento y las acciones. Para tablas de trabajo con muchas columnas: DataTable.

/** Fila de una lista: lo esencial y un enlace al detalle. Recuerda de qué lista se vino. */
export function ListRow({
  to,
  title,
  subtitle,
  right,
  leading,
  children,
}: {
  to: string
  title: string
  subtitle: string
  /** Estado u otra etiqueta; se omite cuando la lista ya está agrupada por estado. */
  right?: ReactNode
  /** Lo que va a la izquierda, p. ej. las iniciales de la persona. */
  leading?: ReactNode
  children?: ReactNode
}) {
  const { pathname } = useLocation()
  return (
    <Link
      to={to}
      state={{ from: pathname }}
      className={cx(CARD, 'flex items-center gap-3 p-4 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent')}
    >
      {leading}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <strong className="truncate text-sm">{title}</strong>
          {right}
        </div>
        <p className="mt-0.5 truncate text-xs text-muted">{subtitle}</p>
        {children && <div className="mt-2">{children}</div>}
      </div>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
    </Link>
  )
}
