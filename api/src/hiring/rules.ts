import type { ApprovalStatus } from '../approvals/types.js'
import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Reglas de las solicitudes de contratación (módulo 02). Funciones puras: sin base de datos ni Express.

export type DateKey = string

export const HIRING_REASONS = ['nuevo', 'sustitucion', 'incremento_actividad', 'cobertura_vacaciones'] as const
export type HiringReason = (typeof HIRING_REASONS)[number]

export const CONTRACT_TYPES = ['indefinido', 'proyecto'] as const
export type ContractType = (typeof CONTRACT_TYPES)[number]

/** Días naturales mínimos entre la solicitud y la fecha de ingreso. */
export const MIN_NOTICE_DAYS = 14
export const MAX_POSITIONS = 50

export interface HiringInput {
  jobTitle: string
  departmentId: number
  projectId: number
  positions: number
  reason: HiringReason
  contractType: ContractType
  startDate: DateKey
  education: string
  experience: string
  technicalKnowledge: string
}

export class HiringError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'HiringError'
    this.status = status
  }
}

const objectOf = (body: unknown): Record<string, unknown> =>
  (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>

/** Texto obligatorio, recortado y con tope de longitud. */
export function requiredText(value: unknown, missing: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw new HiringError(400, missing)
  if (text.length > max) throw new HiringError(400, 'El texto es demasiado largo')
  return text
}

/** Texto opcional: vacío → null. */
export function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new HiringError(400, 'El texto no es válido')
  const text = value.trim()
  if (text.length > max) throw new HiringError(400, 'El texto es demasiado largo')
  return text || null
}

function isValidDate(value: unknown): value is DateKey {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

const positiveId = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0

export function parseHiring(body: unknown): HiringInput {
  const data = objectOf(body)
  const jobTitle = requiredText(data.jobTitle, 'Indica el puesto', 100)
  if (!positiveId(data.departmentId)) throw new HiringError(400, 'Elige el departamento')
  if (!positiveId(data.projectId)) throw new HiringError(400, 'Elige la analítica')
  const positions = data.positions
  if (typeof positions !== 'number' || !Number.isInteger(positions) || positions < 1 || positions > MAX_POSITIONS) {
    throw new HiringError(400, `El número de plazas debe ser entre 1 y ${MAX_POSITIONS}`)
  }
  if (typeof data.reason !== 'string' || !HIRING_REASONS.includes(data.reason as HiringReason)) {
    throw new HiringError(400, 'Elige el motivo')
  }
  if (typeof data.contractType !== 'string' || !CONTRACT_TYPES.includes(data.contractType as ContractType)) {
    throw new HiringError(400, 'Elige el tipo de contrato')
  }
  if (!isValidDate(data.startDate)) throw new HiringError(400, 'La fecha de ingreso no es válida')
  return {
    jobTitle,
    departmentId: data.departmentId,
    projectId: data.projectId,
    positions,
    reason: data.reason as HiringReason,
    contractType: data.contractType as ContractType,
    startDate: data.startDate,
    education: requiredText(data.education, 'La escolaridad requerida es obligatoria', 500),
    experience: requiredText(data.experience, 'La experiencia requerida es obligatoria', 500),
    technicalKnowledge: requiredText(data.technicalKnowledge, 'Los conocimientos técnicos son obligatorios', 1000),
  }
}

/** Primera fecha de ingreso admitida: 14 días naturales después de hoy. */
export function minStartDate(today: DateKey): DateKey {
  const date = new Date(`${today}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + MIN_NOTICE_DAYS)
  return date.toISOString().slice(0, 10)
}

/** Folio visible de una solicitud: SC-0001, como en la Power App. */
export function folioOf(id: number): string {
  return `SC-${String(id).padStart(4, '0')}`
}

export type HiringStage = 'pending_hr' | 'pending_direction' | 'authorized' | 'rejected' | 'cancelled'

/** Cadena del motor: paso 0 RRHH, paso 1 Dirección. */
export function stageOf(status: ApprovalStatus, currentStep: number): HiringStage {
  if (status === 'approved') return 'authorized'
  if (status === 'rejected' || status === 'cancelled') return status
  return currentStep === 0 ? 'pending_hr' : 'pending_direction'
}

export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

/** Entran al módulo el responsable, RRHH y Dirección. El colaborador sin otro rol, no. */
export function canUseModule(roles: readonly Role[]): boolean {
  return isHr(roles) || roles.includes('supervisor') || roles.includes('direccion')
}

/** Piden vacantes el responsable y RRHH. */
export function canCreate(roles: readonly Role[]): boolean {
  return isHr(roles) || roles.includes('supervisor')
}

/** Ven todas las solicitudes RRHH y Dirección; el responsable, solo las suyas. */
export function seesAll(roles: readonly Role[]): boolean {
  return isHr(roles) || roles.includes('direccion')
}
