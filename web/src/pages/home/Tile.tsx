import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CARD, cx } from '../../ui/index.ts'

/** Icono de identidad (módulo, sede) con el degradado de marca; apagado si aún no está disponible. */
export function BrandIcon({ icon: Icon, muted = false, size = 'md' }: { icon: LucideIcon; muted?: boolean; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex shrink-0 items-center justify-center rounded-control',
        size === 'sm' ? 'size-8' : 'size-11',
        muted ? 'bg-neutral-soft text-muted' : 'bg-brand-gradient text-white',
      )}
    >
      <Icon size={size === 'sm' ? 17 : 22} strokeWidth={1.75} />
    </span>
  )
}

const BASE = cx(CARD, 'flex h-full w-full items-start gap-3 p-4 text-left')
const INTERACTIVE = 'cursor-pointer hover:border-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent'

/**
 * Tarjeta de acceso del inicio y de la selección de sede: icono de marca, nombre y una línea de
 * descripción. Es un enlace interno (`to`), externo (`href`), un botón (`onClick`) o, sin ninguno, una
 * tarjeta inactiva (módulo aún no disponible).
 */
export function Tile({
  icon,
  title,
  description,
  badge,
  to,
  href,
  onClick,
}: {
  icon: LucideIcon
  title: string
  description: string
  /** Junto al nombre: «Pronto», icono de enlace externo… */
  badge?: ReactNode
  to?: string
  href?: string
  onClick?: () => void
}) {
  const inactive = !to && !href && !onClick
  const content = (
    <>
      <BrandIcon icon={icon} muted={inactive} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className={cx('truncate text-sm font-semibold', inactive ? 'text-muted' : 'text-text')}>{title}</span>
          {badge}
        </span>
        <span className="mt-0.5 line-clamp-2 text-meta text-muted">{description}</span>
      </span>
    </>
  )

  if (to) {
    return (
      <Link to={to} className={cx(BASE, INTERACTIVE)}>
        {content}
      </Link>
    )
  }
  if (href) {
    return (
      <a href={href} className={cx(BASE, INTERACTIVE)}>
        {content}
      </a>
    )
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cx(BASE, INTERACTIVE)}>
        {content}
      </button>
    )
  }
  return (
    <div aria-disabled="true" className={cx(BASE, 'shadow-none')}>
      {content}
    </div>
  )
}
