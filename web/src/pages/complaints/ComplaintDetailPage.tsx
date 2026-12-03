import { ArrowLeft, MessageSquare } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { BUTTON_PRIMARY, ERROR_BOX, INPUT, LABEL, messageOf } from '../admin/ui.ts'
import { formatMoment } from '../shared/format.ts'
import { CARD, Row, Section, SideCard, TextSection } from '../shared/requests.tsx'
import {
  complaintsApi,
  DECISION_OPTIONS,
  STATUS_LABELS,
  STATUS_STYLES,
  TYPE_LABELS,
  TYPE_STYLES,
  type ComplaintDetail,
  type DecisionStatus,
} from './api.ts'

const TEXTAREA = `${INPUT} h-auto py-2`

function UpdateCard({
  item,
  onSaved,
}: {
  item: ComplaintDetail
  onSaved: (updated: ComplaintDetail) => void
}) {
  const initialStatus: DecisionStatus = item.status === 'pendiente' ? 'en_investigacion' : item.status
  const [status, setStatus] = useState<DecisionStatus>(initialStatus)
  const [resolution, setResolution] = useState(item.resolution ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const needsSolution = status === 'atendido' && !resolution.trim()

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const updated = await complaintsApi.updateStatus(item.id, status, resolution.trim())
      onSaved(updated)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      <div>
        <label className={LABEL} htmlFor="complaint-next-status">Estatus del caso</label>
        <select
          id="complaint-next-status"
          className={INPUT}
          value={status}
          onChange={(event) => setStatus(event.target.value as DecisionStatus)}
        >
          {DECISION_OPTIONS.map((option) => (
            <option key={option} value={option}>{STATUS_LABELS[option]}</option>
          ))}
        </select>
      </div>

      <div>
        <label className={LABEL} htmlFor="complaint-resolution">
          {status === 'atendido' ? 'Solución dada al caso *' : 'Seguimiento / respuesta (opcional)'}
        </label>
        <textarea
          id="complaint-resolution"
          required={status === 'atendido'}
          maxLength={4000}
          rows={4}
          placeholder="Documenta las acciones tomadas o la respuesta al caso."
          className={TEXTAREA}
          value={resolution}
          onChange={(event) => setResolution(event.target.value)}
        />
        <p className="mt-1 text-xs text-muted">
          Este texto también se muestra de forma anónima a quien consulte el caso con su folio.
        </p>
      </div>

      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}

      <button type="submit" className={BUTTON_PRIMARY} disabled={busy || needsSolution}>
        {busy ? 'Guardando…' : 'Guardar estatus'}
      </button>
    </form>
  )
}

// Detalle privado de un caso del Buzón: descripción completa, cambio de estatus y registro de solución.
export default function ComplaintDetailPage() {
  const id = Number(useParams().id)
  const location = useLocation()
  const back = (location.state as { from?: string } | null)?.from ?? '/buzon'

  const [item, setItem] = useState<ComplaintDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    complaintsApi
      .get(id)
      .then((loaded) => {
        if (!cancelled) setItem(loaded)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [id])

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-3 py-4 text-text min-[700px]:px-6">
      <div className="flex items-center gap-3">
        <Link
          to={back}
          aria-label="Volver a la bandeja"
          title="Volver a la bandeja"
          className="rounded-lg p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={20} />
        </Link>
        <div>
          <p className="text-[13px] font-bold text-accent">BUZÓN DE QUEJAS · CONFIDENCIAL</p>
          <h1 className="text-xl font-bold">Detalle del caso</h1>
        </div>
      </div>

      {error && <p className={ERROR_BOX}>{error}</p>}

      {item && (
        <>
          <header className={`${CARD} flex flex-wrap items-center gap-4 p-5`}>
            <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
              <MessageSquare size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-border px-2.5 py-0.5 font-mono text-sm font-bold">{item.folio}</span>
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${TYPE_STYLES[item.reportType]}`}>
                  {TYPE_LABELS[item.reportType]}
                </span>
                <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[item.status]}`}>
                  {STATUS_LABELS[item.status]}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-muted">
                {item.departmentName ?? 'General / Sin especificar'} · recibido {formatMoment(item.createdAt)}
              </p>
            </div>
          </header>

          <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
            <div className={`${CARD} flex flex-col gap-7 p-6 min-[1000px]:col-span-2`}>
              <Section title="Información del registro">
                <Row label="Folio único" value={item.folio} />
                <Row label="Tipo" value={TYPE_LABELS[item.reportType]} />
                <Row label="Departamento relacionado" value={item.departmentName ?? 'General / Sin especificar'} />
                <Row label="Remitente" value="Anónimo (sin datos registrados)" />
                <Row label="Fecha de envío" value={formatMoment(item.createdAt)} />
                <Row label="Última actualización" value={formatMoment(item.updatedAt)} />
              </Section>

              <TextSection title="Descripción enviada" text={item.description} />

              <TextSection
                title="Solución / respuesta registrada"
                text={item.resolution ?? 'Sin solución documentada aún.'}
              />
            </div>

            <div className="flex flex-col gap-4">
              <SideCard title="Atender caso">
                <UpdateCard key={`${item.id}-${item.updatedAt}`} item={item} onSaved={setItem} />
              </SideCard>

              <SideCard title="Historial de atención">
                {item.actions.length === 0 ? (
                  <p className="text-sm text-muted">Aún no se han registrado acciones sobre este caso.</p>
                ) : (
                  <ol className="flex flex-col gap-3">
                    {item.actions.map((action) => (
                      <li key={action.id} className="border-b border-border pb-3 last:border-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_STYLES[action.status]}`}>
                            {STATUS_LABELS[action.status]}
                          </span>
                          <span className="text-xs text-muted">{formatMoment(action.createdAt)}</span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-secondary">{action.actorName}</p>
                        {action.note && <p className="mt-1 text-xs break-words whitespace-pre-wrap">{action.note}</p>}
                      </li>
                    ))}
                  </ol>
                )}
              </SideCard>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
