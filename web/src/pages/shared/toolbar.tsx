import { Search } from 'lucide-react'
import type { ReactNode } from 'react'
import { INPUT } from '../admin/ui.ts'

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
        className={`${INPUT} pl-9`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

/** Desplegable de filtro con ancho fijo (INPUT trae `w-full`, por eso el ancho va en el contenedor). */
export function FilterSelect<T extends string>({
  value,
  onChange,
  options,
  label,
  width = 'sm:w-56',
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: string }[]
  label: string
  width?: string
}) {
  return (
    <div className={width}>
      <select aria-label={label} className={INPUT} value={value} onChange={(event) => onChange(event.target.value as T)}>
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
      className={`rounded-xl px-4 py-2 text-sm font-semibold ${
        count === 0 ? 'bg-accent-soft text-muted' : 'bg-amber-100 text-amber-800'
      }`}
    >
      {count === 0 ? empty : `${count} ${label}`}
    </div>
  )
}

export function ResultCount({ count, singular, plural }: { count: number; singular: string; plural: string }) {
  return <p className="-mb-2 text-xs text-muted">{count === 1 ? `1 ${singular}` : `${count} ${plural}`}</p>
}
