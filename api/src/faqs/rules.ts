import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Preguntas frecuentes de RRHH. Funciones puras: sin base de datos ni Express.
// Decisión del usuario (2026-12-15): las publica RRHH y las consultan todos con un buscador.

export interface FaqInput {
  question: string
  answer: string
}

export class FaqError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'FaqError'
    this.status = status
  }
}

/** RRHH publica. El administrador actúa como RRHH, como en el resto de módulos. */
export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

function text(value: unknown, max: number, missing: string): string {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new FaqError(400, 'El texto no es válido')
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (!trimmed) throw new FaqError(400, missing)
  if (trimmed.length > max) throw new FaqError(400, 'El texto supera la longitud máxima permitida')
  return trimmed
}

export function parseFaq(body: unknown): FaqInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  return {
    question: text(data.question, 300, 'La pregunta es obligatoria'),
    answer: text(data.answer, 4000, 'La respuesta es obligatoria'),
  }
}
