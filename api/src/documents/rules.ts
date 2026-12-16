import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Formatos y políticas de RRHH. Funciones puras: sin base de datos ni Express.
// Decisión del usuario (2026-12-15): los publica solo RRHH, los ven todos y son enlaces hasta tener Azure Blob.

export const DOCUMENT_TYPES = ['formato', 'politica'] as const
export type DocumentType = (typeof DOCUMENT_TYPES)[number]

export interface DocumentInput {
  type: DocumentType
  title: string
  description: string | null
  url: string
}

export class DocumentError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'DocumentError'
    this.status = status
  }
}

/** RRHH publica. El administrador actúa como RRHH, como en el resto de módulos. */
export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

function text(value: unknown, max: number, missing?: string): string | null {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new DocumentError(400, 'El texto no es válido')
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (!trimmed) {
    if (missing) throw new DocumentError(400, missing)
    return null
  }
  if (trimmed.length > max) throw new DocumentError(400, 'El texto supera la longitud máxima permitida')
  return trimmed
}

/** Enlace obligatorio y https:// completo (evita javascript: y similares). */
export function parseUrl(value: unknown): string {
  const link = text(value, 1000, 'El enlace es obligatorio')!
  let url: URL
  try {
    url = new URL(link)
  } catch {
    throw new DocumentError(400, 'El enlace no es válido')
  }
  if (url.protocol !== 'https:' || !url.hostname) throw new DocumentError(400, 'El enlace debe empezar por https://')
  return link
}

export function parseDocument(body: unknown): DocumentInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (!DOCUMENT_TYPES.includes(data.type as DocumentType)) throw new DocumentError(400, 'Elige si es un formato o una política')
  return {
    type: data.type as DocumentType,
    title: text(data.title, 150, 'El título es obligatorio')!,
    description: text(data.description, 500),
    url: parseUrl(data.url),
  }
}
