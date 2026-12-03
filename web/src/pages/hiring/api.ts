import { apiGet, apiPost } from '../../api/client.ts'
import type { ProgressItem } from '../shared/requests.tsx'

// Tipos, etiquetas y llamadas de Contratación (módulo 02).

export type HiringReason = 'nuevo' | 'sustitucion' | 'incremento_actividad' | 'cobertura_vacaciones'
export type ContractType = 'indefinido' | 'proyecto'
export type HiringStage = 'pending_hr' | 'pending_direction' | 'authorized' | 'filled' | 'rejected' | 'cancelled'

export interface Hiring {
  id: number
  folio: string
  jobProfileId: number | null
  jobProfileTitle: string | null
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
  filledAt: string | null
  stage: HiringStage
  progress: ProgressItem[]
  canDecide: boolean
  canCancel: boolean
  candidateSummary: CandidateSummary
  /** Solo en el detalle, y solo para RRHH y quien la pidió; si no, null. */
  candidates: Candidate[] | null
  canAddCandidates: boolean
  canChooseCandidates: boolean
  /** Enlace de Microsoft Forms de la evaluación técnica (uno por vacante). */
  evaluationFormUrl: string | null
  /** RRHH pone el enlace y registra los resultados. */
  canEvaluate: boolean
  /** RRHH formaliza la contratación de un candidato elegido y crea su ficha. */
  canHire: boolean
}

export type CandidateSource = 'portal' | 'correo' | 'recomendacion' | 'bolsa_trabajo' | 'otro'
export type CandidateStatus = 'pending' | 'shortlisted' | 'selected' | 'hired' | 'discarded'

export interface CandidateSummary {
  total: number
  pending: number
  shortlisted: number
  selected: number
  hired: number
  discarded: number
  evaluated: number
}

/** Candidato vinculado a una vacante, con su estado en ella. */
export interface Candidate {
  linkId: number
  candidateId: number
  fullName: string
  email: string | null
  phone: string | null
  education: string | null
  experience: string | null
  source: CandidateSource
  notes: string | null
  status: CandidateStatus
  addedByName: string
  addedAt: string
  decidedByName: string | null
  decidedAt: string | null
  discardReason: string | null
  evaluationScore: number | null
  evaluationComment: string | null
  evaluatedByName: string | null
  evaluatedAt: string | null
  selectedByName: string | null
  selectedAt: string | null
  hiredEmployeeId: number | null
  hiredEmployeeNumber: string | null
  hiredByName: string | null
  hiredAt: string | null
}

export interface TalentMatch {
  id: number
  fullName: string
  email: string | null
  phone: string | null
  education: string | null
}

export interface CandidateInput {
  fullName: string
  email: string
  phone: string
  education: string
  experience: string
  source: CandidateSource | ''
  notes: string
}

export interface HireCandidateInput {
  hireDate: string
  contractEnd?: string
  employeeNumber?: string
  email?: string
}

export interface HiringProfileOption {
  id: number
  title: string
  departmentId: number
  departmentName: string
  education: string
  experience: string
  technicalKnowledge: string
}

export interface HiringOptions {
  minDate: string
  defaultDepartmentId: number | null
  departments: { id: number; name: string }[]
  projects: { id: number; code: string; name: string | null }[]
  jobProfiles: HiringProfileOption[]
}

export interface HiringInput {
  jobProfileId?: number | null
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

export const SOURCE_LABELS: Record<CandidateSource, string> = {
  portal: 'Portal de postulantes',
  correo: 'Correo',
  recomendacion: 'Recomendación',
  bolsa_trabajo: 'Bolsa de trabajo',
  otro: 'Otro',
}

/** Orígenes que RRHH elige a mano. */
export const MANUAL_SOURCES: CandidateSource[] = ['correo', 'recomendacion', 'bolsa_trabajo', 'otro']

export const CANDIDATE_STATUS_LABELS: Record<CandidateStatus, string> = {
  pending: 'Sin revisar',
  shortlisted: 'Pasa a evaluación',
  selected: 'Elegido para contratar',
  hired: 'Contratado',
  discarded: 'Descartado',
}

export const CANDIDATE_STATUS_STYLES: Record<CandidateStatus, string> = {
  pending: 'bg-amber-100 text-amber-800',
  shortlisted: 'bg-green-100 text-green-800',
  selected: 'bg-indigo-100 text-indigo-800',
  hired: 'bg-blue-100 text-blue-800',
  discarded: 'bg-gray-200 text-gray-700',
}

/** «1 de 2 plazas cubiertas · 3 candidatos · 1 por contratar». */
export function summaryLabel(summary: CandidateSummary, positions?: number): string {
  const filledPart =
    positions !== undefined && summary.hired > 0
      ? positions === 1
        ? '1 plaza cubierta'
        : `${summary.hired} de ${positions} plazas cubiertas`
      : null
  if (summary.total === 0) return filledPart ?? 'Sin candidatos aún'
  return [
    filledPart,
    summary.total === 1 ? '1 candidato' : `${summary.total} candidatos`,
    summary.selected > 0 ? `${summary.selected} por contratar` : null,
    summary.shortlisted > 0 ? `${summary.shortlisted} en evaluación` : null,
    summary.evaluated > 0 ? `${summary.evaluated} evaluados` : null,
    summary.pending > 0 ? `${summary.pending} sin revisar` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export const CONTRACT_LABELS: Record<ContractType, string> = { indefinido: 'Indefinido', proyecto: 'Por proyecto' }

export const STAGE_LABELS: Record<HiringStage, string> = {
  pending_hr: 'Pendiente de RRHH',
  pending_direction: 'Pendiente de Dirección',
  authorized: 'Vacante autorizada',
  filled: 'Vacante cubierta',
  rejected: 'Rechazada',
  cancelled: 'Cancelada',
}

export const STAGE_STYLES: Record<HiringStage, string> = {
  pending_hr: 'bg-amber-100 text-amber-800',
  pending_direction: 'bg-amber-100 text-amber-800',
  authorized: 'bg-green-100 text-green-800',
  filled: 'bg-blue-100 text-blue-800',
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
  searchTalent: (id: number, term: string) => apiGet<TalentMatch[]>(`/api/hiring/${id}/talent?q=${encodeURIComponent(term)}`),
  linkCandidate: (id: number, candidateId: number) => apiPost<Hiring>(`/api/hiring/${id}/candidates`, { candidateId }),
  addCandidate: (id: number, candidate: CandidateInput) => apiPost<Hiring>(`/api/hiring/${id}/candidates`, { candidate }),
  removeCandidate: (id: number, linkId: number) => apiPost<Hiring>(`/api/hiring/${id}/candidates/${linkId}/remove`),
  shortlist: (id: number, linkId: number) => apiPost<Hiring>(`/api/hiring/${id}/candidates/${linkId}/shortlist`),
  discard: (id: number, linkId: number, reason: string) =>
    apiPost<Hiring>(`/api/hiring/${id}/candidates/${linkId}/discard`, { reason }),
  undoChoice: (id: number, linkId: number) => apiPost<Hiring>(`/api/hiring/${id}/candidates/${linkId}/undo`),
  setFormUrl: (id: number, url: string) => apiPost<Hiring>(`/api/hiring/${id}/form-url`, { url }),
  evaluate: (id: number, linkId: number, score: number, comment: string) =>
    apiPost<Hiring>(`/api/hiring/${id}/candidates/${linkId}/evaluate`, { score, comment }),
  selectCandidate: (id: number, linkId: number) => apiPost<Hiring>(`/api/hiring/${id}/candidates/${linkId}/select`),
  hireCandidate: (id: number, linkId: number, input: HireCandidateInput) =>
    apiPost<Hiring>(`/api/hiring/${id}/candidates/${linkId}/hire`, input),
}

/** «72.5» o «80»: la calificación sin ceros de sobra. */
export function formatScore(score: number): string {
  return score.toLocaleString('es-MX', { maximumFractionDigits: 2 })
}
