import { apiDelete, apiGet, apiPost, apiPut } from '../../api/client.ts'

// Tipos y llamadas de Perfiles de Puesto (módulo 09).

export interface JobProfileSummary {
  id: number
  title: string
  departmentId: number
  departmentName: string
  area: string | null
  hierarchyLevel: string | null
  isActive: boolean
  employeesCount: number
  inUse: boolean
}

export interface JobProfileDetail extends JobProfileSummary {
  reportsTo: string | null
  objective: string
  mainFunctions: string
  education: string
  experience: string
  technicalKnowledge: string
  languages: string | null
  competencies: string | null
  workSchedule: string | null
  location: string | null
  travelRequired: string | null
  occupationalRisks: string | null
  createdAt: string
  updatedAt: string
}

export interface MyJobProfile {
  profile: JobProfileDetail | null
  jobTitle: string | null
  matchedBy: 'assigned' | 'title' | null
}

export interface JobProfileOptions {
  departments: { id: number; name: string }[]
}

export type DeleteProfileResult =
  | { outcome: 'deleted' }
  | { outcome: 'deactivated'; profile: JobProfileDetail }

export interface JobProfileInput {
  title: string
  departmentId: number
  area: string
  reportsTo: string
  hierarchyLevel: string
  objective: string
  mainFunctions: string
  education: string
  experience: string
  technicalKnowledge: string
  languages: string
  competencies: string
  workSchedule: string
  location: string
  travelRequired: string
  occupationalRisks: string
  isActive: boolean
}

export const profilesApi = {
  list: () => apiGet<JobProfileSummary[]>('/api/job-profiles'),
  options: () => apiGet<JobProfileOptions>('/api/job-profiles/options'),
  mine: () => apiGet<MyJobProfile>('/api/job-profiles/mine'),
  get: (id: number) => apiGet<JobProfileDetail>(`/api/job-profiles/${id}`),
  create: (body: JobProfileInput) => apiPost<JobProfileDetail>('/api/job-profiles', body),
  update: (id: number, body: JobProfileInput) => apiPut<JobProfileDetail>(`/api/job-profiles/${id}`, body),
  remove: (id: number) => apiDelete<DeleteProfileResult>(`/api/job-profiles/${id}`),
}
