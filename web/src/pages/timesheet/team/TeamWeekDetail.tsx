import { ArrowLeft, Pencil } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CorrectEntryDialog } from '../CorrectEntryDialog.tsx'
import {
  addDaysKey,
  formatMinutes,
  formatTime,
  isShiftInProgress,
  offlineLabel,
  parseDateKey,
  STATUS_LABELS,
  STATUS_TONES,
  teamApi,
  weekLabel,
  type TeamWeekDetail as Detail,
  type WeekDay,
} from '../api.ts'
import { RejectDialog } from './RejectDialog.tsx'
import { WeekHistory } from './WeekHistory.tsx'
import { Badge, Button } from '../../../ui/index.ts'

interface Props {
  week: Detail
  /** Se llama con la semana ya actualizada tras aprobar o rechazar. */
  onChange?: (week: Detail) => void
  onBack: () => void
  /** Solo consulta (panel de RRHH): sin aprobar, rechazar, corregir ni historial. */
  readOnly?: boolean
  backLabel?: string
  /** Siguiente semana pendiente del equipo, cuando esta ya está decidida. */
  next?: { label: string; open: () => void }
}

const dayLabel = (date: string) =>
  parseDateKey(date).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Ha ocurrido un error'
}

function Kpi({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`min-w-20 rounded-control px-3 py-1.5 text-center ${strong ? 'bg-accent-soft-strong' : 'bg-bg'}`}>
      <span className="block text-xs font-semibold text-muted">{label}</span>
      <strong className={`tabular-nums ${strong ? 'text-accent' : 'text-text'}`}>{value}</strong>
    </div>
  )
}

// Revisión semanal de un colaborador: detalle día por día, aprobar o rechazar.
// RRHH usa la misma pantalla en solo lectura.
export function TeamWeekDetail({ week, onChange, onBack, readOnly = false, backLabel = 'Volver al consolidado', next }: Props) {
  const [decided, setDecided] = useState(false)
  // Al abrir una semana (también la «siguiente») se empieza por arriba, no donde se quedó la anterior.
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => {
    top.current?.scrollIntoView({ block: 'start' })
  }, [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState(false)
  const [correcting, setCorrecting] = useState<WeekDay | null>(null)
  // Cambia con cada acción para que el historial se vuelva a cargar.
  const [historyVersion, setHistoryVersion] = useState(0)

  const byDate = new Map(week.days.map((day) => [day.workDate, day]))
  const dates = Array.from({ length: 7 }, (_, index) => addDaysKey(week.weekStart, index))
  const canDecide = !readOnly && week.days.length > 0 && week.status !== 'approved'

  const run = async (action: () => Promise<Detail>) => {
    setSaving(true)
    setError(null)
    try {
      const updated = await action()
      onChange?.(updated)
      if (updated.status !== week.status) setDecided(true)
      setRejecting(false)
      setCorrecting(null)
      setHistoryVersion((version) => version + 1)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div ref={top} className="mx-auto max-w-page px-3 py-4 text-text min-[700px]:px-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-3 flex cursor-pointer items-center gap-1.5 text-sm font-semibold text-accent hover:underline"
      >
        <ArrowLeft size={16} aria-hidden="true" /> {backLabel}
      </button>

      <section className="rounded-card border border-border bg-surface p-4 shadow-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">{week.employeeName}</h1>
            <p className="text-sm text-muted">
              {week.departmentName ? `${week.departmentName} · ` : ''}
              {weekLabel(week.weekStart)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {week.status && (
              <Badge tone={STATUS_TONES[week.status]}>
                {week.corrected ? 'Corregida' : STATUS_LABELS[week.status]}
              </Badge>
            )}
            {canDecide && (
              <>
                {/* Mismos botones que el resto de aprobaciones: rechazar en rojo con borde y aprobar en el color de acción. */}
                <Button
                  variant="danger-outline"
                  disabled={saving}
                  onClick={() => {
                    setError(null)
                    setRejecting(true)
                  }}
                >
                  Rechazar
                </Button>
                <Button loading={saving && !rejecting} disabled={saving} onClick={() => void run(() => teamApi.approve(week.employeeId, week.weekStart))}>
                  Aprobar semana
                </Button>
              </>
            )}
          </div>
        </div>

        {decided && week.status !== 'pending' && (
          <div role="status" className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-control bg-accent-soft-strong px-3 py-2 text-sm">
            <span className="font-semibold text-text">
              {week.status === 'approved' ? 'Semana aprobada. Ya está disponible para RRHH.' : 'Semana rechazada. Volvió al colaborador para corregirla.'}
            </span>
            {next ? (
              <Button size="sm" onClick={next.open}>
                Siguiente: {next.label} ›
              </Button>
            ) : (
              <span className="text-muted">No quedan semanas pendientes con este filtro.</span>
            )}
          </div>
        )}

        {week.corrected && (
          <p className="mt-3 rounded-control bg-accent-soft-strong px-3 py-2 text-sm">
            <strong>Corrección enviada.</strong>
            {week.correctionNote && ` ${week.correctionNote}`}
          </p>
        )}

        {error && !rejecting && !correcting && (
          <p role="alert" className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger-ink">
            {error}
          </p>
        )}

        <div className="mt-3 flex flex-wrap gap-1.5">
          <Kpi label="Normal" value={formatMinutes(week.totals.normal)} />
          <Kpi label="Extra" value={formatMinutes(week.totals.extra)} />
          <Kpi label="Domingo" value={formatMinutes(week.totals.sunday)} />
          <Kpi label="Festivo" value={formatMinutes(week.totals.holiday)} />
          <Kpi label="Dietas" value={String(week.totals.perDiems)} />
          <Kpi label="Total" value={formatMinutes(week.totals.total)} strong />
        </div>
      </section>

      <h2 className="mt-5 mb-2 font-bold">Jornadas de la semana</h2>
      <div className="overflow-x-auto rounded-card border border-border bg-surface">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-border text-xs text-muted">
            <tr>
              <th className="px-3 py-2 font-semibold">Día</th>
              <th className="px-3 py-2 font-semibold">Analítica</th>
              <th className="px-3 py-2 font-semibold">Tipo</th>
              <th className="px-3 py-2 font-semibold">Horario</th>
              <th className="px-3 py-2 text-right font-semibold">Normal</th>
              <th className="px-3 py-2 text-right font-semibold">Extra</th>
              <th className="px-3 py-2 text-right font-semibold">Total</th>
              <th className="px-3 py-2 font-semibold">Detalles</th>
              {!readOnly && <th className="px-3 py-2" aria-label="Acciones" />}
            </tr>
          </thead>
          <tbody>
            {dates.map((date) => {
              const day = byDate.get(date)
              if (!day) {
                return (
                  <tr key={date} className="border-b border-border text-faint last:border-0">
                    <td className="px-3 py-2 first-letter:uppercase">{dayLabel(date)}</td>
                    <td colSpan={readOnly ? 7 : 8} className="px-3 py-2">Sin registro</td>
                  </tr>
                )
              }
              return (
                <tr key={date} className={`border-b border-border align-top last:border-0 ${day.status === 'rejected' ? 'bg-danger-subtle' : ''}`}>
                  <td className="px-3 py-2 font-semibold whitespace-nowrap first-letter:uppercase">{dayLabel(date)}</td>
                  <td className="px-3 py-2">
                    <div>{day.projectCode}</div>
                    {day.projectName && <div className="text-xs text-muted">{day.projectName}</div>}
                  </td>
                  <td className="px-3 py-2">{day.shiftType === 'activa' ? 'Activa' : 'Inactiva'}</td>
                  <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                    {formatTime(day.clockIn)} –{' '}
                    {day.clockOut ? (
                      formatTime(day.clockOut)
                    ) : isShiftInProgress(day.workDate) ? (
                      'En curso'
                    ) : (
                      <span className="font-semibold text-warning-ink">Sin salida</span>
                    )}
                    {!day.complete && <Badge tone="warning" className="ml-1.5">En curso</Badge>}
                    {day.hoursEdited && (
                      <span className="ml-1.5 text-xs text-muted" title="Horario corregido a mano (ver historial)">editado</span>
                    )}
                    {offlineLabel(day) && (
                      <Badge tone="warning" className="ml-1.5" title="La hora la puso el dispositivo, no el servidor">
                        {offlineLabel(day)}
                      </Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMinutes(day.normal)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatMinutes(day.extra)}</td>
                  <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatMinutes(day.total)}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {day.kind === 'holiday' && <Badge tone="accent">Festivo</Badge>}
                      {day.kind === 'sunday' && <Badge tone="accent">Domingo</Badge>}
                      {day.perDiem && <Badge tone="success">Dieta</Badge>}
                      {day.status === 'rejected' && <Badge tone="danger">Rechazado</Badge>}
                      {day.correctionSentAt && <Badge tone="accent">Corregido</Badge>}
                    </div>
                    {day.rejectReason && <p className="mt-1 text-xs text-danger-ink">{day.rejectReason}</p>}
                    {day.comment && <p className="mt-1 text-xs text-muted">«{day.comment}»</p>}
                  </td>
                  {!readOnly && (
                  <td className="px-2 py-1.5 text-right">
                    <button
                      type="button"
                      title={day.status === 'approved' ? 'Corregir jornada (vuelve a pendiente)' : 'Corregir jornada'}
                      aria-label={`Corregir la jornada del ${dayLabel(date)}`}
                      disabled={saving}
                      onClick={() => {
                        setError(null)
                        setCorrecting(day)
                      }}
                      className="cursor-pointer rounded-control p-2 text-secondary hover:bg-accent-soft-strong disabled:opacity-50"
                    >
                      <Pencil size={16} />
                    </button>
                  </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {!readOnly && <WeekHistory key={historyVersion} employeeId={week.employeeId} weekStart={week.weekStart} />}

      {correcting && (
        <CorrectEntryDialog
          day={correcting}
          // Regla confirmada el 2026-11-13: corregir un día aprobado lo devuelve a pendiente.
          notice={
            correcting.status === 'approved'
              ? { tone: 'warning', text: 'Este día ya está aprobado. Al guardar la corrección vuelve a pendiente y la semana tendrá que aprobarse de nuevo.' }
              : null
          }
          saving={saving}
          error={error}
          onClose={() => setCorrecting(null)}
          onSave={(changes) => void run(() => teamApi.correct(correcting.id, changes))}
        />
      )}

      {rejecting && (
        <RejectDialog
          days={week.days}
          saving={saving}
          error={error}
          onClose={() => setRejecting(false)}
          onConfirm={(ids, reason) => void run(() => teamApi.reject(week.employeeId, week.weekStart, ids, reason))}
        />
      )}
    </div>
  )
}
