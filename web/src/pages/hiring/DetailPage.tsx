import { ArrowLeft, Briefcase } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL, messageOf } from '../admin/ui.ts'
import { formatDate, formatMoment } from '../shared/format.ts'
import { CARD, ProgressTimeline, Row, Section, SideCard, TextSection } from '../shared/requests.tsx'
import { CONTRACT_LABELS, hiringApi, positionsLabel, projectLabel, REASON_LABELS, type Hiring } from './api.ts'
import { StageBadge } from './parts.tsx'

type Run = (work: () => Promise<unknown>) => Promise<void>

/** Acciones de quien consulta: RRHH o Dirección deciden; quien la pidió cancela si nadie la ha tratado. */
function Actions({ item, run, busy }: { item: Hiring; run: Run; busy: boolean }) {
  const [mode, setMode] = useState<'none' | 'approve' | 'reject'>('none')
  const [text, setText] = useState('')
  const isHrStep = item.stage === 'pending_hr'

  if (!item.canDecide && !item.canCancel) {
    const current = item.progress.find((step) => step.state === 'current')
    return (
      <p className="text-sm text-muted">
        No tienes acciones pendientes en esta solicitud.
        {current && ` Ahora le toca a ${current.label}.`}
        {item.stage === 'authorized' && ' La vacante está autorizada; los candidatos se gestionarán aquí más adelante.'}
      </p>
    )
  }

  if (mode !== 'none') {
    const approving = mode === 'approve'
    const submit = (event: FormEvent) => {
      event.preventDefault()
      void run(() => (approving ? hiringApi.approve(item.id, text.trim()) : hiringApi.reject(item.id, text.trim())))
    }
    return (
      <form onSubmit={submit} className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          {approving
            ? isHrStep
              ? 'Con tu visto bueno la solicitud pasa a Dirección.'
              : 'Con tu autorización la vacante queda abierta.'
            : 'El rechazo es definitivo y quien la pidió verá el motivo.'}
        </p>
        <div>
          <label className={LABEL} htmlFor="hiring-action-text">{approving ? 'Comentario (opcional)' : 'Motivo del rechazo'}</label>
          <textarea
            id="hiring-action-text"
            required={!approving}
            maxLength={1000}
            rows={3}
            className={`${INPUT} h-auto py-2`}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={BUTTON_SECONDARY}
            disabled={busy}
            onClick={() => {
              setMode('none')
              setText('')
            }}
          >
            Volver
          </button>
          <button type="submit" className={BUTTON_PRIMARY} disabled={busy || (!approving && !text.trim())}>
            {busy ? 'Guardando…' : approving ? (isHrStep ? 'Dar visto bueno' : 'Autorizar vacante') : 'Rechazar solicitud'}
          </button>
        </div>
      </form>
    )
  }

  const cancel = () => {
    if (window.confirm(`¿Cancelar la solicitud ${item.folio}?`)) void run(() => hiringApi.cancel(item.id))
  }

  return (
    <div className="flex flex-col gap-2">
      {item.canDecide && (
        <>
          <button type="button" className={BUTTON_PRIMARY} disabled={busy} onClick={() => setMode('approve')}>
            {isHrStep ? 'Dar visto bueno' : 'Autorizar vacante'}
          </button>
          <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => setMode('reject')}>
            Rechazar solicitud
          </button>
        </>
      )}
      {item.canCancel && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={cancel}>
          Cancelar solicitud
        </button>
      )}
    </div>
  )
}

// Detalle de una solicitud de vacante: toda la información, el seguimiento y las acciones.
export default function DetailPage() {
  const id = Number(useParams().id)
  const location = useLocation()
  const back = (location.state as { from?: string } | null)?.from ?? '/contratacion'

  const [detail, setDetail] = useState<Hiring | null>(null)
  const [loadError, setLoadError] = useState<{ id: number; message: string } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      hiringApi.get(id).then(
        (data) => setDetail(data),
        (cause: unknown) => setLoadError({ id, message: messageOf(cause) }),
      ),
    [id],
  )

  useEffect(() => {
    let cancelled = false
    hiringApi.get(id).then(
      (data) => {
        if (!cancelled) setDetail(data)
      },
      (cause: unknown) => {
        if (!cancelled) setLoadError({ id, message: messageOf(cause) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [id])

  /** Ejecuta una acción y vuelve a cargar el detalle, también si falla: así nunca queda desactualizado. */
  const run: Run = async (work) => {
    setBusy(true)
    setActionError(null)
    try {
      await work()
    } catch (cause) {
      setActionError(messageOf(cause))
    }
    await load()
    setBusy(false)
  }

  const item = detail?.id === id ? detail : null
  const error = loadError?.id === id ? loadError.message : null
  const rejected = item?.progress.find((step) => step.state === 'rejected')
  const cancelled = item?.stage === 'cancelled'

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-3 py-4 text-text min-[700px]:px-6">
      <div className="flex items-center gap-3">
        <Link
          to={back}
          aria-label="Volver"
          title="Volver"
          className="rounded-lg p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={20} />
        </Link>
        <div>
          <p className="text-[13px] font-bold text-accent">CONTRATACIÓN</p>
          <h1 className="text-xl font-bold">Detalle de la solicitud</h1>
        </div>
      </div>

      {error && <p className={ERROR_BOX}>{error}</p>}
      {actionError && <p role="alert" className={ERROR_BOX}>{actionError}</p>}

      {item && (
        <>
          <header className={`${CARD} flex flex-wrap items-center gap-4 p-5`}>
            <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
              <Briefcase size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="rounded-md border border-border px-2 py-0.5 font-mono text-xs font-semibold">{item.folio}</span>
                <span className="text-xl font-bold">{item.jobTitle}</span>
                <StageBadge stage={item.stage} />
              </div>
              <p className="mt-1.5 text-sm text-muted">
                {[positionsLabel(item.positions), item.departmentName, projectLabel(item)].join('  ·  ')}
              </p>
            </div>
          </header>

          {rejected && (
            <p className="rounded-xl bg-red-100 px-4 py-3 text-sm font-medium text-red-800">
              Rechazada por {rejected.label}
              {rejected.byName ? ` (${rejected.byName})` : ''}: {rejected.note}
            </p>
          )}
          {cancelled && <p className="rounded-xl bg-gray-200 px-4 py-3 text-sm font-medium text-gray-700">Cancelada por quien la pidió.</p>}

          <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
            <div className={`${CARD} grid grid-cols-1 content-start gap-x-10 gap-y-7 p-6 min-[700px]:grid-cols-2 min-[1000px]:col-span-2`}>
              <Section title="Vacante">
                <Row label="Puesto" value={item.jobTitle} />
                <Row label="Plazas" value={item.positions} />
                <Row label="Departamento" value={item.departmentName} />
                <Row label="Analítica" value={projectLabel(item)} />
              </Section>
              <Section title="Condiciones">
                <Row label="Motivo" value={REASON_LABELS[item.reason]} />
                <Row label="Tipo de contrato" value={CONTRACT_LABELS[item.contractType]} />
                <Row label="Fecha de ingreso" value={formatDate(item.startDate)} />
                <Row label="Solicitada por" value={item.requestedByName} />
                <Row label="Fecha de solicitud" value={formatMoment(item.createdAt)} />
              </Section>
              <div className="flex flex-col gap-7 min-[700px]:col-span-2">
                <TextSection title="Escolaridad requerida" text={item.education} />
                <TextSection title="Experiencia requerida" text={item.experience} />
                <TextSection title="Conocimientos técnicos" text={item.technicalKnowledge} />
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <SideCard title="Acciones">
                <Actions key={`${item.id}-${item.stage}`} item={item} run={run} busy={busy} />
              </SideCard>
              <SideCard title="Seguimiento">
                <ProgressTimeline progress={item.progress} />
              </SideCard>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
