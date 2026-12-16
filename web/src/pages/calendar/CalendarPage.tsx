import { ChevronLeft, ChevronRight, Plus, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Alert, Button, CARD, cx, Page, PageHeader } from '../../ui/index.ts'
import {
  addDays,
  byDate,
  fromIso,
  longDate,
  monthGrid,
  monthLabel,
  todayIso,
  TYPE_META,
  type CalendarItem,
} from './api.ts'
import { EventDialog } from './EventDialog.tsx'
import { Agenda, AgendaEmpty, Legend, NextPaydayCard, TypeDot, useCalendarItems } from './parts.tsx'

const WEEKDAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
/** Días hacia delante en los que se busca el próximo pago de nómina. */
const PAYDAY_HORIZON = 120
/** Etiquetas que caben en una casilla de escritorio; el resto se resume en «+N». */
const CELL_CHIPS = 2

type DialogState = { mode: 'new'; date?: string } | { mode: 'edit'; item: CalendarItem } | null

/**
 * Calendario de RRHH: mes con las fechas (pago de nómina, corte de incidencias, festivos y eventos)
 * y, al lado, el próximo pago y la agenda del mes o del día elegido. Lo ven todos; RRHH añade y
 * edita fechas (los festivos, en Configuración → Festivos).
 */
export default function CalendarPage() {
  const user = useAuth()
  const canEdit = hasRole(user.roles, 'rrhh')
  const [today] = useState(todayIso)
  const [cursor, setCursor] = useState(() => ({ year: fromIso(today).getFullYear(), month: fromIso(today).getMonth() }))
  const [selected, setSelected] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState>(null)
  const [reload, setReload] = useState(0)

  const days = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor])
  const month = useCalendarItems(days[0]!, days[days.length - 1]!, reload)
  const upcoming = useCalendarItems(today, addDays(today, PAYDAY_HORIZON), reload)
  const nextPayday = upcoming.items?.find((item) => item.type === 'pago_nomina') ?? null

  const itemsByDate = useMemo(() => byDate(month.items ?? []), [month.items])
  const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`
  const monthItems = (month.items ?? []).filter((item) => item.date.startsWith(monthPrefix))
  const agendaItems = selected ? (itemsByDate.get(selected) ?? []) : monthItems

  const go = (delta: number) => {
    setSelected(null)
    setCursor(({ year, month: current }) => {
      const date = new Date(year, current + delta, 1)
      return { year: date.getFullYear(), month: date.getMonth() }
    })
  }
  const goToday = () => {
    setCursor({ year: fromIso(today).getFullYear(), month: fromIso(today).getMonth() })
    setSelected(today)
  }

  const pickDay = (date: string) => {
    // Un día de otro mes lleva a ese mes.
    const target = fromIso(date)
    if (target.getMonth() !== cursor.month) setCursor({ year: target.getFullYear(), month: target.getMonth() })
    setSelected((current) => (current === date ? null : date))
  }

  const saved = (date: string) => {
    setDialog(null)
    setReload((value) => value + 1)
    const target = fromIso(date)
    setCursor({ year: target.getFullYear(), month: target.getMonth() })
    setSelected(date)
  }

  return (
    <Page>
      <PageHeader
        eyebrow="CALENDARIO"
        title="Calendario"
        subtitle="Pagos de nómina, cortes de incidencias, festivos y fechas importantes de Recursos Humanos."
        actions={
          canEdit && (
            <Button onClick={() => setDialog({ mode: 'new', date: selected ?? undefined })}>
              <Plus size={18} aria-hidden="true" />
              Añadir fecha
            </Button>
          )
        }
      />

      {month.error && <Alert tone="danger">{month.error}</Alert>}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {/* Mes */}
        <section aria-labelledby="month-title" className={cx(CARD, 'flex flex-col gap-3 p-3 sm:p-5')}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="month-title" className="text-lg font-bold" aria-live="polite">
              {monthLabel(cursor.year, cursor.month)}
            </h2>
            <div className="flex items-center gap-1">
              <Button variant="secondary" size="sm" onClick={goToday}>
                Hoy
              </Button>
              <Button variant="ghost" size="sm" square onClick={() => go(-1)} aria-label="Mes anterior" title="Mes anterior">
                <ChevronLeft size={18} aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="sm" square onClick={() => go(1)} aria-label="Mes siguiente" title="Mes siguiente">
                <ChevronRight size={18} aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className={cx('transition-opacity', month.loading && month.items && 'opacity-60')}>
            <div className="grid grid-cols-7 gap-1 pb-1 text-center text-[0.6875rem] font-semibold text-muted uppercase" aria-hidden="true">
              {WEEKDAYS.map((day) => (
                <span key={day}>
                  <span className="sm:hidden">{day.charAt(0)}</span>
                  <span className="hidden sm:inline">{day}</span>
                </span>
              ))}
            </div>
            <ol className="grid grid-cols-7 gap-1">
              {days.map((date) => (
                <DayCell
                  key={date}
                  date={date}
                  items={itemsByDate.get(date) ?? []}
                  outside={fromIso(date).getMonth() !== cursor.month}
                  isToday={date === today}
                  isSelected={date === selected}
                  onPick={() => pickDay(date)}
                />
              ))}
            </ol>
          </div>
          <Legend className="border-t border-border pt-3" />
        </section>

        {/* Próximo pago y agenda */}
        <div className="flex flex-col gap-4">
          <NextPaydayCard item={nextPayday} loading={upcoming.items === null} />
          <section aria-labelledby="agenda-title" className={cx(CARD, 'flex flex-col gap-1 p-3 sm:p-4')}>
            <div className="flex items-center justify-between gap-2 px-2">
              <h2 id="agenda-title" className="text-overline text-secondary uppercase">
                {selected ? longDate(selected) : `Fechas de ${monthLabel(cursor.year, cursor.month).split(' de ')[0]!.toLowerCase()}`}
              </h2>
              {selected && (
                <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
                  <X size={14} aria-hidden="true" />
                  Ver todo el mes
                </Button>
              )}
            </div>
            {month.items === null ? (
              <p className="px-2 py-4 text-sm text-muted">Cargando…</p>
            ) : agendaItems.length === 0 ? (
              <AgendaEmpty>{selected ? 'No hay fechas este día.' : 'No hay fechas registradas este mes.'}</AgendaEmpty>
            ) : (
              <Agenda items={agendaItems} today={today} onSelect={canEdit ? (item) => setDialog({ mode: 'edit', item }) : undefined} />
            )}
            {canEdit && selected && (
              <div className="px-2 pt-1">
                <Button variant="secondary" size="sm" onClick={() => setDialog({ mode: 'new', date: selected })}>
                  <Plus size={16} aria-hidden="true" />
                  Añadir fecha este día
                </Button>
              </div>
            )}
            {canEdit && (
              <p className="px-2 pt-2 text-xs text-muted">Los festivos se mantienen en Configuración → Festivos.</p>
            )}
          </section>
        </div>
      </div>

      {dialog && (
        <EventDialog
          item={dialog.mode === 'edit' ? dialog.item : undefined}
          initialDate={dialog.mode === 'new' ? dialog.date : undefined}
          onClose={() => setDialog(null)}
          onSaved={saved}
        />
      )}
    </Page>
  )
}

/**
 * Casilla de un día. En escritorio muestra hasta dos etiquetas; en móvil, puntos de color.
 * Es un botón: elige el día y la agenda muestra sus fechas.
 */
function DayCell({
  date,
  items,
  outside,
  isToday,
  isSelected,
  onPick,
}: {
  date: string
  items: CalendarItem[]
  outside: boolean
  isToday: boolean
  isSelected: boolean
  onPick: () => void
}) {
  const holiday = items.some((item) => item.type === 'festivo')
  const label = `${longDate(date)}${items.length ? `: ${items.map((item) => `${TYPE_META[item.type].label}, ${item.title}`).join('; ')}` : ''}`
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        aria-label={label}
        aria-pressed={isSelected}
        className={cx(
          'flex h-full min-h-12 w-full cursor-pointer flex-col items-stretch gap-1 rounded-control border p-1 text-left transition-colors sm:min-h-24 sm:p-1.5',
          'focus-visible:outline-2 focus-visible:outline-accent',
          isSelected ? 'border-accent bg-accent-soft' : 'border-transparent hover:border-border hover:bg-bg',
          holiday && !isSelected && 'bg-accent-soft/60',
          outside && 'opacity-45',
        )}
      >
        <span
          className={cx(
            'flex size-6 items-center justify-center self-center rounded-full text-xs font-semibold tabular-nums sm:self-start',
            isToday ? 'bg-accent text-on-primary' : 'text-text',
          )}
        >
          {fromIso(date).getDate()}
        </span>
        {items.length > 0 && (
          <>
            {/* Móvil: puntos */}
            <span className="flex flex-wrap justify-center gap-0.5 sm:hidden" aria-hidden="true">
              {items.slice(0, 3).map((item) => (
                <TypeDot key={item.key} type={item.type} className="size-1.5" />
              ))}
            </span>
            {/* Escritorio: etiquetas */}
            <span className="hidden flex-col gap-0.5 sm:flex" aria-hidden="true">
              {items.slice(0, CELL_CHIPS).map((item) => (
                <span key={item.key} className={cx('truncate rounded-tag px-1.5 py-px text-[0.6875rem] font-semibold', TYPE_META[item.type].chip)}>
                  {item.title}
                </span>
              ))}
              {items.length > CELL_CHIPS && <span className="px-1.5 text-[0.6875rem] font-semibold text-muted">+{items.length - CELL_CHIPS} más</span>}
            </span>
          </>
        )}
      </button>
    </li>
  )
}
