import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { controlClasses } from './classes.ts'
import { cx } from './cx.ts'

const INPUT = cx(controlClasses(), 'h-10')

// Barra de filtros común de las listas: búsqueda a la izquierda y filtros o acciones a la derecha.

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-2 sm:flex-row sm:items-center">{children}</div>
}

export function SearchBox({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  label: string
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        className={cx(INPUT, 'pl-9')}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

/**
 * Desplegable de filtro. En móvil ocupa todo el ancho; desde 640 px se ajusta a su opción más
 * larga (nunca corta el texto) con un mínimo para que la barra no baile al cambiar de filtro.
 */
export function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
  label: string
}) {
  return (
    <div className="sm:shrink-0">
      <select aria-label={label} className={cx(INPUT, 'sm:w-auto sm:min-w-48')} value={value} onChange={(event) => onChange(event.target.value as T)}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  )
}

/** Aviso de la cabecera con lo que le toca atender a quien consulta; ámbar si hay algo. */
export function PendingPill({ count, label, empty }: { count: number; label: string; empty: string }) {
  return (
    <div
      className={cx('rounded-card px-4 py-2 text-sm font-semibold', count === 0 ? 'bg-accent-soft text-muted' : 'bg-warning-soft text-warning-ink')}
    >
      {count === 0 ? empty : `${count} ${label}`}
    </div>
  )
}

export function ResultCount({ count, singular, plural }: { count: number; singular: string; plural: string }) {
  return <p className="-mb-2 text-xs text-muted">{count === 1 ? `1 ${singular}` : `${count} ${plural}`}</p>
}
