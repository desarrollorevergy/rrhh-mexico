import { apiDelete, apiGet, apiPost, apiPut } from '../../api/client.ts'

// Tipos y llamadas de Onboarding (módulo 05).

export interface OnboardingMaterial {
  id: number
  title: string
  description: string | null
  url: string
  /** null = general, para todos los puestos. */
  jobProfileId: number | null
  jobProfileTitle: string | null
  departmentName: string | null
  sortOrder: number
  isActive: boolean
  createdAt: string
  updatedAt: string
}

export interface MaterialProfileOption {
  id: number
  title: string
  departmentName: string
}

export interface MaterialInput {
  title: string
  description: string
  url: string
  jobProfileId: number | null
  isActive: boolean
}

export const onboardingApi = {
  materials: () => apiGet<OnboardingMaterial[]>('/api/onboarding/materials'),
  materialOptions: () => apiGet<{ jobProfiles: MaterialProfileOption[] }>('/api/onboarding/materials/options'),
  material: (id: number) => apiGet<OnboardingMaterial>(`/api/onboarding/materials/${id}`),
  createMaterial: (body: MaterialInput) => apiPost<OnboardingMaterial>('/api/onboarding/materials', body),
  updateMaterial: (id: number, body: MaterialInput) => apiPut<OnboardingMaterial>(`/api/onboarding/materials/${id}`, body),
  moveMaterial: (id: number, direction: 'up' | 'down') =>
    apiPost<OnboardingMaterial[]>(`/api/onboarding/materials/${id}/move`, { direction }),
  removeMaterial: (id: number) => apiDelete<{ outcome: 'deleted' }>(`/api/onboarding/materials/${id}`),
}

/** Nombre del grupo de un material: «General» o el perfil de puesto con su departamento. */
export function groupLabel(material: Pick<OnboardingMaterial, 'jobProfileTitle' | 'departmentName'>): string {
  if (!material.jobProfileTitle) return 'Generales · para todos los puestos'
  return material.departmentName ? `${material.jobProfileTitle} · ${material.departmentName}` : material.jobProfileTitle
}

/** Dominio del enlace, para mostrarlo en la lista sin la URL completa. */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
