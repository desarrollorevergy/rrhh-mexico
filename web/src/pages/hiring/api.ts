import { apiGet, apiPost } from '../../api/client.ts'
import type { ProgressItem } from '../shared/requests.tsx'

// Tipos, etiquetas y llamadas de Contratación (módulo 02).

export type HiringReason = 'nuevo' | 'sustitucion' | 'incremento_actividad' | 'cobertura_vacaciones'
export type ContractType = 'indefinido' | 'proyecto'
export type HiringStage = 'pending_hr' | 'pending_direction' | 'authorized' | 'rejected' | 'cancelled'

export interface Hiring {
  id: number
  folio: string
  jobTitle: string
  departmentId: number
  departmentName: string
  projectCode: string
  projectName: string | null
  positions: number
  reason: HiringReason
  contractType: ContractType
  startDate: string
  education: string
  experience: string
  technicalKnowledge: string
  requestedByName: string
  createdAt: string
  stage: HiringStage
  progress: ProgressItem[]
  canDecide: boolean
  canCancel: boolean
}

export interface HiringOptions {
  minDate: string
  defaultDepartmentId: number | null
  departments: { id: number; name: string }[]
  projects: { id: number; code: string; name: string | null }[]
}

export interface HiringInput {
  jobTitle: string
  departmentId: number
  projectId: number
  positions: number
  reason: HiringReason
  contractType: ContractType
  startDate: string
  education: string
  experience: string
  technicalKnowledge: string
}

export const REASON_LABELS: Record<HiringReason, string> = {
  nuevo: 'Nuevo',
  sustitucion: 'Sustitución',
  incremento_actividad: 'Incremento de actividad',
  cobertura_vacaciones: 'Cobertura de vacaciones',
}

export const CONTRACT_LABELS: Record<ContractType, string> = { indefinido: 'Indefinido', proyecto: 'Por proyecto' }

export const STAGE_LABELS: Record<HiringStage, string> = {
  pending_hr: 'Pendiente de RRHH',
  pending_direction: 'Pendiente de Dirección',
  authorized: 'Vacante autorizada',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
}

export const STAGE_STYLES: Record<HiringStage, string> = {
  pending_hr: 'bg-amber-100 text-amber-800',
  pending_direction: 'bg-amber-100 text-amber-800',
  authorized: 'bg-green-100 text-green-800',
  rejected: 'bg-red-100 text-red-800',
  cancelled: 'bg-gray-200 text-gray-700',
}

export function projectLabel(item: { projectCode: string; projectName: string | null }): string {
  return item.projectName ? `${item.projectCode} · ${item.projectName}` : item.projectCode
}

export function positionsLabel(positions: number): string {
  return positions === 1 ? '1 plaza' : `${positions} plazas`
}

// La zona del dispositivo decide qué día es «hoy» para el servidor.
function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

export const hiringApi = {
  options: () => apiGet<HiringOptions>(`/api/hiring/options?timeZone=${encodeURIComponent(deviceTimeZone())}`),
  create: (input: HiringInput) => apiPost<Hiring>('/api/hiring', { ...input, timeZone: deviceTimeZone() }),
  mine: () => apiGet<Hiring[]>('/api/hiring/mine'),
  all: () => apiGet<Hiring[]>('/api/hiring/all'),
  get: (id: number) => apiGet<Hiring>(`/api/hiring/${id}`),
  approve: (id: number, comment: string) => apiPost<Hiring>(`/api/hiring/${id}/approve`, { comment }),
  reject: (id: number, reason: string) => apiPost<Hiring>(`/api/hiring/${id}/reject`, { reason }),
  cancel: (id: number) => apiPost<Hiring>(`/api/hiring/${id}/cancel`),
}
