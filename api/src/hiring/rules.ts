import type { ApprovalStatus } from '../approvals/types.js'
import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Reglas de las solicitudes de contratación (módulo 02). Funciones puras: sin base de datos ni Express.

export type DateKey = string

export const HIRING_REASONS = ['nuevo', 'sustitucion', 'incremento_actividad', 'cobertura_vacaciones'] as const
export type HiringReason = (typeof HIRING_REASONS)[number]

export const CONTRACT_TYPES = ['indefinido', 'proyecto', 'determinado'] as const
export type ContractType = (typeof CONTRACT_TYPES)[number]

/** Días naturales mínimos entre la solicitud y la fecha de ingreso. */
export const MIN_NOTICE_DAYS = 14
export const MAX_POSITIONS = 50

export interface HiringInput {
  jobProfileId: number | null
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
  let jobProfileId: number | null = null
  if (data.jobProfileId !== undefined && data.jobProfileId !== null && data.jobProfileId !== '') {
    if (!positiveId(data.jobProfileId)) throw new HiringError(400, 'El perfil de puesto no es válido')
    jobProfileId = data.jobProfileId
  }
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
    jobProfileId,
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

export type HiringStage = 'pending_hr' | 'pending_direction' | 'authorized' | 'filled' | 'rejected' | 'cancelled'

/** Cadena del motor: paso 0 RRHH, paso 1 Dirección; cubierta al contratar todas las plazas. */
export function stageOf(status: ApprovalStatus, currentStep: number, filled: boolean = false): HiringStage {
  if (status === 'approved') return filled ? 'filled' : 'authorized'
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

// --- Candidatos (etapa 2) ---

/** Origen elegible a mano. 'portal' lo pondrá Recepción de CVs. */
export const CANDIDATE_SOURCES = ['correo', 'recomendacion', 'bolsa_trabajo', 'otro'] as const
export type CandidateSource = (typeof CANDIDATE_SOURCES)[number] | 'portal'
export type CandidateStatus = 'pending' | 'shortlisted' | 'selected' | 'hired' | 'discarded'

export interface CandidateInput {
  fullName: string
  email: string | null
  phone: string | null
  education: string | null
  experience: string | null
  source: CandidateSource
  notes: string | null
}

/** Vincular a una vacante: un candidato que ya está en el banco o uno nuevo. */
export type AddCandidateInput = { candidateId: number } | { candidate: CandidateInput }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE = /^\+?[\d\s()-]{7,20}$/

export function parseCandidate(body: unknown): CandidateInput {
  const data = objectOf(body)
  const fullName = requiredText(data.fullName, 'Indica el nombre del candidato', 200)
  const email = optionalText(data.email, 254)?.toLowerCase() ?? null
  const phone = optionalText(data.phone, 20)
  if (!email && !phone) throw new HiringError(400, 'Indica al menos un medio de contacto: correo o teléfono')
  if (email && !EMAIL.test(email)) throw new HiringError(400, 'El correo no es válido')
  if (phone && !PHONE.test(phone)) throw new HiringError(400, 'El teléfono no es válido')
  if (typeof data.source !== 'string' || !CANDIDATE_SOURCES.includes(data.source as (typeof CANDIDATE_SOURCES)[number])) {
    throw new HiringError(400, 'Elige de dónde llegó el candidato')
  }
  return {
    fullName,
    email,
    phone,
    education: optionalText(data.education, 500),
    experience: optionalText(data.experience, 1000),
    source: data.source as CandidateSource,
    notes: optionalText(data.notes, 1000),
  }
}

export function parseAddCandidate(body: unknown): AddCandidateInput {
  const data = objectOf(body)
  if (data.candidateId !== undefined) {
    if (!positiveId(data.candidateId)) throw new HiringError(400, 'El candidato no es válido')
    return { candidateId: data.candidateId }
  }
  return { candidate: parseCandidate(data.candidate) }
}

// --- Evaluación técnica (etapa 3) ---

export interface EvaluationInput {
  score: number
  comment: string | null
}

/** Calificación de 0 a 100 con hasta dos decimales; observaciones opcionales. */
export function parseEvaluation(body: unknown): EvaluationInput {
  const data = objectOf(body)
  const score = data.score
  if (typeof score !== 'number' || !Number.isFinite(score) || score < 0 || score > 100) {
    throw new HiringError(400, 'La calificación debe ser un número de 0 a 100')
  }
  if (Math.round(score * 100) !== score * 100) throw new HiringError(400, 'La calificación admite hasta dos decimales')
  return { score, comment: optionalText(data.comment, 1000) }
}

/** Enlace del formulario de Microsoft Forms de la vacante: https, o vacío para quitarlo. */
export function parseFormUrl(body: unknown): string | null {
  const url = optionalText(objectOf(body).url, 500)
  if (url === null) return null
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    throw new HiringError(400, 'El enlace no es válido')
  }
  if (parsed.protocol !== 'https:') throw new HiringError(400, 'El enlace debe empezar por https://')
  return url
}

/** Ven los candidatos de una vacante RRHH y quien la pidió. Dirección, solo la vacante y su estado. */
export function canSeeCandidates(roles: readonly Role[], isRequester: boolean): boolean {
  return isHr(roles) || isRequester
}

// --- Contratación (etapa 4) ---

export interface HireCandidateInput {
  hireDate: DateKey
  contractEnd: DateKey | null
  employeeNumber: string | null
  email: string | null
}

/** Datos para crear la ficha al contratar: número y correo de empresa son opcionales. */
export function parseHireCandidate(body: unknown, contractType: ContractType): HireCandidateInput {
  const data = objectOf(body)
  if (!isValidDate(data.hireDate)) throw new HiringError(400, 'Indica una fecha de ingreso válida')
  const employeeNumber = optionalText(data.employeeNumber, 20)
  const email = optionalText(data.email, 254)?.toLowerCase() ?? null
  if (email && !EMAIL.test(email)) throw new HiringError(400, 'El correo de empresa no es válido')

  const rawEnd = optionalText(data.contractEnd, 10)
  let contractEnd: DateKey | null = null
  if (contractType !== 'indefinido' && rawEnd !== null) {
    if (!isValidDate(rawEnd)) throw new HiringError(400, 'El fin del contrato no es una fecha válida')
    if (rawEnd < data.hireDate) throw new HiringError(400, 'El fin del contrato no puede ser anterior al ingreso')
    contractEnd = rawEnd
  }
  return { hireDate: data.hireDate, contractEnd, employeeNumber, email }
}
