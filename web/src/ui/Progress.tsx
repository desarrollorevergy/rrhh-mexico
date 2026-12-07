import { Check, Minus, X } from 'lucide-react'
import { cx } from './cx.ts'
import { formatMoment } from './format.ts'

/*
 * Seguimiento de una solicitud por pasos (Bajas, Contratación…): ProgressSteps en la fila de la
 * lista y ProgressTimeline en el detalle. El estado de cada paso lo calcula la API.
 */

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
  done: 'bg-success text-white',
  current: 'bg-warning text-white ring-4 ring-warning-soft',
  pending: 'bg-surface text-faint border border-border',
  rejected: 'bg-danger text-white',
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
            {index > 0 && <span aria-hidden="true" className={cx('h-0.5 w-3', step.state === 'done' ? 'bg-success' : 'bg-border')} />}
            <span className={cx('flex size-4 items-center justify-center rounded-full', DOT[step.state])}>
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
            <span aria-hidden="true" className={cx('absolute top-6 left-3 h-full w-0.5 -translate-x-1/2', step.state === 'done' ? 'bg-success' : 'bg-border')} />
          )}
          <span className={cx('relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full', DOT[step.state])}>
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
