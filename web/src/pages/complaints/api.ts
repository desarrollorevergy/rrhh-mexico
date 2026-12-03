import { ApiError, apiGet, apiPost, NetworkError } from '../../api/client.ts'
import type { Role } from '../../auth/authContext.ts'

// Tipos, etiquetas y llamadas del Buzón de Quejas y Sugerencias (módulo 10).

export type ComplaintType = 'queja' | 'sugerencia' | 'denuncia_etica' | 'denuncia_seguridad'
export type ComplaintStatus = 'pendiente' | 'en_investigacion' | 'atendido' | 'archivado'
export type DecisionStatus = 'en_investigacion' | 'atendido' | 'archivado'

export interface PublicComplaint {
  folio: string
  reportType: ComplaintType
  departmentName: string | null
  status: ComplaintStatus
  resolution: string | null
  createdAt: string
  updatedAt: string
}

export interface ComplaintSummary {
  id: number
  folio: string
  reportType: ComplaintType
  departmentName: string | null
  preview: string
  status: ComplaintStatus
  createdAt: string
  updatedAt: string
}

export interface ComplaintAction {
  id: number
  actorName: string
  status: DecisionStatus
  note: string | null
  createdAt: string
}

export interface ComplaintDetail {
  id: number
  folio: string
  reportType: ComplaintType
  departmentId: number | null
  departmentName: string | null
  description: string
  status: ComplaintStatus
  resolution: string | null
  createdAt: string
  updatedAt: string
  actions: ComplaintAction[]
}

export const TYPE_LABELS: Record<ComplaintType, string> = {
  queja: 'Queja',
  sugerencia: 'Sugerencia',
  denuncia_etica: 'Denuncia de ética',
  denuncia_seguridad: 'Denuncia de seguridad',
}

export const TYPE_STYLES: Record<ComplaintType, string> = {
  queja: 'bg-amber-100 text-amber-800',
  sugerencia: 'bg-green-100 text-green-800',
  denuncia_etica: 'bg-purple-100 text-purple-800',
  denuncia_seguridad: 'bg-red-100 text-red-800',
}

export const STATUS_LABELS: Record<ComplaintStatus, string> = {
  pendiente: 'Pendiente',
  en_investigacion: 'En investigación',
  atendido: 'Atendido',
  archivado: 'Archivado',
}

export const STATUS_STYLES: Record<ComplaintStatus, string> = {
  pendiente: 'bg-amber-100 text-amber-800',
  en_investigacion: 'bg-blue-100 text-blue-800',
  atendido: 'bg-green-100 text-green-800',
  archivado: 'bg-gray-200 text-gray-700',
}

export const DECISION_OPTIONS: DecisionStatus[] = ['en_investigacion', 'atendido', 'archivado']

/**
 * Acceso a la bandeja privada: solo RRHH y Comité de Ética.
 * El administrador directo NO tiene acceso (no usar `hasRole`: entraría sin elegir rol).
 */
export function canAccessComplaintsInbox(roles: readonly Role[]): boolean {
  if (roles.includes('admin')) return false
  return roles.includes('rrhh') || roles.includes('etica')
}

/**
 * Llamada pública anónima: va con `credentials: 'omit'` y sin cabeceras de usuario,
 * para no enviar ni siquiera cookies de sesión si el navegador tuviera una abierta.
 */
async function anonymousFetch<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers,
      credentials: 'omit',
      cache: 'no-store',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new NetworkError()
  }

  if (!res.ok) {
    let message = `Error ${res.status}`
    try {
      const payload: unknown = await res.json()
      if (typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string') {
        message = payload.error
      }
    } catch {
      // Respuesta no JSON.
    }
    throw new ApiError(res.status, message)
  }
  return (await res.json()) as T
}

export const publicComplaintsApi = {
  options: () => anonymousFetch<{ departments: { id: number; name: string }[] }>('GET', '/api/public/complaints/options'),
  submit: (body: { reportType: ComplaintType; departmentId: number | null; description: string }) =>
    anonymousFetch<PublicComplaint>('POST', '/api/public/complaints', body),
  lookup: (folio: string) =>
    anonymousFetch<PublicComplaint>('GET', `/api/public/complaints/${encodeURIComponent(folio.trim())}`),
}

export const complaintsApi = {
  list: () => apiGet<ComplaintSummary[]>('/api/complaints'),
  get: (id: number) => apiGet<ComplaintDetail>(`/api/complaints/${id}`),
  updateStatus: (id: number, status: DecisionStatus, resolution: string) =>
    apiPost<ComplaintDetail>(`/api/complaints/${id}/status`, { status, resolution }),
}
