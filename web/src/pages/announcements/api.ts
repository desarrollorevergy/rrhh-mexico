import { apiDelete, apiGet, apiPost, apiPut } from '../../api/client.ts'
import type { Tone } from '../../ui/index.ts'
import { daysUntil, todayIso } from '../calendar/api.ts'

// Comunicados y avisos de RRHH: los publica RRHH y los ven todos (decisión del usuario, 2026-12-15).

export type Category = 'aviso' | 'noticia'

export interface Announcement {
  id: number
  title: string
  category: Category
  body: string
  linkUrl: string | null
  isPinned: boolean
  /** Último día visible (AAAA-MM-DD); null = sin fecha de fin. */
  visibleUntil: string | null
  isActive: boolean
  publishedAt: string
  updatedAt: string
}

export interface AnnouncementInput {
  title: string
  category: Category
  body: string
  linkUrl: string
  isPinned: boolean
  visibleUntil: string
}

export const announcementsApi = {
  /** `all`: RRHH ve también los retirados y los vencidos. */
  list: (all = false) => apiGet<Announcement[]>(`/api/announcements?today=${todayIso()}${all ? '&all=1' : ''}`),
  get: (id: number) => apiGet<Announcement>(`/api/announcements/${id}?today=${todayIso()}`),
  create: (body: AnnouncementInput) => apiPost<Announcement>('/api/announcements', body),
  update: (id: number, body: AnnouncementInput) => apiPut<Announcement>(`/api/announcements/${id}`, body),
  setActive: (id: number, active: boolean) => apiPost<Announcement>(`/api/announcements/${id}/active`, { active }),
  remove: (id: number) => apiDelete<{ outcome: 'deleted' }>(`/api/announcements/${id}`),
}

/** `band`: fondo de la cabecera de color de la tarjeta (texto blanco encima); `dot`: marca del inicio. */
export const CATEGORY_META: Record<Category, { label: string; plural: string; tone: Tone; band: string }> = {
  aviso: { label: 'Aviso', plural: 'Avisos', tone: 'warning', band: 'bg-brand-green-deep' },
  noticia: { label: 'Noticia', plural: 'Noticias', tone: 'info', band: 'bg-brand-blue' },
}

/** «15 dic 2026». */
export function shortDate(moment: string): string {
  return new Date(moment).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '')
}

export const CATEGORY_OPTIONS: readonly { value: Category; label: string }[] = [
  { value: 'aviso', label: 'Aviso' },
  { value: 'noticia', label: 'Noticia' },
]

/** Días en que un comunicado se marca «Nuevo». */
const NEW_DAYS = 7

/** Día local (AAAA-MM-DD) de un momento guardado en UTC. */
function localDay(moment: string): string {
  const date = new Date(moment)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

export function isNew(item: Pick<Announcement, 'publishedAt'>): boolean {
  return -daysUntil(localDay(item.publishedAt)) < NEW_DAYS
}

/** «Hoy», «Ayer», «15 dic 2026». */
export function publishedLabel(moment: string): string {
  const ago = -daysUntil(localDay(moment))
  if (ago === 0) return 'Hoy'
  if (ago === 1) return 'Ayer'
  return new Date(moment).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Situación para RRHH: vigente, retirado o vencido (ya pasó su último día). */
export type Visibility = 'vigente' | 'retirado' | 'vencido'

export function visibilityOf(item: Pick<Announcement, 'isActive' | 'visibleUntil'>, today = todayIso()): Visibility {
  if (!item.isActive) return 'retirado'
  if (item.visibleUntil !== null && item.visibleUntil < today) return 'vencido'
  return 'vigente'
}

export const VISIBILITY_META: Record<Visibility, { label: string; tone: Tone }> = {
  vigente: { label: 'Publicado', tone: 'success' },
  retirado: { label: 'Retirado', tone: 'neutral' },
  vencido: { label: 'Vencido', tone: 'neutral' },
}
