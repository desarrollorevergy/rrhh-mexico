import { ArrowRight, Building2, CalendarDays, Pin } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Badge, CARD, cx } from '../../ui/index.ts'
import { CATEGORY_META, isNew, publishedLabel, shortDate, VISIBILITY_META, visibilityOf, type Announcement } from './api.ts'

// Piezas de comunicados que comparten la lista, el detalle y el inicio.

/** Quien publica: por ahora siempre Recursos Humanos (decisión del usuario, 2026-12-15). */
export const ISSUER = 'Recursos Humanos'

/** Etiquetas de un comunicado: categoría, fijado, nuevo y, para RRHH, si no está publicado. */
export function AnnouncementBadges({ item, showVisibility = false }: { item: Announcement; showVisibility?: boolean }) {
  const visibility = visibilityOf(item)
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge tone={CATEGORY_META[item.category].tone}>{CATEGORY_META[item.category].label}</Badge>
      {item.isPinned && (
        <Badge tone="accent">
          <Pin size={12} aria-hidden="true" />
          Fijado
        </Badge>
      )}
      {isNew(item) && visibility === 'vigente' && <Badge tone="success">Nuevo</Badge>}
      {showVisibility && visibility !== 'vigente' && <Badge tone={VISIBILITY_META[visibility].tone}>{VISIBILITY_META[visibility].label}</Badge>}
    </span>
  )
}

/** Etiqueta sobre la cabecera de color: texto blanco sobre blanco translúcido (o blanca, si destaca). */
function BandChip({ children, strong = false }: { children: ReactNode; strong?: boolean }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[0.6875rem] font-bold tracking-wide',
        strong ? 'bg-white text-text' : 'bg-white/20 text-white',
      )}
    >
      {children}
    </span>
  )
}

/**
 * Tarjeta de un comunicado en la lista: cabecera con el color de su categoría (tipo, fijado, nuevo,
 * fecha y quién lo publica) y, debajo, el título, las primeras líneas y «Leer comunicado».
 */
export function AnnouncementCard({ item, showVisibility = false }: { item: Announcement; showVisibility?: boolean }) {
  const { pathname } = useLocation()
  const visibility = visibilityOf(item)
  const meta = CATEGORY_META[item.category]
  return (
    <Link
      to={`/comunicados/${item.id}`}
      state={{ from: pathname }}
      className={cx(
        CARD,
        'group flex h-full flex-col overflow-hidden transition-[box-shadow,transform] hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        visibility !== 'vigente' && 'opacity-70',
      )}
    >
      <div className={cx(meta.band, 'flex min-h-28 flex-col justify-between gap-4 p-4 text-white')}>
        <div className="flex items-start justify-between gap-2">
          <span className="flex flex-wrap items-center gap-1.5">
            <BandChip>{meta.label.toUpperCase()}</BandChip>
            {item.isPinned && (
              <BandChip>
                <Pin size={11} aria-hidden="true" />
                FIJADO
              </BandChip>
            )}
            {isNew(item) && visibility === 'vigente' && <BandChip strong>NUEVO</BandChip>}
            {showVisibility && visibility !== 'vigente' && <BandChip strong>{VISIBILITY_META[visibility].label.toUpperCase()}</BandChip>}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-black/15 px-2.5 py-0.5 text-[0.6875rem] font-semibold">
            <CalendarDays size={12} aria-hidden="true" />
            {shortDate(item.publishedAt)}
          </span>
        </div>
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Building2 size={15} aria-hidden="true" />
          {ISSUER}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4 min-[700px]:p-5">
        <h3 className="line-clamp-2 text-base leading-snug font-bold text-text group-hover:text-accent">{item.title}</h3>
        <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-secondary">{item.body}</p>
        <div className="mt-auto pt-4">
          <span className="flex items-center gap-1 border-t border-border pt-3 text-sm font-semibold text-accent">
            Leer comunicado
            <ArrowRight size={16} aria-hidden="true" className="transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  )
}

/** Fila compacta del inicio: barra del color de la categoría, título y tipo · fecha. */
export function AnnouncementRow({ item }: { item: Announcement }) {
  const meta = CATEGORY_META[item.category]
  return (
    <Link
      to={`/comunicados/${item.id}`}
      state={{ from: '/' }}
      className="group flex items-stretch gap-3 rounded-control px-2 py-2 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
    >
      <span aria-hidden="true" className={cx(meta.band, 'w-1 shrink-0 rounded-full')} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          {item.isPinned && <Pin size={12} aria-label="Fijado" className="shrink-0 text-accent" />}
          <span className="truncate text-sm leading-snug font-semibold text-text group-hover:text-accent">{item.title}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
          {meta.label} · {publishedLabel(item.publishedAt)}
          {isNew(item) && <span className="rounded-full bg-success-soft px-1.5 text-[0.625rem] font-bold text-success-ink">NUEVO</span>}
        </span>
      </span>
    </Link>
  )
}
