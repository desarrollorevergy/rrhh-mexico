import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cx } from './cx.ts'

export type AlertTone = 'danger' | 'warning' | 'success' | 'info' | 'neutral'

const STYLES: Record<AlertTone, string> = {
  danger: 'bg-danger-soft text-danger-ink',
  warning: 'bg-warning-soft text-warning-ink',
  success: 'bg-success-soft text-success-ink',
  info: 'bg-info-soft text-info-ink',
  neutral: 'bg-neutral-soft text-neutral-ink',
}

const ICONS: Record<AlertTone, LucideIcon> = {
  danger: CircleAlert,
  warning: TriangleAlert,
  success: CircleCheck,
  info: Info,
  neutral: Info,
}

/**
 * Aviso dentro de la página: errores de carga o de una acción, estados finales de una solicitud
 * (rechazada, cancelada, cubierta) o advertencias antes de actuar. El color nunca va solo: lleva icono.
 * Los errores se anuncian a los lectores de pantalla (role="alert"); el resto, como estado.
 */
export function Alert({
  tone = 'info',
  title,
  size = 'md',
  className,
  children,
}: {
  tone?: AlertTone
  title?: string
  /** sm: dentro de un formulario o tarjeta lateral · md: a lo ancho de la página. */
  size?: 'sm' | 'md'
  className?: string
  children: ReactNode
}) {
  const Icon = ICONS[tone]
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx(
        'flex items-start gap-2.5 font-medium',
        size === 'md' ? 'rounded-card px-4 py-3 text-sm' : 'rounded-control px-3 py-2 text-xs',
        STYLES[tone],
        className,
      )}
    >
      <Icon size={size === 'md' ? 18 : 14} aria-hidden="true" className="mt-px shrink-0" />
      <div className="min-w-0 break-words">
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  )
}
