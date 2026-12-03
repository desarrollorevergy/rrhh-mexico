import { randomBytes } from 'node:crypto'
import type { Role } from '../auth/types.js'

// Reglas del Buzón de Quejas y Sugerencias (módulo 10). Funciones puras: sin base de datos ni Express.

export const COMPLAINT_TYPES = ['queja', 'sugerencia', 'denuncia_etica', 'denuncia_seguridad'] as const
export type ComplaintType = (typeof COMPLAINT_TYPES)[number]

export const COMPLAINT_STATUSES = ['pendiente', 'en_investigacion', 'atendido', 'archivado'] as const
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number]

export const DECISION_STATUSES = ['en_investigacion', 'atendido', 'archivado'] as const
export type DecisionStatus = (typeof DECISION_STATUSES)[number]

// 32 caracteres sin ambiguos (sin 0, O, 1, I): cada byte & 31 tiene probabilidad uniforme.
const FOLIO_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const MIN_DESCRIPTION_LENGTH = 10

export interface ComplaintSubmissionInput {
  reportType: ComplaintType
  departmentId: number | null
  description: string
}

export interface ComplaintUpdateInput {
  status: DecisionStatus
  resolution: string | null
}

export class ComplaintError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ComplaintError'
    this.status = status
  }
}

/**
 * Acceso a la bandeja privada: exclusivamente RRHH y Comité de Ética.
 * El administrador directo NO tiene acceso (debe usar «Ver como RRHH» o «Ver como Comité de Ética»).
 * Nunca usar `requireRole` ni `isAdmin` en este módulo.
 */
export function canAccessComplaintsInbox(roles: readonly Role[]): boolean {
  if (roles.includes('admin')) return false
  return roles.includes('rrhh') || roles.includes('etica')
}

/** Genera un folio aleatorio no adivinable con formato BQ-XXXX-XXXX (>1 billón de combinaciones). */
export function generateFolio(): string {
  const bytes = randomBytes(8)
  let chars = ''
  for (const byte of bytes) chars += FOLIO_ALPHABET[byte & 31]!
  return `BQ-${chars.slice(0, 4)}-${chars.slice(4, 8)}`
}

/** Normaliza un folio escrito por el usuario (admite minúsculas o sin guiones); null si no tiene forma válida. */
export function normalizeFolio(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const clean = raw.trim().toUpperCase().replace(/[\s-]/g, '')
  if (!/^BQ[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/.test(clean)) return null
  return `BQ-${clean.slice(2, 6)}-${clean.slice(6, 10)}`
}

export function parseComplaintSubmission(body: unknown): ComplaintSubmissionInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>

  if (typeof data.reportType !== 'string' || !COMPLAINT_TYPES.includes(data.reportType as ComplaintType)) {
    throw new ComplaintError(400, 'Elige el tipo de registro')
  }

  let departmentId: number | null = null
  if (data.departmentId !== undefined && data.departmentId !== null && data.departmentId !== '') {
    const parsed = Number(data.departmentId)
    if (!Number.isInteger(parsed) || parsed <= 0) throw new ComplaintError(400, 'El departamento no es válido')
    departmentId = parsed
  }

  const description = typeof data.description === 'string' ? data.description.trim() : ''
  if (description.length < MIN_DESCRIPTION_LENGTH) {
    throw new ComplaintError(400, `Describe el caso con al menos ${MIN_DESCRIPTION_LENGTH} caracteres`)
  }
  if (description.length > 4000) {
    throw new ComplaintError(400, 'La descripción supera los 4000 caracteres')
  }

  return {
    reportType: data.reportType as ComplaintType,
    departmentId,
    description,
  }
}

export function parseComplaintUpdate(body: unknown): ComplaintUpdateInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>

  if (typeof data.status !== 'string' || !DECISION_STATUSES.includes(data.status as DecisionStatus)) {
    throw new ComplaintError(400, 'Elige un estatus válido')
  }

  if (data.resolution !== undefined && data.resolution !== null && typeof data.resolution !== 'string') {
    throw new ComplaintError(400, 'La solución no es válida')
  }
  const resolution = typeof data.resolution === 'string' ? data.resolution.trim() || null : null
  if (resolution && resolution.length > 4000) {
    throw new ComplaintError(400, 'La solución supera los 4000 caracteres')
  }
  if (data.status === 'atendido' && !resolution) {
    throw new ComplaintError(400, 'Para marcar el caso como atendido debes documentar la solución')
  }

  return {
    status: data.status as DecisionStatus,
    resolution,
  }
}

/**
 * Limitador global en memoria para envíos públicos: guarda solo instantes (nunca IP ni cabeceras,
 * cumpliendo LFPDPPP). Evita inundaciones accidentales o automatizadas.
 */
export function createGlobalWindowLimiter(maxRequests: number, windowMs: number, now: () => number = Date.now) {
  let timestamps: number[] = []
  return {
    allow(): boolean {
      const current = now()
      timestamps = timestamps.filter((t) => current - t < windowMs)
      if (timestamps.length >= maxRequests) return false
      timestamps.push(current)
      return true
    },
  }
}
