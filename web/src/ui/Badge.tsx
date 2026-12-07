import type { ReactNode } from 'react'
import { cx } from './cx.ts'

/**
 * Tono semántico de un estado. Cada módulo traduce sus estados a un tono (p. ej. STAGE_TONES en api.ts)
 * y la insignia pone el color; así «pendiente» se ve igual en Bajas, Contratación o Vacaciones.
 *   warning: le toca actuar a alguien · success: aprobado, activo, hecho · danger: rechazado, error
 *   info: en curso, cerrado con éxito · special: categoría aparte (denuncia de ética, seleccionado)
 *   neutral: cancelado, archivado, inactivo · accent: marca informativa (festivo, actual)
 */
export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'special' | 'neutral' | 'accent'

const TONES: Record<Tone, string> = {
  success: 'bg-success-soft text-success-ink',
  warning: 'bg-warning-soft text-warning-ink',
  danger: 'bg-danger-soft text-danger-ink',
  info: 'bg-info-soft text-info-ink',
  special: 'bg-special-soft text-special-ink',
  neutral: 'bg-neutral-soft text-neutral-ink',
  accent: 'bg-accent-soft-strong text-accent',
}

const DOTS: Record<Tone, string> = {
  success: 'bg-success',
  warning: 'bg-warning',
  danger: 'bg-danger',
  info: 'bg-info',
  special: 'bg-special',
  neutral: 'bg-neutral',
  accent: 'bg-accent',
}

export function Badge({
  tone = 'neutral',
  dot = false,
  title,
  className,
  children,
}: {
  tone?: Tone
  /** Punto de color delante del texto: para estados que se leen en columnas (activo / baja). */
  dot?: boolean
  /** Texto de ayuda al pasar el ratón; si el significado es importante, ponlo también en el texto visible. */
  title?: string
  className?: string
  children: ReactNode
}) {
  return (
    <span
      title={title}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {dot && <span aria-hidden="true" className={cx('size-1.5 rounded-full', DOTS[tone])} />}
      {children}
    </span>
  )
}

/** Folio o número de registro (SC-0277, PRUEBA-009): monoespaciado y con borde, para leerlo y dictarlo. */
export function Folio({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex shrink-0 rounded-tag border border-border px-2 py-0.5 font-mono text-xs font-semibold', className)}>
      {children}
    </span>
  )
}
