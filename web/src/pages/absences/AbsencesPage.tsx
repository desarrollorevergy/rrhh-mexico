import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { messageOf } from '../admin/ui.ts'
import {
  absencesApi,
  daysLabel,
  formatDate,
  STATUS_LABELS,
  STATUS_TONES,
  TYPE_LABELS,
  type AbsenceOverview,
  type AbsencePreview,
  type AbsenceRequest,
  type AbsenceType,
  type VacationBalance,
} from './api.ts'
import { Alert, Badge, Button, CARD, DateRangePicker, Dialog, Field, Page, PageHeader, PageSkeleton, Select, Textarea } from '../../ui/index.ts'

interface FormState {
  type: AbsenceType
  startDate: string
  endDate: string
  comment: string
}

const emptyForm = (start: string): FormState => ({ type: 'vacation', startDate: start, endDate: start, comment: '' })

function Kpi({ label, value, strong = false }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className={`min-w-0 rounded-control px-1 py-2 text-center ${strong ? 'bg-accent-soft-strong' : 'bg-bg'}`}>
      <span className="block truncate text-xs font-semibold text-muted">{label}</span>
      <strong className={`text-xl tabular-nums ${strong ? 'text-accent' : 'text-text'}`}>{value}</strong>
    </div>
  )
}

// Vacaciones y ausentismos del propio colaborador: saldo, nueva solicitud e historial.
export default function AbsencesPage() {
  const [overview, setOverview] = useState<AbsenceOverview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [form, setForm] = useState<FormState | null>(null)
  // Vista previa junto con la solicitud para la que se calculó: una respuesta vieja no se muestra.
  const [previewed, setPreviewed] = useState<{ key: string; value: AbsencePreview } | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [toCancel, setToCancel] = useState<AbsenceRequest | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    absencesApi
      .mine()
      .then((result) => {
        if (!cancelled) setOverview(result)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Tras enviar o cancelar: saldo y lista al día.
  const reload = async () => setOverview(await absencesApi.mine())

  const rangeInvalid = form !== null && form.endDate < form.startDate
  const previewKey = form && form.startDate && form.endDate && !rangeInvalid ? `${form.type}|${form.startDate}|${form.endDate}` : null
  const preview = previewed && previewed.key === previewKey ? previewed.value : null

  // Vista previa: días que contaría la solicitud y si se puede pedir. La API lo vuelve a comprobar al enviar.
  useEffect(() => {
    if (!previewKey) return
    const [type, startDate, endDate] = previewKey.split('|') as [AbsenceType, string, string]
    let cancelled = false
    absencesApi
      .preview({ type, startDate, endDate, comment: '' })
      .then((value) => {
        if (!cancelled) setPreviewed({ key: previewKey, value })
      })
      .catch(() => {
        // Sin vista previa se puede enviar igual: la API hace la misma comprobación.
      })
    return () => {
      cancelled = true
    }
  }, [previewKey])

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) =>
    setForm((current) => (current ? { ...current, [field]: value } : current))

  const openForm = () => {
    if (!overview) return
    setFormError(null)
    setForm(emptyForm(overview.earliestVacationStart))
  }

  const submit = async () => {
    if (!form) return
    setSaving(true)
    setFormError(null)
    try {
      await absencesApi.create(form)
      setForm(null)
      await reload()
    } catch (cause) {
      setFormError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  const confirmCancel = async () => {
    if (!toCancel) return
    setSaving(true)
    setCancelError(null)
    try {
      await absencesApi.cancel(toCancel.id)
      setToCancel(null)
      await reload()
    } catch (cause) {
      setCancelError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  if (loadError) {
    return (
      <Page width="form">
        <Alert tone="danger">{loadError}</Alert>
      </Page>
    )
  }
  if (!overview) return <PageSkeleton />

  const { balance } = overview

  return (
    <Page width="form">
      <PageHeader
        eyebrow="VACACIONES / AUSENTISMOS"
        title="Mis ausencias"
        actions={
          <Button onClick={openForm}>
            <Plus size={16} aria-hidden="true" /> Nueva solicitud
          </Button>
        }
      />

      <section className={`${CARD} p-4`} aria-label="Saldo de vacaciones">
        <h2 className="text-sm font-bold">Saldo de vacaciones</h2>
        {balance ? (
          <>
            <p className="mt-0.5 text-xs text-muted">{balanceNote(balance, overview.today)}</p>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              <Kpi label="Disponibles" value={balance.available} strong />
              <Kpi label="Del año" value={balance.entitlement + balance.adjustment} />
              <Kpi label="Usados" value={balance.used} />
              <Kpi label="En trámite" value={balance.reserved} />
            </div>
            {balance.adjustment !== 0 && (
              <p className="mt-2 text-xs text-muted">
                Incluye un ajuste de RRHH de {balance.adjustment > 0 ? '+' : ''}
                {balance.adjustment} día(s).
              </p>
            )}
          </>
        ) : (
          <p className="mt-1 text-sm text-muted">
            RRHH aún no ha registrado tu fecha de ingreso. Sin ella no se puede calcular tu saldo ni pedir vacaciones; sí
            puedes registrar una incapacidad.
          </p>
        )}
      </section>

      <section aria-label="Mis solicitudes" className="flex flex-col gap-2">
        <h2 className="text-sm font-bold">Mis solicitudes</h2>
        {overview.requests.length === 0 && <p className={`${CARD} p-4 text-sm text-muted`}>Aún no tienes solicitudes.</p>}
        {overview.requests.map((item) => (
          <article key={item.id} className={`${CARD} p-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <strong className="text-sm">{TYPE_LABELS[item.type]}</strong>
              <Badge tone={STATUS_TONES[item.status]}>
                {STATUS_LABELS[item.status]}
              </Badge>
            </div>
            <p className="mt-1 text-sm">
              {item.startDate === item.endDate
                ? formatDate(item.startDate)
                : `${formatDate(item.startDate)} al ${formatDate(item.endDate)}`}
              <span className="text-muted"> · {daysLabel(item.days)}</span>
            </p>
            {item.comment && <p className="mt-1 text-xs text-muted">{item.comment}</p>}
            {item.reason && (
              <p className="mt-2 rounded-control bg-danger-soft px-2 py-1 text-xs font-medium text-danger-ink">Motivo: {item.reason}</p>
            )}
            {item.canCancel && (
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 -ml-3"
                onClick={() => {
                  setCancelError(null)
                  setToCancel(item)
                }}
              >
                Cancelar solicitud
              </Button>
            )}
          </article>
        ))}
      </section>

      {form && (
        <Dialog
          title="Nueva solicitud"
          confirmLabel="Enviar solicitud"
          busy={saving}
          confirmDisabled={rangeInvalid || Boolean(preview?.problem)}
          error={formError}
          onConfirm={() => void submit()}
          onClose={() => setForm(null)}
        >
          <Field label="Tipo">
            <Select value={form.type} onChange={(event) => set('type', event.target.value as AbsenceType)}>
              <option value="vacation">{TYPE_LABELS.vacation}</option>
              <option value="sick_leave">{TYPE_LABELS.sick_leave}</option>
            </Select>
          </Field>
          <Field
            label="Fechas (desde – hasta)"
            required
            hint={
              form.type === 'vacation'
                ? 'Al menos 6 días laborables (o lo que te quede, si es menos), pedidos con 3 días laborables de antelación. Escribe las fechas o elígelas en el calendario.'
                : 'Escribe las fechas o elígelas en el calendario: primero el día de inicio y después el último.'
            }
            error={rangeInvalid ? 'La fecha final no puede ser anterior a la inicial.' : null}
          >
            <DateRangePicker
              start={form.startDate}
              end={form.endDate}
              // Las vacaciones se piden con 3 días laborables de antelación; la incapacidad admite fechas pasadas.
              min={form.type === 'vacation' ? overview.earliestVacationStart : undefined}
              onChange={({ start, end }) => setForm((current) => (current ? { ...current, startDate: start, endDate: end } : current))}
            />
          </Field>
          <Field label="Comentario" optional>
            <Textarea maxLength={1000} rows={2} value={form.comment} onChange={(event) => set('comment', event.target.value)} />
          </Field>

          {form.type === 'sick_leave' && (
            <Alert tone="info" size="sm">
              La incapacidad requiere el documento del IMSS. Todavía no se puede adjuntar aquí: entrégalo a RRHH.
            </Alert>
          )}

          {preview && (
            <div className="rounded-control bg-bg px-3 py-2 text-sm" aria-live="polite">
              <p>
                {form.type === 'vacation' ? 'Se descontarán ' : 'Cubre '}
                <strong>{daysLabel(preview.days)}</strong>
                {/* Concuerda con el número: «1 día laborable», «3 días laborables». */}
                {form.type === 'vacation'
                  ? ` ${preview.days === 1 ? 'laborable' : 'laborables'} (lunes a sábado, sin festivos).`
                  : ` ${preview.days === 1 ? 'natural' : 'naturales'}.`}
              </p>
              {preview.years.length > 1 &&
                preview.years.map((year) => (
                  <p key={year.number} className="text-xs text-muted">
                    Año de servicio {year.number}: {daysLabel(year.requested)} de {Math.max(0, year.available)} disponibles.
                  </p>
                ))}
              {preview.problem && <p className="mt-1 font-medium text-danger-ink">{preview.problem}</p>}
            </div>
          )}
        </Dialog>
      )}

      {toCancel && (
        <Dialog
          title="¿Cancelar la solicitud?"
          description={`${TYPE_LABELS[toCancel.type]} del ${formatDate(toCancel.startDate)} al ${formatDate(toCancel.endDate)} (${daysLabel(toCancel.days)}). No se puede deshacer; tendrías que pedirla de nuevo.`}
          tone="danger"
          confirmLabel="Cancelar solicitud"
          busy={saving}
          error={cancelError}
          onConfirm={() => void confirmCancel()}
          onClose={() => setToCancel(null)}
        />
      )}
    </Page>
  )
}

/** Explica de dónde salen los días y hasta cuándo valen (regla del 2026-12-09). */
function balanceNote(balance: VacationBalance, today: string): string {
  const next = `Los siguientes ${balance.next.days} días llegan el ${formatDate(balance.next.date)}.`
  if (balance.entitlement === 0) {
    return `Durante tu primer año aún no tienes días de vacaciones: los primeros ${balance.next.days} llegan el ${formatDate(balance.next.date)}, al cumplir un año.`
  }
  if (today > balance.legalUntil) {
    return `Año de servicio ${balance.number}. Tus ${balance.entitlement} días de este año se podían usar hasta el ${formatDate(balance.legalUntil)}. ${next}`
  }
  return `Año de servicio ${balance.number}. Tus ${balance.entitlement} días se usan hasta el ${formatDate(balance.legalUntil)}; los que no uses caducan. ${next}`
}
