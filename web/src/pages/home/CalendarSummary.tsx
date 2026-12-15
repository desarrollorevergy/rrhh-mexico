import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, todayIso } from '../calendar/api.ts'
import { Agenda, AgendaEmpty, NextPaydayCard, useCalendarItems } from '../calendar/parts.tsx'
import { CARD, cx } from '../../ui/index.ts'

/** Días hacia delante que mira el inicio. */
const HORIZON_DAYS = 120
/** Fechas que caben en la lista del inicio; el resto, en /calendario. */
const UPCOMING_COUNT = 3

/** Inicio: franja del próximo pago de nómina y las siguientes fechas del calendario. */
export function CalendarSummary({ titleClass }: { titleClass: string }) {
  const [today] = useState(todayIso)
  const { items, error } = useCalendarItems(today, addDays(today, HORIZON_DAYS))
  const nextPayday = items?.find((item) => item.type === 'pago_nomina') ?? null
  // El pago ya va en la franja: la lista muestra las demás fechas.
  const upcoming = (items ?? []).filter((item) => item.key !== nextPayday?.key).slice(0, UPCOMING_COUNT)

  return (
    <section aria-labelledby="calendar-title" className="flex flex-col gap-3">
      <SummaryHeader id="calendar-title" title="Calendario" titleClass={titleClass} to="/calendario" link="Ver calendario" />
      <NextPaydayCard item={nextPayday} loading={items === null} compact />
      <div className={cx(CARD, 'flex-1 p-1.5')}>
        {items === null ? (
          <p className="px-2 py-3 text-sm text-muted">Cargando…</p>
        ) : error ? (
          <AgendaEmpty>No se pudo cargar el calendario.</AgendaEmpty>
        ) : upcoming.length === 0 ? (
          <AgendaEmpty>No hay más fechas próximas en el calendario.</AgendaEmpty>
        ) : (
          <Agenda items={upcoming} today={today} showRelative dense />
        )}
      </div>
    </section>
  )
}

/** Título de un bloque del inicio con el enlace a su página. */
export function SummaryHeader({ id, title, titleClass, to, link }: { id: string; title: string; titleClass: string; to: string; link: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 id={id} className={titleClass}>
        {title}
      </h2>
      <Link to={to} className="flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
        {link}
        <ArrowRight size={16} aria-hidden="true" />
      </Link>
    </div>
  )
}
