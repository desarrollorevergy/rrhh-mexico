import { Check, ChevronRight, Minus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { formatMoment } from './format.ts'

// Piezas comunes de las solicitudes (Bajas, Contratación…). Patrón del sistema: lista compacta →
// página de detalle con toda la información, el seguimiento y las acciones.

export const CARD = 'rounded-2xl border border-border bg-surface shadow-sm'

/** done: hecho · current: le toca ahora · pending: aún no le toca · rejected: rechazó · skipped: ya no hará falta. */
export type ProgressState = 'done' | 'current' | 'pending' | 'rejected' | 'skipped'

export interface ProgressItem {
  key: string
  label: string
  state: ProgressState
  byName: string | null
  at: string | null
  note: string | null
}

const DOT: Record<ProgressState, string> = {
  done: 'bg-green-600 text-white',
  current: 'bg-amber-500 text-white ring-4 ring-amber-100',
  pending: 'bg-surface text-faint border border-border',
  rejected: 'bg-red-600 text-white',
  skipped: 'bg-surface text-faint border border-dashed border-border',
}

const STATE_TEXT: Record<ProgressState, string> = {
  done: 'Hecho',
  current: 'Le toca ahora',
  pending: 'Pendiente',
  rejected: 'Rechazó',
  skipped: 'No hizo falta',
}

function StepIcon({ state, size }: { state: ProgressState; size: number }) {
  if (state === 'done') return <Check size={size} aria-hidden="true" />
  if (state === 'rejected') return <X size={size} aria-hidden="true" />
  if (state === 'skipped') return <Minus size={size} aria-hidden="true" />
  return null
}

/** Seguimiento compacto para las filas de una lista: un punto por paso. */
export function ProgressSteps({ progress }: { progress: ProgressItem[] }) {
  const current = progress.find((step) => step.state === 'current' || step.state === 'rejected')
  return (
    <div className="flex items-center gap-2">
      <ol className="flex items-center" aria-label="Seguimiento">
        {progress.map((step, index) => (
          <li key={step.key} className="flex items-center" title={`${step.label}: ${STATE_TEXT[step.state]}`}>
            {index > 0 && <span aria-hidden="true" className={`h-0.5 w-3 ${step.state === 'done' ? 'bg-green-600' : 'bg-border'}`} />}
            <span className={`flex size-4 items-center justify-center rounded-full ${DOT[step.state]}`}>
              <StepIcon state={step.state} size={10} />
              <span className="sr-only">{`${step.label}: ${STATE_TEXT[step.state]}`}</span>
            </span>
          </li>
        ))}
      </ol>
      {current && (
        <span className="hidden text-xs text-muted min-[500px]:inline">
          {current.state === 'rejected' ? `Rechazada por ${current.label}` : `Le toca a ${current.label}`}
        </span>
      )}
    </div>
  )
}

/** Seguimiento completo para el detalle: quién, cuándo y qué dijo en cada paso. */
export function ProgressTimeline({ progress }: { progress: ProgressItem[] }) {
  return (
    <ol className="relative">
      {progress.map((step, index) => (
        <li key={step.key} className="relative flex gap-3 pb-5 last:pb-0">
          {index < progress.length - 1 && (
            <span aria-hidden="true" className={`absolute top-6 left-3 h-full w-0.5 -translate-x-1/2 ${step.state === 'done' ? 'bg-green-600' : 'bg-border'}`} />
          )}
          <span className={`relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full ${DOT[step.state]}`}>
            <StepIcon state={step.state} size={14} />
          </span>
          <div className="min-w-0 pt-0.5">
            <p className="text-sm font-semibold">
              {step.label} <span className="font-normal text-muted">· {STATE_TEXT[step.state]}</span>
            </p>
            {(step.byName || step.at) && (
              <p className="text-xs text-muted">{[step.byName, step.at && formatMoment(step.at)].filter(Boolean).join(', ')}</p>
            )}
            {step.note && <p className="mt-1 text-xs break-words">{step.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Fila de una lista: lo esencial y un enlace al detalle. Recuerda de qué lista se vino. */
export function ListRow({
  to,
  title,
  subtitle,
  right,
  leading,
  children,
}: {
  to: string
  title: string
  subtitle: string
  right: ReactNode
  /** Lo que va a la izquierda, p. ej. las iniciales de la persona. */
  leading?: ReactNode
  children?: ReactNode
}) {
  const { pathname } = useLocation()
  return (
    <Link
      to={to}
      state={{ from: pathname }}
      className={`${CARD} flex items-center gap-3 p-4 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent`}
    >
      {leading}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <strong className="truncate text-sm">{title}</strong>
          {right}
        </div>
        <p className="mt-0.5 truncate text-xs text-muted">{subtitle}</p>
        {children && <div className="mt-2">{children}</div>}
      </div>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
    </Link>
  )
}

/** Sección etiqueta–valor del detalle, como en el expediente del empleado. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="border-b border-border pb-2 text-xs font-bold tracking-wider text-secondary uppercase">{title}</h2>
      <dl>{children}</dl>
    </section>
  )
}

export function Row({ label, value }: { label: string; value: ReactNode }) {
  const empty = value === null || value === undefined || value === ''
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-0">
      <dt className="shrink-0 text-sm text-muted">{label}</dt>
      <dd className={`min-w-0 text-right text-sm font-medium break-words ${empty ? 'text-faint' : ''}`}>{empty ? '—' : value}</dd>
    </div>
  )
}

/** Tarjeta lateral del detalle (acciones, seguimiento). */
export function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={`${CARD} p-5`}>
      <h2 className="mb-3 text-xs font-bold tracking-wider text-secondary uppercase">{title}</h2>
      {children}
    </div>
  )
}

/** Bloque de texto largo del detalle (motivo, requisitos). */
export function TextSection({ title, text }: { title: string; text: string }) {
  return (
    <section>
      <h2 className="border-b border-border pb-2 text-xs font-bold tracking-wider text-secondary uppercase">{title}</h2>
      <p className="mt-3 text-sm whitespace-pre-wrap">{text}</p>
    </section>
  )
}
