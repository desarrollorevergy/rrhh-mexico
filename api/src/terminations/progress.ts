import type { ApprovalStatus } from '../approvals/types.js'
import type { DebtArea, TerminationType } from './rules.js'

// Seguimiento de una baja paso a paso: quién tiene que actuar, quién actuó y cuándo.
// Función pura: recibe lo guardado por el motor de aprobaciones y por el módulo.

export type ProgressKey = 'created' | 'direction' | 'controlling' | 'almacen' | 'rrhh' | 'it'
/** done: hecho · current: le toca ahora · pending: aún no le toca · rejected: rechazó · skipped: ya no hará falta. */
export type ProgressState = 'done' | 'current' | 'pending' | 'rejected' | 'skipped'

export interface ProgressItem {
  key: ProgressKey
  label: string
  state: ProgressState
  byName: string | null
  at: Date | null
  /** Detalle del paso: adeudo, motivo del rechazo, resolución de RRHH. */
  note: string | null
}

export interface ActionEntry {
  action: string
  step: number | null
  slot: number | null
  actorName: string
  reason: string | null
  at: Date
}

export interface ProgressInput {
  type: TerminationType
  status: ApprovalStatus
  currentStep: number
  createdAt: Date
  requestedByName: string
  actions: ActionEntry[]
  debts: { area: DebtArea; hasDebt: boolean; detail: string | null; checkedByName: string; checkedAt: Date }[]
  debtResolution: string | null
  processedAt: Date | null
  processedByName: string | null
  itDoneAt: Date | null
  itDoneByName: string | null
}

const LABELS: Record<ProgressKey, string> = {
  created: 'Solicitud',
  direction: 'Dirección',
  controlling: 'Controlling',
  almacen: 'Almacén',
  rrhh: 'RRHH',
  it: 'IT',
}

const item = (key: ProgressKey, state: ProgressState, extra: Partial<ProgressItem> = {}): ProgressItem => ({
  key,
  label: LABELS[key],
  state,
  byName: null,
  at: null,
  note: null,
  ...extra,
})

export function buildProgress(input: ProgressInput): ProgressItem[] {
  const dismissal = input.type === 'despido'
  // Posición de cada paso en la cadena del motor.
  const directionStep = dismissal ? 0 : -1
  const debtsStep = dismissal ? 1 : 0
  const hrStep = dismissal ? 2 : 1
  const open = input.status === 'pending'
  const finished = input.status === 'approved'

  const decision = (step: number, slot: number) =>
    input.actions.find((entry) => entry.step === step && entry.slot === slot && (entry.action === 'approved' || entry.action === 'rejected'))
  // Rechazo de RRHH fuera de turno: lo guarda el motor sin aprobador (slot vacío).
  const override = input.actions.find((entry) => entry.action === 'rejected' && entry.slot === null)

  /** Estado de un paso sin decisión registrada. */
  const waiting = (step: number): ProgressState => {
    if (finished) return 'done'
    if (!open) return 'skipped'
    return step === input.currentStep ? 'current' : step > input.currentStep ? 'pending' : 'done'
  }

  const items: ProgressItem[] = [item('created', 'done', { byName: input.requestedByName, at: input.createdAt })]

  if (dismissal) {
    const entry = decision(directionStep, 0)
    items.push(
      entry
        ? item('direction', entry.action === 'rejected' ? 'rejected' : 'done', {
            byName: entry.actorName,
            at: entry.at,
            note: entry.action === 'rejected' ? entry.reason : null,
          })
        : item('direction', waiting(directionStep)),
    )
  }

  for (const area of ['controlling', 'almacen'] as const) {
    const check = input.debts.find((debt) => debt.area === area)
    items.push(
      check
        ? item(area, 'done', {
            byName: check.checkedByName,
            at: check.checkedAt,
            note: check.hasDebt ? `Con adeudo: ${check.detail ?? ''}` : 'Sin adeudo',
          })
        : item(area, waiting(debtsStep)),
    )
  }

  if (input.processedAt) {
    items.push(item('rrhh', 'done', { byName: input.processedByName, at: input.processedAt, note: input.debtResolution }))
  } else if (override) {
    items.push(item('rrhh', 'rejected', { byName: override.actorName, at: override.at, note: override.reason }))
  } else {
    items.push(item('rrhh', waiting(hrStep)))
  }

  if (input.itDoneAt) items.push(item('it', 'done', { byName: input.itDoneByName, at: input.itDoneAt }))
  else items.push(item('it', finished ? 'current' : open ? 'pending' : 'skipped'))

  return items
}
