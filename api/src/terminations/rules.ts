import { isValidDate } from '../admin/validation.js'
import type { ApprovalStatus, ApprovalStep } from '../approvals/types.js'
import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Reglas de las solicitudes de baja (módulo 03). Funciones puras: sin base de datos ni Express.

export type DateKey = string

export const TERMINATION_TYPES = ['despido', 'renuncia', 'termino_contrato'] as const
export type TerminationType = (typeof TERMINATION_TYPES)[number]

export const DEBT_AREAS = ['controlling', 'almacen'] as const
export type DebtArea = (typeof DEBT_AREAS)[number]

/** Encuesta de salida: 5 criterios del 1 al 5, todos obligatorios. */
export const SURVEY_KEYS = ['quality', 'proactivity', 'attendance', 'teamwork', 'safety'] as const
export type Survey = Record<(typeof SURVEY_KEYS)[number], number>

/** Días laborables mínimos entre la solicitud y la fecha propuesta. */
export const MIN_NOTICE_WORKING_DAYS = 3
export const MAX_TEXT = 1000

export interface TerminationInput {
  employeeId: number
  type: TerminationType
  effectiveDate: DateKey
  reason: string
  survey: Survey
}

export class TerminationError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'TerminationError'
    this.status = status
  }
}

const objectOf = (body: unknown): Record<string, unknown> =>
  (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>

/** Texto obligatorio, recortado y con tope de longitud. */
export function requiredText(value: unknown, missing: string): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw new TerminationError(400, missing)
  if (text.length > MAX_TEXT) throw new TerminationError(400, 'El texto es demasiado largo')
  return text
}

export function parseTermination(body: unknown): TerminationInput {
  const data = objectOf(body)
  const employeeId = data.employeeId
  if (typeof employeeId !== 'number' || !Number.isInteger(employeeId) || employeeId <= 0) {
    throw new TerminationError(400, 'Elige al colaborador')
  }
  if (typeof data.type !== 'string' || !TERMINATION_TYPES.includes(data.type as TerminationType)) {
    throw new TerminationError(400, 'El tipo de baja no es válido')
  }
  if (typeof data.effectiveDate !== 'string' || !isValidDate(data.effectiveDate)) {
    throw new TerminationError(400, 'La fecha propuesta no es válida')
  }
  const surveyData = objectOf(data.survey)
  const survey = {} as Survey
  for (const key of SURVEY_KEYS) {
    const score = surveyData[key]
    if (typeof score !== 'number' || !Number.isInteger(score) || score < 1 || score > 5) {
      throw new TerminationError(400, 'Califica los 5 criterios de la encuesta, del 1 al 5')
    }
    survey[key] = score
  }
  return {
    employeeId,
    type: data.type as TerminationType,
    effectiveDate: data.effectiveDate,
    reason: requiredText(data.reason, 'El motivo es obligatorio'),
    survey,
  }
}

/** Validación de adeudos: sí / no; si hay adeudo, el detalle es obligatorio. */
export function parseDebtCheck(body: unknown): { hasDebt: boolean; detail: string | null } {
  const data = objectOf(body)
  if (typeof data.hasDebt !== 'boolean') throw new TerminationError(400, 'Indica si hay adeudos')
  if (!data.hasDebt) return { hasDebt: false, detail: null }
  return { hasDebt: true, detail: requiredText(data.detail, 'Describe el adeudo') }
}

function addDays(date: DateKey, days: number): DateKey {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

/** Lunes a viernes que no es festivo. */
export function isNoticeWorkingDay(date: DateKey, holidays: ReadonlySet<DateKey>): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay()
  return weekday !== 0 && weekday !== 6 && !holidays.has(date)
}

/**
 * Primera fecha propuesta admitida: la que deja al menos 3 días laborables (lunes a viernes, sin
 * festivos) después del día de la solicitud. Pedida un lunes, la primera es el jueves.
 */
export function minEffectiveDate(today: DateKey, holidays: ReadonlySet<DateKey>): DateKey {
  let date = today
  let counted = 0
  while (counted < MIN_NOTICE_WORKING_DAYS) {
    date = addDays(date, 1)
    if (isNoticeWorkingDay(date, holidays)) counted += 1
  }
  return date
}

/** En qué punto está una baja, para pantallas y permisos. */
export type TerminationStage =
  | 'pending_direction'
  | 'pending_debts'
  | 'pending_hr'
  | 'processed'
  | 'rejected'
  | 'cancelled'

export function stageOf(status: ApprovalStatus, steps: ApprovalStep[], currentStep: number): TerminationStage {
  if (status === 'approved') return 'processed'
  if (status === 'rejected' || status === 'cancelled') return status
  const approvers = steps[currentStep]?.approvers ?? []
  if (approvers.some((spec) => spec.kind === 'role' && spec.role === 'direccion')) return 'pending_direction'
  if (approvers.some((spec) => spec.kind === 'role' && spec.role === 'controlling')) return 'pending_debts'
  return 'pending_hr'
}

export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

/** Roles que entran al módulo. El colaborador sin otro rol no tiene acceso. */
export function canUseModule(roles: readonly Role[]): boolean {
  return (
    isHr(roles) ||
    (['supervisor', 'direccion', 'controlling', 'almacen', 'it'] as const).some((role) => roles.includes(role))
  )
}

/** Áreas de adeudos en las que puede validar (el administrador, en las dos). */
export function debtAreasOf(roles: readonly Role[]): DebtArea[] {
  if (isAdmin(roles)) return [...DEBT_AREAS]
  return DEBT_AREAS.filter((area) => roles.includes(area))
}

/** ¿Puede crear la baja de este empleado? RRHH, de cualquiera; el responsable, de su equipo directo. */
export function canCreateFor(
  roles: readonly Role[],
  actorId: number,
  employee: { id: number; supervisorId: number | null },
): boolean {
  if (employee.id === actorId) return false
  if (isHr(roles)) return true
  return roles.includes('supervisor') && employee.supervisorId === actorId
}
