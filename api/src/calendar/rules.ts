import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Calendario de RRHH (inicio y /calendario). Funciones puras: sin base de datos ni Express.
// Decisión del usuario (2026-12-15): las fechas las registra RRHH; los festivos salen de `holidays`.

/** Tipos de fecha que registra RRHH. */
export const EVENT_TYPES = ['pago_nomina', 'corte_incidencias', 'evento'] as const
export type EventType = (typeof EVENT_TYPES)[number]

/** Lo que muestra el calendario: las fechas de RRHH y los festivos. */
export type CalendarItemType = EventType | 'festivo'

export interface EventInput {
  date: string
  type: EventType
  title: string
  description: string | null
}

export interface DateRange {
  from: string
  to: string
}

/** Rango máximo de una consulta: un año, de sobra para un mes o la lista de próximas fechas. */
export const MAX_RANGE_DAYS = 366

export class CalendarError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'CalendarError'
    this.status = status
  }
}

/** RRHH mantiene el calendario. El administrador actúa como RRHH, como en el resto de módulos. */
export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

/** AAAA-MM-DD que existe en el calendario (rechaza «2026-02-30»). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

export function parseRange(query: Record<string, unknown>): DateRange {
  const { from, to } = query
  if (!isIsoDate(from) || !isIsoDate(to)) throw new CalendarError(400, 'Indica las fechas de inicio y fin (AAAA-MM-DD)')
  const span = daysBetween(from, to)
  if (span < 0) throw new CalendarError(400, 'La fecha final es anterior a la inicial')
  if (span > MAX_RANGE_DAYS) throw new CalendarError(400, 'Consulta como máximo un año')
  return { from, to }
}

function text(value: unknown, max: number, missing?: string): string | null {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new CalendarError(400, 'El texto no es válido')
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (!trimmed) {
    if (missing) throw new CalendarError(400, missing)
    return null
  }
  if (trimmed.length > max) throw new CalendarError(400, 'El texto supera la longitud máxima permitida')
  return trimmed
}

export function parseEvent(body: unknown): EventInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (!isIsoDate(data.date)) throw new CalendarError(400, 'La fecha es obligatoria')
  const year = Number(data.date.slice(0, 4))
  if (year < 2000 || year > 2100) throw new CalendarError(400, 'La fecha no es válida')
  if (!EVENT_TYPES.includes(data.type as EventType)) throw new CalendarError(400, 'Elige el tipo de fecha')
  return {
    date: data.date,
    type: data.type as EventType,
    title: text(data.title, 120, 'El título es obligatorio')!,
    description: text(data.description, 500),
  }
}
