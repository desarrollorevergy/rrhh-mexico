import { Check, ChevronRight, Minus, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { formatMoment, STAGE_LABELS, STAGE_STYLES, type ProgressItem, type ProgressState, type TerminationStage } from './api.ts'

// Piezas comunes de Solicitudes de Baja. Patrón: lista compacta → página de detalle con toda la
// información y las acciones.

export const CARD = 'rounded-2xl border border-border bg-surface shadow-sm'
export const PAGE = 'mx-auto flex max-w-5xl flex-col gap-3 px-3 py-4 text-text min-[700px]:px-6'

export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[13px] font-bold text-accent">SOLICITUDES DE BAJA</p>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

export function StageBadge({ stage }: { stage: TerminationStage }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STAGE_STYLES[stage]}`}>
      {STAGE_LABELS[stage]}
    </span>
  )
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
            {step.byName && (
              <p className="text-xs text-muted">
                {step.byName}
                {step.at && `, ${formatMoment(step.at)}`}
              </p>
            )}
            {step.note && <p className="mt-1 text-xs break-words">{step.note}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
}

/** Fila de una lista: lo esencial y un enlace al detalle. */
export function ListRow({ id, title, subtitle, right, children }: { id: number; title: string; subtitle: string; right: ReactNode; children?: ReactNode }) {
  const { pathname } = useLocation()
  return (
    <Link
      to={`/bajas/${id}`}
      state={{ from: pathname }}
      className={`${CARD} flex items-center gap-3 p-3 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent`}
    >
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
