import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Reglas de Perfiles de Puesto (módulo 09). Funciones puras: sin base de datos ni Express.

export interface JobProfileInput {
  // 1. Identificación
  title: string
  departmentId: number
  area: string | null
  reportsTo: string | null
  hierarchyLevel: string | null
  // 2. Objetivo del puesto
  objective: string
  // 3. Funciones principales
  mainFunctions: string
  // 4. Requisitos
  education: string
  experience: string
  technicalKnowledge: string
  languages: string | null
  // 5. Competencias
  competencies: string | null
  // 6. Condiciones de trabajo
  workSchedule: string | null
  location: string | null
  travelRequired: string | null
  occupationalRisks: string | null
  isActive: boolean
}

export class JobProfileError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'JobProfileError'
    this.status = status
  }
}

export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

/** Consultan el catálogo completo RRHH, los responsables y Dirección; el colaborador ve el suyo. */
export function canBrowseCatalog(roles: readonly Role[]): boolean {
  return isHr(roles) || roles.includes('supervisor') || roles.includes('direccion')
}

/** ¿Puede ver este perfil concreto? RRHH todos; responsable y Dirección los activos; cualquiera el suyo. */
export function canViewProfile(roles: readonly Role[], isActive: boolean, isOwn: boolean): boolean {
  if (isHr(roles)) return true
  if (isOwn) return true
  return isActive && (roles.includes('supervisor') || roles.includes('direccion'))
}

function requiredText(value: unknown, missing: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw new JobProfileError(400, missing)
  if (text.length > max) throw new JobProfileError(400, 'El texto supera la longitud máxima permitida')
  return text
}

function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new JobProfileError(400, 'El texto no es válido')
  const text = value.trim()
  if (text.length > max) throw new JobProfileError(400, 'El texto supera la longitud máxima permitida')
  return text || null
}

/** Valida un perfil de puesto. Obligatorios: nombre, departamento, objetivo, funciones y los 3 requisitos base. */
export function parseJobProfile(body: unknown): JobProfileInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const departmentId = Number(data.departmentId)
  if (!Number.isInteger(departmentId) || departmentId <= 0) {
    throw new JobProfileError(400, 'Elige el departamento')
  }

  return {
    title: requiredText(data.title, 'El nombre del puesto es obligatorio', 100),
    departmentId,
    area: optionalText(data.area, 100),
    reportsTo: optionalText(data.reportsTo, 100),
    hierarchyLevel: optionalText(data.hierarchyLevel, 60),
    objective: requiredText(data.objective, 'El objetivo del puesto es obligatorio', 1000),
    mainFunctions: requiredText(data.mainFunctions, 'Las funciones principales son obligatorias', 3000),
    education: requiredText(data.education, 'La escolaridad requerida es obligatoria', 500),
    experience: requiredText(data.experience, 'La experiencia requerida es obligatoria', 500),
    technicalKnowledge: requiredText(data.technicalKnowledge, 'Los conocimientos técnicos son obligatorios', 1000),
    languages: optionalText(data.languages, 300),
    competencies: optionalText(data.competencies, 2000),
    workSchedule: optionalText(data.workSchedule, 300),
    location: optionalText(data.location, 300),
    travelRequired: optionalText(data.travelRequired, 300),
    occupationalRisks: optionalText(data.occupationalRisks, 1000),
    isActive: data.isActive !== false,
  }
}
