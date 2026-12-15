import { apiDelete, apiGet, apiPost, apiPut } from '../../api/client.ts'
import type { Tone } from '../../ui/index.ts'

// Calendario de RRHH: fechas que registra RRHH (pago de nómina, corte de incidencias, eventos) y festivos.

export type EventType = 'pago_nomina' | 'corte_incidencias' | 'evento'
export type CalendarItemType = EventType | 'festivo'

export interface CalendarItem {
  key: string
  /** null en los festivos: se mantienen en Configuración → Festivos. */
  eventId: number | null
  date: string
  type: CalendarItemType
  title: string
  description: string | null
}

export interface EventInput {
  date: string
  type: EventType
  title: string
  description: string
}

export const calendarApi = {
  list: (from: string, to: string) => apiGet<CalendarItem[]>(`/api/calendar?from=${from}&to=${to}`),
  create: (body: EventInput) => apiPost<CalendarItem>('/api/calendar/events', body),
  update: (id: number, body: EventInput) => apiPut<CalendarItem>(`/api/calendar/events/${id}`, body),
  remove: (id: number) => apiDelete<{ outcome: 'deleted' }>(`/api/calendar/events/${id}`),
}

/** Nombre, color y punto de cada tipo. El color sigue los tonos del sistema (ui/Badge). */
export const TYPE_META: Record<CalendarItemType, { label: string; tone: Tone; dot: string; chip: string }> = {
  pago_nomina: { label: 'Pago de nómina', tone: 'success', dot: 'bg-success', chip: 'bg-success-soft text-success-ink' },
  corte_incidencias: { label: 'Corte de incidencias', tone: 'special', dot: 'bg-special', chip: 'bg-special-soft text-special-ink' },
  festivo: { label: 'Festivo', tone: 'accent', dot: 'bg-accent', chip: 'bg-accent-soft-strong text-accent' },
  evento: { label: 'Evento', tone: 'warning', dot: 'bg-warning', chip: 'bg-warning-soft text-warning-ink' },
}

/** Orden de la leyenda. */
export const TYPE_ORDER: CalendarItemType[] = ['pago_nomina', 'corte_incidencias', 'festivo', 'evento']

export const EVENT_TYPE_OPTIONS: readonly { value: EventType; label: string }[] = [
  { value: 'pago_nomina', label: 'Pago' },
  { value: 'corte_incidencias', label: 'Corte' },
  { value: 'evento', label: 'Evento' },
]

// --- Fechas (AAAA-MM-DD en la hora local del dispositivo, sin zona horaria) -------------------

export function toIso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function fromIso(iso: string): Date {
  return new Date(`${iso}T00:00:00`)
}

export function addDays(iso: string, days: number): string {
  const date = fromIso(iso)
  date.setDate(date.getDate() + days)
  return toIso(date)
}

export function todayIso(): string {
  return toIso(new Date())
}

/** Días naturales de hoy a la fecha (0 = hoy). */
export function daysUntil(iso: string, today = todayIso()): number {
  return Math.round((fromIso(iso).getTime() - fromIso(today).getTime()) / 86_400_000)
}

/** «hoy», «mañana», «en 4 días». */
export function relativeDays(iso: string, today = todayIso()): string {
  const days = daysUntil(iso, today)
  if (days === 0) return 'hoy'
  if (days === 1) return 'mañana'
  return `en ${days} días`
}

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** «Diciembre de 2026». */
export function monthLabel(year: number, month: number): string {
  return capitalize(new Date(year, month, 1).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' }))
}

/** «Martes, 15 de diciembre». */
export function longDate(iso: string): string {
  return capitalize(fromIso(iso).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }))
}

/** «15 de diciembre de 2026». */
export function fullDate(iso: string): string {
  return fromIso(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' })
}

/** «mar» */
export function shortWeekday(iso: string): string {
  return fromIso(iso).toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '')
}

/**
 * Días que pinta la cuadrícula de un mes: semanas completas de lunes a domingo (convenio de la
 * plataforma), desde la que contiene el día 1 hasta la que contiene el último.
 */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(year, month, 1)
  const last = new Date(year, month + 1, 0)
  // getDay: 0 = domingo. Días que faltan hasta el lunes anterior.
  const lead = (first.getDay() + 6) % 7
  const trail = 6 - ((last.getDay() + 6) % 7)
  const start = toIso(new Date(year, month, 1 - lead))
  const total = lead + last.getDate() + trail
  return Array.from({ length: total }, (_, index) => addDays(start, index))
}

/** Agrupa por día, conservando el orden que da la API. */
export function byDate(items: CalendarItem[]): Map<string, CalendarItem[]> {
  const map = new Map<string, CalendarItem[]>()
  for (const item of items) map.set(item.date, [...(map.get(item.date) ?? []), item])
  return map
}
