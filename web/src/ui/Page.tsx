import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { cx } from './cx.ts'

const WIDTHS = {
  form: 'max-w-form',
  page: 'max-w-page',
  wide: 'max-w-wide',
  table: 'max-w-table',
} as const

/**
 * Contenedor de una pantalla. El ancho sale del tipo de contenido:
 *   wide (por defecto): listas, bandejas y detalles. Lista y detalle de un mismo módulo comparten
 *     ancho, así el contenido no salta de sitio al abrir un registro.
 *   page: formularios largos de página completa (expediente, perfil de puesto).
 *   form: formularios cortos y flujos de un paso.
 *   table: tablas de trabajo de RRHH (empleados, nómina, saldos), que aprovechan los monitores anchos.
 */
export function Page({
  width = 'wide',
  className,
  children,
}: {
  width?: keyof typeof WIDTHS
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cx('mx-auto flex w-full flex-col gap-4 px-4 py-6 text-text min-[700px]:px-8', WIDTHS[width], className)}>
      {children}
    </div>
  )
}

/**
 * Antetítulo: el nombre del módulo, en mayúsculas, sobre el título de la pantalla. Solo en móvil y
 * tableta estrecha (<768 px): desde ahí las migas de pan de la cabecera ya dicen dónde se está.
 * Lleva solo el nombre del módulo; el folio o el puesto van en el subtítulo, que siempre se ve.
 * `always`: páginas sin carcasa (sin migas), como el buzón anónimo.
 */
export function Eyebrow({ children, always = false }: { children: ReactNode; always?: boolean }) {
  return <p className={cx('text-overline text-accent uppercase', !always && 'md:hidden')}>{children}</p>
}

/**
 * Cabecera de pantalla: antetítulo con el módulo (solo móvil), título (h1), descripción opcional y
 * acciones a la derecha. Con `back`, flecha para volver a la lista de la que se vino.
 */
export function PageHeader({
  eyebrow,
  title,
  subtitle,
  back,
  actions,
}: {
  /** Nombre del módulo («CONTRATACIÓN»). Solo el módulo: el folio o el puesto van en `subtitle`. */
  eyebrow?: string
  title: ReactNode
  subtitle?: ReactNode
  /** Ruta a la que vuelve la flecha. */
  back?: string
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 items-center gap-3">
        {back && (
          <Link
            to={back}
            aria-label="Volver"
            title="Volver"
            className="-ml-2 shrink-0 self-start rounded-control p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
        )}
        <div className="min-w-0">
          {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
          <h1 className="text-page-title">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
