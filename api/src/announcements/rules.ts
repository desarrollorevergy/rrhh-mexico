import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'
import { isIsoDate } from '../calendar/rules.js'

// Comunicados y avisos de RRHH. Funciones puras: sin base de datos ni Express.
// Decisión del usuario (2026-12-15): los publica solo RRHH y los ven todos.

export const CATEGORIES = ['aviso', 'noticia'] as const
export type Category = (typeof CATEGORIES)[number]

export interface AnnouncementInput {
  title: string
  category: Category
  body: string
  linkUrl: string | null
  isPinned: boolean
  /** Último día visible (AAAA-MM-DD); null = sin fecha de fin. */
  visibleUntil: string | null
}

export class AnnouncementError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'AnnouncementError'
    this.status = status
  }
}

/** RRHH publica. El administrador actúa como RRHH, como en el resto de módulos. */
export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

function text(value: unknown, max: number, missing?: string): string | null {
  if (value !== undefined && value !== null && typeof value !== 'string') throw new AnnouncementError(400, 'El texto no es válido')
  const trimmed = typeof value === 'string' ? value.trim() : ''
  if (!trimmed) {
    if (missing) throw new AnnouncementError(400, missing)
    return null
  }
  if (trimmed.length > max) throw new AnnouncementError(400, 'El texto supera la longitud máxima permitida')
  return trimmed
}

/** Enlace opcional; si lo hay, https:// completo (evita javascript: y similares). */
export function parseLink(value: unknown): string | null {
  const link = text(value, 1000)
  if (link === null) return null
  let url: URL
  try {
    url = new URL(link)
  } catch {
    throw new AnnouncementError(400, 'El enlace no es válido')
  }
  if (url.protocol !== 'https:' || !url.hostname) throw new AnnouncementError(400, 'El enlace debe empezar por https://')
  return link
}

export function parseAnnouncement(body: unknown): AnnouncementInput {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (!CATEGORIES.includes(data.category as Category)) throw new AnnouncementError(400, 'Elige si es un aviso o una noticia')
  let visibleUntil: string | null = null
  if (data.visibleUntil !== undefined && data.visibleUntil !== null && data.visibleUntil !== '') {
    if (!isIsoDate(data.visibleUntil)) throw new AnnouncementError(400, 'La fecha de fin no es válida')
    visibleUntil = data.visibleUntil
  }
  return {
    title: text(data.title, 150, 'El título es obligatorio')!,
    category: data.category as Category,
    body: text(data.body, 4000, 'El texto del comunicado es obligatorio')!,
    linkUrl: parseLink(data.linkUrl),
    isPinned: data.isPinned === true,
    visibleUntil,
  }
}

/** Día de hoy del dispositivo (?today=AAAA-MM-DD); sin él, el del servidor en UTC. */
export function parseToday(value: unknown): string {
  if (value === undefined || value === '') return new Date().toISOString().slice(0, 10)
  if (!isIsoDate(value)) throw new AnnouncementError(400, 'La fecha de hoy no es válida')
  return value
}
