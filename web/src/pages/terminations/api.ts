import { apiGet, apiPost } from '../../api/client.ts'

// Tipos, etiquetas y llamadas de Solicitudes de Baja (módulo 03).

export type TerminationType = 'despido' | 'renuncia' | 'termino_contrato'
export type DebtArea = 'controlling' | 'almacen'
export type TerminationStage =
  | 'pending_direction'
  | 'pending_debts'
  | 'pending_hr'
  | 'processed'
  | 'rejected'
  | 'cancelled'

export interface Survey {
  quality: number
  proactivity: number
  attendance: number
  teamwork: number
  safety: number
}

export interface DebtCheck {
  area: DebtArea
  hasDebt: boolean
  detail: string | null
  checkedByName: string
  checkedAt: string
}

/** Vista completa: quien la creó, RRHH y Dirección (solo despidos). */
export interface Termination {
  id: number
  employeeId: number
  employeeNumber: string
  employeeName: string
  jobTitle: string | null
  departmentName: string | null
  projectCode: string | null
  projectName: string | null
  type: TerminationType
  effectiveDate: string
  reason: string
  survey: Survey
  requestedByName: string
  createdAt: string
  stage: TerminationStage
  rejectReason: string | null
  rejectedByName: string | null
  cancelledByName: string | null
  cancelledAt: string | null
  progress: ProgressItem[]
  debts: DebtCheck[]
  debtResolution: string | null
  processedAt: string | null
  processedByName: string | null
  itDoneAt: string | null
  reportsCount: number
  canCancel: boolean
  canDecideDirection: boolean
  canProcess: boolean
  canReject: boolean
}

export interface Candidate {
  id: number
  employeeNumber: string
  fullName: string
  jobTitle: string | null
  departmentName: string | null
  projectCode: string | null
  projectName: string | null
}

export interface DebtTask {
  id: number
  employeeName: string
  jobTitle: string | null
  departmentName: string | null
  effectiveDate: string
  stage: TerminationStage
  checks: DebtCheck[]
  pendingAreas: DebtArea[]
  progress: ProgressItem[]
}

export interface ItTask {
  id: number
  employeeName: string
  email: string | null
  jobTitle: string | null
  departmentName: string | null
  effectiveDate: string
  processedAt: string
  itDoneAt: string | null
  itDoneByName: string | null
  canMarkDone: boolean
}

export type ProgressKey = 'created' | 'direction' | 'controlling' | 'almacen' | 'rrhh' | 'it'
/** done: hecho · current: le toca ahora · pending: aún no le toca · rejected: rechazó · skipped: ya no hará falta. */
export type ProgressState = 'done' | 'current' | 'pending' | 'rejected' | 'skipped'

export interface ProgressItem {
  key: ProgressKey
  label: string
  state: ProgressState
  byName: string | null
  at: string | null
  note: string | null
}

/** Detalle de una solicitud, según lo que le toca ver a quien consulta. */
export type TerminationDetail =
  | { access: 'full'; item: Termination }
  | { access: 'debts'; item: DebtTask }
  | { access: 'it'; item: ItTask }

export interface TerminationInput {
  employeeId: number
  type: TerminationType
  effectiveDate: string
  reason: string
  survey: Survey
}

export const TYPE_LABELS: Record<TerminationType, string> = {
  despido: 'Despido',
  renuncia: 'Renuncia',
  termino_contrato: 'Término de contrato',
}

export const AREA_LABELS: Record<DebtArea, string> = { controlling: 'Controlling', almacen: 'Almacén' }

export const STAGE_LABELS: Record<TerminationStage, string> = {
  pending_direction: 'Pendiente de Dirección',
  pending_debts: 'Validación de adeudos',
  pending_hr: 'Pendiente de RRHH',
  processed: 'Baja procesada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
}

export const STAGE_STYLES: Record<TerminationStage, string> = {
  pending_direction: 'bg-amber-100 text-amber-800',
  pending_debts: 'bg-amber-100 text-amber-800',
  pending_hr: 'bg-amber-100 text-amber-800',
  processed: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-200 text-gray-700',
}

/** Encuesta de salida, en el orden del documento funcional. */
export const SURVEY_CRITERIA: { key: keyof Survey; label: string; hint: string }[] = [
  { key: 'quality', label: 'Calidad de trabajo', hint: 'Nivel de calidad y precisión en las tareas asignadas.' },
  { key: 'proactivity', label: 'Proactividad', hint: 'Iniciativa para proponer mejoras y soluciones.' },
  { key: 'attendance', label: 'Asistencia', hint: 'Puntualidad y asistencia regular al trabajo.' },
  { key: 'teamwork', label: 'Trabajo en equipo', hint: 'Colaboración y comunicación con compañeros.' },
  { key: 'safety', label: 'Cumplimiento de normas de seguridad', hint: 'Adherencia a los protocolos y normas de seguridad.' },
]

/** «23 nov 2026» a partir de AAAA-MM-DD, sin depender de la zona horaria. */
export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Fecha y hora de un momento guardado en UTC, en la hora del dispositivo. */
export function formatMoment(value: string): string {
  return new Date(value).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function projectLabel(item: { projectCode: string | null; projectName: string | null }): string | null {
  if (!item.projectCode) return null
  return item.projectName ? `${item.projectCode} · ${item.projectName}` : item.projectCode
}

// La zona del dispositivo decide qué día es «hoy» para el servidor.
function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export const terminationsApi = {
  candidates: () =>
    apiGet<{ minDate: string; employees: Candidate[] }>(
      `/api/terminations/candidates?timeZone=${encodeURIComponent(deviceTimeZone())}`,
    ),
  create: (input: TerminationInput) => apiPost<Termination>('/api/terminations', { ...input, timeZone: deviceTimeZone() }),
  mine: () => apiGet<Termination[]>('/api/terminations/mine'),
  cancel: (id: number) => apiPost<Termination>(`/api/terminations/${id}/cancel`),
  review: () => apiGet<Termination[]>('/api/terminations/review'),
  directionApprove: (id: number) => apiPost<Termination>(`/api/terminations/${id}/direction/approve`),
  directionReject: (id: number, reason: string) => apiPost<Termination>(`/api/terminations/${id}/direction/reject`, { reason }),
  process: (id: number, resolution: string) => apiPost<Termination>(`/api/terminations/${id}/process`, { resolution }),
  reject: (id: number, reason: string) => apiPost<Termination>(`/api/terminations/${id}/reject`, { reason }),
  debts: () => apiGet<DebtTask[]>('/api/terminations/debts'),
  checkDebt: (id: number, area: DebtArea, hasDebt: boolean, detail: string) =>
    apiPost<DebtTask[]>(`/api/terminations/${id}/debts/${area}`, { hasDebt, detail }),
  it: () => apiGet<ItTask[]>('/api/terminations/it'),
  itDone: (id: number) => apiPost<ItTask[]>(`/api/terminations/${id}/it-done`),
  get: (id: number) => apiGet<TerminationDetail>(`/api/terminations/${id}`),
}
