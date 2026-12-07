import { MessageSquare } from 'lucide-react'
import { usePageLabel } from '../../navigation/pageLabel.ts'
import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import {
  complaintsApi,
  DECISION_OPTIONS,
  STATUS_LABELS,
  STATUS_TONES,
  TYPE_LABELS,
  TYPE_TONES,
  type ComplaintDetail,
  type DecisionStatus,
} from './api.ts'
import {
  Alert,
  Badge,
  Button,
  CARD,
  DetailRow,
  DetailSection,
  DetailSkeleton,
  Field,
  formatMoment,
  PageHeader,
  Select,
  SideCard,
  Textarea,
  TextSection,
} from '../../ui/index.ts'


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
      <Field label="Estatus del caso" id="complaint-next-status">
        <Select
          value={status}
          onChange={(event) => setStatus(event.target.value as DecisionStatus)}
        >
          {DECISION_OPTIONS.map((option) => (
            <option key={option} value={option}>{STATUS_LABELS[option]}</option>
          ))}
        </Select>
      </Field>

      <Field
        label={status === 'atendido' ? 'Solución dada al caso' : 'Seguimiento / respuesta'}
        id="complaint-resolution"
        required={status === 'atendido'}
        optional={status !== 'atendido'}
        hint="Este texto también se muestra de forma anónima a quien consulte el caso con su folio."
      >
        <Textarea
          maxLength={4000}
          rows={4}
          placeholder="Documenta las acciones tomadas o la respuesta al caso."
          value={resolution}
          onChange={(event) => setResolution(event.target.value)}
        />
      </Field>

      {error && <Alert tone="danger">{error}</Alert>}

      <Button type="submit" loading={busy} disabled={needsSolution}>
        Guardar estatus
      </Button>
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

  usePageLabel(item?.folio)

  return (
    <div className="mx-auto flex max-w-wide flex-col gap-4 px-4 py-6 text-text min-[700px]:px-8">
      <PageHeader eyebrow="BUZÓN DE QUEJAS" title="Caso del buzón" subtitle="Caso confidencial: solo lo ven RRHH y el Comité de Ética." back={back} />

      {error && <Alert tone="danger">{error}</Alert>}
      {!item && !error && <DetailSkeleton />}

      {item && (
        <>
          <header className={`${CARD} flex flex-wrap items-center gap-4 p-5`}>
            <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
              <MessageSquare size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-tag border border-border px-2.5 py-0.5 font-mono text-sm font-bold">{item.folio}</span>
                <Badge tone={TYPE_TONES[item.reportType]}>
                  {TYPE_LABELS[item.reportType]}
                </Badge>
                <Badge tone={STATUS_TONES[item.status]}>
                  {STATUS_LABELS[item.status]}
                </Badge>
              </div>
              <p className="mt-1.5 text-sm text-muted">
                {item.departmentName ?? 'General / Sin especificar'} · recibido {formatMoment(item.createdAt)}
              </p>
            </div>
          </header>

          <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
            <div className={`${CARD} flex flex-col gap-7 p-6 min-[1000px]:col-span-2`}>
              <DetailSection title="Información del registro">
                <DetailRow label="Folio único" value={item.folio} />
                <DetailRow label="Tipo" value={TYPE_LABELS[item.reportType]} />
                <DetailRow label="Departamento relacionado" value={item.departmentName ?? 'General / Sin especificar'} />
                <DetailRow label="Remitente" value="Anónimo (sin datos registrados)" />
                <DetailRow label="Fecha de envío" value={formatMoment(item.createdAt)} />
                <DetailRow label="Última actualización" value={formatMoment(item.updatedAt)} />
              </DetailSection>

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
                          <Badge tone={STATUS_TONES[action.status]}>
                            {STATUS_LABELS[action.status]}
                          </Badge>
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
