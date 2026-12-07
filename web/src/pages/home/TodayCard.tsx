import { Clock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/authContext.ts'
import { formatTime, timesheetApi, type TodayView } from '../timesheet/api.ts'
import { cacheToday, hasUsedTimesheet, localToday } from '../timesheet/offline.ts'
import { buttonClasses, CARD, cx } from '../../ui/index.ts'

/**
 * «Hoy» en el inicio: cómo va el fichaje del día y el botón para fichar, sin tener que entrar al módulo.
 * El fichaje se hace en el Parte de Horas (allí se eligen analítica, tipo de jornada y dieta).
 * Primero muestra lo guardado en el dispositivo y después lo confirma con el servidor.
 */
export function TodayCard() {
  const { email } = useAuth()
  const [used] = useState(() => hasUsedTimesheet(email))
  const [today, setToday] = useState<TodayView | null>(() => (used ? localToday(email) : null))

  useEffect(() => {
    if (!used) return
    let cancelled = false
    timesheetApi.today().then(
      (view) => {
        if (cancelled) return
        cacheToday(email, view)
        setToday(view)
      },
      // Sin red o con un error se queda lo del dispositivo; el módulo lo explica al entrar.
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [used, email])

  const entry = today?.entry ?? null
  const state = !entry ? 'pending' : entry.clockOut ? 'done' : 'open'

  const text =
    state === 'pending'
      ? { title: 'Aún no has fichado hoy', detail: 'Registra tu entrada al empezar la jornada.' }
      : state === 'open'
        ? {
            title: `Jornada en curso desde las ${formatTime(entry!.clockIn)}`,
            detail: [today?.isYesterday ? 'Entrada de ayer' : null, entry!.projectCode].filter(Boolean).join(' · '),
          }
        : { title: `Jornada registrada: ${formatTime(entry!.clockIn)} – ${formatTime(entry!.clockOut!)}`, detail: entry!.projectCode }

  return (
    <section aria-label="Fichaje de hoy" className={cx(CARD, 'flex flex-wrap items-center gap-4 p-4 sm:p-5')}>
      <span
        aria-hidden="true"
        className={cx(
          'flex size-11 shrink-0 items-center justify-center rounded-full',
          state === 'open' ? 'bg-success-soft text-success-ink' : 'bg-accent-soft text-accent',
        )}
      >
        <Clock size={22} />
      </span>
      <div className="min-w-[12rem] flex-1">
        <p className="font-semibold text-text">{text.title}</p>
        {text.detail && <p className="text-sm text-muted">{text.detail}</p>}
      </div>
      {state === 'done' ? (
        <Link to="/parte-horas/semana" className={buttonClasses({ variant: 'secondary' })}>
          Ver mi semana
        </Link>
      ) : (
        <Link to="/parte-horas" className={cx(buttonClasses({ variant: state === 'pending' ? 'success' : 'primary' }), 'max-sm:w-full')}>
          {state === 'pending' ? 'Fichar entrada' : 'Fichar salida'}
        </Link>
      )}
    </section>
  )
}
