import type { ReactNode } from 'react'
import { CARD } from './classes.ts'
import { cx } from './cx.ts'
import { Page } from './Page.tsx'

/**
 * Esqueletos de carga: reservan el espacio de lo que va a aparecer para que la pantalla no salte y
 * se note que algo está llegando. Se usan cuando la espera es breve y la forma del contenido se conoce;
 * si la espera puede ser larga o la acción es del usuario (guardar), usa el `loading` del botón.
 * La animación se desactiva para quien pidió menos movimiento en su sistema.
 */
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx('block rounded-control bg-neutral-soft motion-safe:animate-pulse', className)} />
}

/** Anuncia la carga a los lectores de pantalla una sola vez, sin leer los bloques grises. */
function Loading({ label = 'Cargando…', className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  )
}

/** Lista de filas tipo tarjeta (bandejas de solicitudes, catálogos). */
export function ListSkeleton({ rows = 4, label }: { rows?: number; label?: string }) {
  return (
    <Loading label={label} className="flex flex-col gap-3">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className={cx(CARD, 'flex items-center gap-3 p-4')}>
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Skeleton className="h-4 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <Skeleton className="h-5 w-24 rounded-full" />
        </div>
      ))}
    </Loading>
  )
}

/** Filas de tabla mientras llegan los datos. */
export function TableSkeletonRows({ columns, rows = 8 }: { columns: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} className="border-b border-border last:border-0">
          {Array.from({ length: columns }, (_, column) => (
            <td key={column} className="px-3 py-3">
              <Skeleton className={cx('h-4', column === 0 ? 'w-40' : 'w-16')} />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

/** Detalle de un registro: cabecera con icono y nombre, ficha de datos y panel lateral. */
export function DetailSkeleton({ label }: { label?: string }) {
  return (
    <Loading label={label} className="flex flex-col gap-4">
      <div className={cx(CARD, 'flex items-center gap-4 p-5')}>
        <Skeleton className="size-14 shrink-0 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-5 w-56 max-w-full" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={cx(CARD, 'flex flex-col gap-3 p-6 min-[1000px]:col-span-2')}>
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-4 w-full" />
          ))}
        </div>
        <div className={cx(CARD, 'flex flex-col gap-3 p-5')}>
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    </Loading>
  )
}

/** Pantalla completa mientras se descarga el código de un módulo (fallback de <Suspense>). */
export function PageSkeleton() {
  return (
    <Page>
      <Loading className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-7 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-full" />
        <div className="flex flex-col gap-3">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-16 w-full rounded-card" />
          ))}
        </div>
      </Loading>
    </Page>
  )
}
