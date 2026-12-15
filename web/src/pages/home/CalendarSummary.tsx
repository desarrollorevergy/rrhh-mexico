import { ArrowRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { addDays, todayIso } from '../calendar/api.ts'
import { Agenda, AgendaEmpty, NextPaydayCard, useCalendarItems } from '../calendar/parts.tsx'
import { CARD, cx } from '../../ui/index.ts'

/** Días hacia delante que mira el inicio. */
const HORIZON_DAYS = 120
/** Fechas que caben en la lista del inicio; el resto, en /calendario. */
const UPCOMING_COUNT = 4

/** Inicio: próximo pago de nómina destacado y las siguientes fechas del calendario. */
export function CalendarSummary({ titleClass }: { titleClass: string }) {
  const [today] = useState(todayIso)
  const { items, error } = useCalendarItems(today, addDays(today, HORIZON_DAYS))
  const nextPayday = items?.find((item) => item.type === 'pago_nomina') ?? null
  const upcoming = (items ?? []).slice(0, UPCOMING_COUNT)

  return (
    <section aria-labelledby="calendar-title" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="calendar-title" className={titleClass}>
          Calendario
        </h2>
        <Link to="/calendario" className="flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
          Ver calendario
          <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
        <NextPaydayCard item={nextPayday} loading={items === null} compact />
        <div className={cx(CARD, 'p-2 sm:p-3')}>
          <h3 className="px-2 pt-1 text-xs font-semibold text-secondary">Próximas fechas</h3>
          {items === null ? (
            <p className="px-2 py-4 text-sm text-muted">Cargando…</p>
          ) : error ? (
            <AgendaEmpty>No se pudo cargar el calendario.</AgendaEmpty>
          ) : upcoming.length === 0 ? (
            <AgendaEmpty>No hay fechas próximas en el calendario.</AgendaEmpty>
          ) : (
            <Agenda items={upcoming} today={today} showRelative />
          )}
        </div>
      </div>
    </section>
  )
}
