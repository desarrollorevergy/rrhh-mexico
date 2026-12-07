import type { ReactNode } from 'react'
import { CARD } from './classes.ts'
import { cx } from './cx.ts'

const PADDING = {
  none: '',
  sm: 'p-4',
  md: 'p-5',
  lg: 'p-6',
} as const

export function Card({
  as: Tag = 'div',
  padding = 'md',
  className,
  children,
}: {
  as?: 'div' | 'section' | 'header' | 'article' | 'aside'
  padding?: keyof typeof PADDING
  className?: string
  children: ReactNode
}) {
  return <Tag className={cx(CARD, PADDING[padding], className)}>{children}</Tag>
}

/** Encabezado de bloque dentro de una tarjeta o de una lista («Acciones», «Seguimiento», «Ya validadas»). */
export function CardTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h2 className={cx('text-overline text-secondary uppercase', className)}>{children}</h2>
}

/** Estado vacío de una lista: explica por qué no hay nada y, si se puede, qué hacer. */
export function EmptyState({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <Card padding="lg" className="flex flex-col items-center gap-3 text-center text-sm text-muted">
      <p>{children}</p>
      {action}
    </Card>
  )
}

/** Tarjeta lateral del detalle (acciones, seguimiento). */
export function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardTitle className="mb-3">{title}</CardTitle>
      {children}
    </Card>
  )
}
