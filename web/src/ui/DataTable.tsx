import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { Button } from './Button.tsx'
import { controlClasses } from './classes.ts'
import { cx } from './cx.ts'
import { TableSkeletonRows } from './Skeleton.tsx'

/**
 * Tabla de datos del sistema. Para listas que se comparan por columnas (empleados, saldos,
 * consolidados); para bandejas de solicitudes con seguimiento usa ListRow (ListRow.tsx).
 *
 * - Ordenación: cada columna con `sortValue` se ordena al pulsar la cabecera (asc → desc).
 * - Cabecera fija y una sola barra de desplazamiento: la cabecera se queda arriba mientras se desplaza
 *   la página. Solo con `minWidth` (columnas que pueden no caber) la tabla desplaza dentro de su caja,
 *   en horizontal y en vertical, y la primera columna queda fija al desplazar en horizontal.
 * - Filas compactas de un renglón por dato: en las celdas, los textos largos se cortan con «…» (usa
 *   `truncate` con un ancho máximo y `title` con el texto completo).
 * - Paginación con tamaño de página elegible; vuelve a la primera página al cambiar los datos (filtros).
 * - Móvil: con `mobileCard`, lista de tarjetas por debajo de 768 px; sin ella, desplazamiento horizontal.
 * - `rows = null` muestra el esqueleto de carga.
 */

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  /** Valor por el que se ordena. Sin él, la columna no es ordenable. */
  sortValue?: (row: T) => string | number | null | undefined
  /** Cifras a la derecha (y con tabular-nums), estados al centro. */
  align?: 'left' | 'right' | 'center'
  /** Oculta la columna en pantallas más estrechas que este punto. */
  hideBelow?: 'lg' | 'xl'
  /** Clases extra de la celda y la cabecera (anchos). */
  className?: string
  /** Cabecera solo para lectores de pantalla (columna de acciones). */
  headerHidden?: boolean
}

export type SortDirection = 'asc' | 'desc'

const ALIGN = { left: 'text-left', right: 'text-right tabular-nums', center: 'text-center' } as const
const HIDE = { lg: 'max-lg:hidden', xl: 'max-xl:hidden' } as const
const PAGE_SIZES = [25, 50, 100]

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' })

function compare(a: string | number | null | undefined, b: string | number | null | undefined): number {
  // Los vacíos, siempre al final.
  const emptyA = a === null || a === undefined || a === ''
  const emptyB = b === null || b === undefined || b === ''
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator.compare(String(a), String(b))
}

export function DataTable<T>({
  caption,
  rows,
  columns,
  rowKey,
  initialSort,
  pageSize: initialPageSize = 25,
  onRowClick,
  mobileCard,
  empty = 'No hay resultados.',
  minWidth,
  countLabel,
}: {
  /** Qué contiene la tabla. Lo leen los lectores de pantalla. */
  caption: string
  rows: T[] | null
  columns: Column<T>[]
  rowKey: (row: T) => string | number
  initialSort?: { key: string; direction: SortDirection }
  /** Filas por página; 0 = sin paginar. */
  pageSize?: number
  /** Fila entera clicable. La primera celda debe llevar además un enlace o botón para el teclado. */
  onRowClick?: (row: T) => void
  mobileCard?: (row: T) => ReactNode
  empty?: ReactNode
  /** Ancho mínimo de la tabla (p. ej. 'min-w-[860px]'): por debajo, desplazamiento horizontal. */
  minWidth?: string
  /** Nombre de lo que se cuenta en el pie: ['empleado', 'empleados']. */
  countLabel?: [singular: string, plural: string]
}) {
  const [sort, setSort] = useState(initialSort ?? null)
  const [pageSize, setPageSize] = useState(initialPageSize)
  // La página va ligada a las filas que se recibieron: si cambian (búsqueda, filtro), vuelve a la primera.
  const [pager, setPager] = useState<{ page: number; rows: T[] | null }>({ page: 0, rows })

  const sorted = useMemo(() => {
    if (!rows) return null
    if (!sort) return rows
    const column = columns.find((item) => item.key === sort.key)
    if (!column?.sortValue) return rows
    const value = column.sortValue
    const factor = sort.direction === 'asc' ? 1 : -1
    return [...rows].sort((a, b) => factor * compare(value(a), value(b)))
  }, [rows, columns, sort])

  const total = sorted?.length ?? 0
  const paged = pageSize > 0
  const pageCount = paged ? Math.max(1, Math.ceil(total / pageSize)) : 1
  const page = pager.rows === rows ? Math.min(pager.page, pageCount - 1) : 0
  const visible = sorted && paged ? sorted.slice(page * pageSize, (page + 1) * pageSize) : sorted
  const goTo = (next: number) => setPager({ page: next, rows })

  const toggleSort = (key: string) => {
    setSort((current) => (current?.key === key ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' }))
    goTo(0)
  }

  const clickRow = (event: MouseEvent, row: T) => {
    // Los controles de la fila (enlaces, botones) hacen lo suyo; el resto de la fila abre el detalle.
    if ((event.target as HTMLElement).closest('a, button, input, select, textarea, label')) return
    onRowClick?.(row)
  }

  const isEmpty = sorted !== null && total === 0
  const [singular, plural] = countLabel ?? ['resultado', 'resultados']

  return (
    <div className="flex flex-col gap-2">
      {/* Móvil: tarjetas. */}
      {mobileCard && (
        <ul aria-label={caption} className="divide-y divide-border overflow-hidden rounded-card border border-border bg-surface shadow-card md:hidden">
          {visible === null &&
            Array.from({ length: 4 }, (_, index) => (
              <li key={index} className="h-16 px-4 py-3">
                <span className="block h-full rounded-control bg-neutral-soft motion-safe:animate-pulse" />
              </li>
            ))}
          {visible?.map((row) => <li key={rowKey(row)}>{mobileCard(row)}</li>)}
          {isEmpty && <li className="px-4 py-8 text-center text-sm text-muted">{empty}</li>}
        </ul>
      )}

      <div
        className={cx(
          'rounded-card border border-border bg-surface shadow-card',
          // overflow-clip recorta las esquinas sin crear una caja con desplazamiento propio: así la
          // cabecera fija se pega a la página. Con minWidth hace falta desplazar dentro de la caja.
          minWidth ? 'max-h-[min(75dvh,56rem)] overflow-auto' : 'overflow-clip',
          mobileCard && 'max-md:hidden',
        )}
      >
        <table className={cx('w-full border-separate border-spacing-0 text-left text-sm', minWidth)}>
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((column, index) => {
                const active = sort?.key === column.key
                const SortIcon = !active ? ArrowUpDown : sort.direction === 'asc' ? ArrowUp : ArrowDown
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={active ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cx(
                      'sticky top-0 z-10 border-b border-border bg-surface px-3 py-2 text-xs font-semibold text-muted',
                      index === 0 && 'left-0 z-20',
                      ALIGN[column.align ?? 'left'],
                      column.hideBelow && HIDE[column.hideBelow],
                      column.className,
                    )}
                  >
                    {column.headerHidden ? (
                      <span className="sr-only">{column.header}</span>
                    ) : column.sortValue ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(column.key)}
                        className={cx(
                          'inline-flex cursor-pointer items-center gap-1 rounded uppercase tracking-wide hover:text-text focus-visible:outline-2 focus-visible:outline-accent',
                          column.align === 'right' && 'flex-row-reverse',
                          active && 'text-text',
                        )}
                      >
                        {column.header}
                        <SortIcon size={12} aria-hidden="true" className={active ? '' : 'opacity-50'} />
                      </button>
                    ) : (
                      <span className="tracking-wide uppercase">{column.header}</span>
                    )}
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {visible === null && <TableSkeletonRows columns={columns.length} />}
            {visible?.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? (event) => clickRow(event, row) : undefined}
                className={cx('group', onRowClick && 'cursor-pointer')}
              >
                {columns.map((column, index) => (
                  <td
                    key={column.key}
                    className={cx(
                      'border-b border-border px-3 py-2 align-middle group-last:border-b-0',
                      onRowClick && index !== 0 && 'group-hover:bg-accent-soft',
                      // La primera columna se queda fija al desplazar en horizontal; lleva fondo propio.
                      index === 0 && 'sticky left-0 z-[1] bg-surface',
                      // Con desplazamiento horizontal, la columna fija no se estrecha hasta partir cada palabra.
                      index === 0 && minWidth && 'min-w-44',
                      index === 0 && onRowClick && 'group-hover:bg-[image:linear-gradient(var(--accent-soft),var(--accent-soft))]',
                      ALIGN[column.align ?? 'left'],
                      column.hideBelow && HIDE[column.hideBelow],
                      column.className,
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
            {isEmpty && (
              <tr>
                <td colSpan={columns.length} className="px-3 py-10 text-center text-sm text-muted">
                  {empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {sorted !== null && total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <p aria-live="polite">
            {paged && total > pageSize
              ? `${page * pageSize + 1}–${Math.min(total, (page + 1) * pageSize)} de ${total} ${plural}`
              : `${total} ${total === 1 ? singular : plural}`}
          </p>
          {paged && total > PAGE_SIZES[0]! && (
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2">
                Filas por página
                <select
                  value={pageSize}
                  onChange={(event) => {
                    setPageSize(Number(event.target.value))
                    goTo(0)
                  }}
                  className={cx(controlClasses(), 'h-8 w-auto cursor-pointer px-2 text-xs')}
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <span className="tabular-nums">
                Página {page + 1} de {pageCount}
              </span>
              <Button variant="ghost" size="sm" square aria-label="Página anterior" disabled={page === 0} onClick={() => goTo(page - 1)}>
                <ChevronLeft size={16} aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="sm" square aria-label="Página siguiente" disabled={page >= pageCount - 1} onClick={() => goTo(page + 1)}>
                <ChevronRight size={16} aria-hidden="true" />
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
