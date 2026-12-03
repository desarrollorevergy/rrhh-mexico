import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Reglas de Onboarding (módulo 05). Funciones puras: sin base de datos ni Express.

export interface MaterialInput {
  title: string
  description: string | null
  url: string
  /** null = material general, para todos los puestos. */
  jobProfileId: number | null
  isActive: boolean
}

export type MoveDirection = 'up' | 'down'

export class OnboardingError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'OnboardingError'
    this.status = status
  }
}

/** RRHH administra el Onboarding. El administrador actúa como RRHH, como en el resto de módulos. */
export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

function requiredText(value: unknown, missing: string, max: number): string {
  const text = typeof value === 'string' ? value.trim() : ''
  if (!text) throw new OnboardingError(400, missing)
  if (text.length > max) throw new OnboardingError(400, 'El texto supera la longitud máxima permitida')
  return text
}

function optionalText(value: unknown, max: number): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== 'string') throw new OnboardingError(400, 'El texto no es válido')
  const text = value.trim()
  if (text.length > max) throw new OnboardingError(400, 'El texto supera la longitud máxima permitida')
  return text || null
}

/** Solo enlaces https:// completos (SharePoint, OneDrive, videos…). */
export function parseMaterialUrl(value: unknown): string {
  const text = requiredText(value, 'El enlace es obligatorio', 1000)
  let url: URL
  try {
    url = new URL(text)
  } catch {
    throw new OnboardingError(400, 'El enlace no es válido')
  }
  if (url.protocol !== 'https:' || !url.hostname) {
    throw new OnboardingError(400, 'El enlace debe empezar por https://')
  }
  return text
}

export function parseMaterial(body: unknown): MaterialInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  let jobProfileId: number | null = null
  if (data.jobProfileId !== undefined && data.jobProfileId !== null && data.jobProfileId !== '') {
    jobProfileId = Number(data.jobProfileId)
    if (!Number.isInteger(jobProfileId) || jobProfileId <= 0) {
      throw new OnboardingError(400, 'El perfil de puesto no es válido')
    }
  }
  return {
    title: requiredText(data.title, 'El título es obligatorio', 150),
    description: optionalText(data.description, 1000),
    url: parseMaterialUrl(data.url),
    jobProfileId,
    isActive: data.isActive !== false,
  }
}

export function parseMoveDirection(body: unknown): MoveDirection {
  const direction = (typeof body === 'object' && body !== null ? (body as Record<string, unknown>).direction : undefined)
  if (direction !== 'up' && direction !== 'down') throw new OnboardingError(400, 'Dirección no válida')
  return direction
}
