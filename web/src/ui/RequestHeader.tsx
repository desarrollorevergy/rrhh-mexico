import type { ReactNode } from 'react'
import { Folio } from './Badge.tsx'
import { Card } from './Card.tsx'

/**
 * Cabecera del detalle de una solicitud: icono o avatar, folio, nombre, estado y una línea de contexto.
 * La usan Contratación y Bajas; cualquier detalle nuevo con seguimiento debe usarla.
 */
export function RequestHeader({
  leading,
  folio,
  title,
  badge,
  subtitle,
}: {
  leading: ReactNode
  folio?: string | null
  title: string
  badge?: ReactNode
  subtitle: string
}) {
  return (
    <Card as="header" className="flex flex-wrap items-center gap-4">
      {leading}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {folio && <Folio>{folio}</Folio>}
          <span className="text-xl font-bold">{title}</span>
          {badge}
        </div>
        <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
      </div>
    </Card>
  )
}
