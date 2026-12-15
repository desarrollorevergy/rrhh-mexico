import { Banknote, CalendarClock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CARD, cx } from '../../ui/index.ts'
import { calendarApi, daysUntil, fromIso, fullDate, relativeDays, shortWeekday, TYPE_META, TYPE_ORDER, type CalendarItem } from './api.ts'

// Piezas del calendario que comparten la página /calendario y el inicio.

/** Carga las fechas de un rango. `reload` cambia para volver a pedirlas tras guardar. */
export function useCalendarItems(from: string, to: string, reload = 0) {
  const [state, setState] = useState<{ key: string; items: CalendarItem[] | null; error: string | null }>({
    key: '',
    items: null,
    error: null,
  })
  const key = `${from}|${to}|${reload}`

  useEffect(() => {
    let cancelled = false
    calendarApi
      .list(from, to)
      .then((items) => {
        if (!cancelled) setState({ key, items, error: null })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setState({ key, items: [], error: cause instanceof Error ? cause.message : 'No se pudo cargar el calendario' })
      })
    return () => {
      cancelled = true
    }
  }, [from, to, key])

  // Mientras llega el rango nuevo se siguen mostrando las fechas anteriores, sin parpadeo.
  return { items: state.items, error: state.error, loading: state.key !== key }
}

/** Punto de color del tipo de fecha. */
export function TypeDot({ type, className }: { type: CalendarItem['type']; className?: string }) {
  return <span aria-hidden="true" className={cx('inline-block size-2 shrink-0 rounded-full', TYPE_META[type].dot, className)} />
}

export function Legend({ className }: { className?: string }) {
  return (
    <ul className={cx('flex flex-wrap gap-x-4 gap-y-1 text-xs text-secondary', className)} aria-label="Leyenda">
      {TYPE_ORDER.map((type) => (
        <li key={type} className="flex items-center gap-1.5">
          <TypeDot type={type} />
          {TYPE_META[type].label}
        </li>
      ))}
    </ul>
  )
}

/**
 * Próximo pago de nómina, destacado con el degradado de marca. Sin pago publicado, una tarjeta
 * neutra que lo explica. `compact`: versión del inicio, que enlaza al calendario.
 */
export function NextPaydayCard({ item, loading, compact = false }: { item: CalendarItem | null; loading: boolean; compact?: boolean }) {
  if (loading) {
    return <div className={cx(CARD, 'h-36 animate-pulse bg-neutral-soft')} aria-busy="true" />
  }
  if (!item) {
    return (
      <div className={cx(CARD, 'flex items-start gap-3 p-5 text-sm')}>
        <Banknote size={22} aria-hidden="true" className="shrink-0 text-muted" />
        <div>
          <p className="font-semibold">Próximo pago de nómina</p>
          <p className="text-muted">Recursos Humanos aún no ha publicado la siguiente fecha de pago.</p>
        </div>
      </div>
    )
  }
  const days = daysUntil(item.date)
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-overline uppercase opacity-85">Próximo pago de nómina</p>
          <p className="mt-1 text-lg leading-snug font-bold">{item.title}</p>
          <p className="text-sm opacity-90">{fullDate(item.date)}</p>
        </div>
        <Banknote size={26} aria-hidden="true" className="shrink-0 opacity-80" />
      </div>
      <div className="mt-4 flex items-baseline gap-2 border-t border-white/25 pt-3">
        {days === 0 ? (
          <span className="text-2xl font-bold">Hoy</span>
        ) : (
          <>
            <span className="text-4xl leading-none font-bold tabular-nums">{days}</span>
            <span className="text-sm font-semibold">{days === 1 ? 'día para el pago' : 'días para el pago'}</span>
          </>
        )}
      </div>
      {item.description && !compact && <p className="mt-2 text-sm opacity-90">{item.description}</p>}
    </>
  )
  const classes = 'block rounded-card bg-brand-gradient p-5 text-white shadow-card'
  return compact ? (
    <Link to="/calendario" className={cx(classes, 'transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent')}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  )
}

/** Bloque de fecha de la agenda: día del mes grande y día de la semana. */
function DateBlock({ date, today }: { date: string; today: boolean }) {
  return (
    <span
      className={cx(
        'flex w-11 shrink-0 flex-col items-center rounded-control py-1 leading-none',
        today ? 'bg-accent text-on-primary' : 'bg-bg text-text',
      )}
    >
      <span className="text-lg font-bold tabular-nums">{fromIso(date).getDate()}</span>
      <span className={cx('mt-0.5 text-[0.6875rem] font-semibold uppercase', today ? 'opacity-90' : 'text-muted')}>{shortWeekday(date)}</span>
    </span>
  )
}

/**
 * Agenda: una fila por fecha. Con `onSelect`, las fechas de RRHH se pueden abrir (para editarlas);
 * `showRelative` añade «en 4 días» (inicio).
 */
export function Agenda({
  items,
  today,
  onSelect,
  showRelative = false,
}: {
  items: CalendarItem[]
  today: string
  onSelect?: (item: CalendarItem) => void
  showRelative?: boolean
}) {
  return (
    <ul className="flex flex-col divide-y divide-border">
      {items.map((item) => {
        const meta = TYPE_META[item.type]
        const editable = onSelect && item.eventId !== null
        const content = (
          <>
            <DateBlock date={item.date} today={item.date === today} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className={cx('rounded-full px-2 py-px text-[0.6875rem] font-semibold', meta.chip)}>{meta.label}</span>
                {showRelative && <span className="text-xs text-muted">{relativeDays(item.date, today)}</span>}
              </span>
              <span className="mt-0.5 block text-sm leading-snug font-semibold text-text">{item.title}</span>
              {item.description && <span className="block text-xs text-muted">{item.description}</span>}
            </span>
          </>
        )
        return (
          <li key={item.key}>
            {editable ? (
              <button
                type="button"
                onClick={() => onSelect(item)}
                title="Editar fecha"
                className="flex w-full cursor-pointer items-start gap-3 rounded-control px-2 py-2.5 text-left hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
              >
                {content}
              </button>
            ) : (
              <div className="flex items-start gap-3 px-2 py-2.5">{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Aviso vacío de la agenda. */
export function AgendaEmpty({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 px-2 py-4 text-sm text-muted">
      <CalendarClock size={18} aria-hidden="true" className="shrink-0" />
      {children}
    </p>
  )
}
