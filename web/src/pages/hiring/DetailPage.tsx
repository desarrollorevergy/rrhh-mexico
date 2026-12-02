import { ArrowLeft, Briefcase, ExternalLink, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL } from '../admin/ui.ts'
import { formatDate, formatMoment } from '../shared/format.ts'
import { CARD, ListRow, ProgressTimeline, Row, Section, SideCard, TextSection } from '../shared/requests.tsx'
import {
  CANDIDATE_STATUS_LABELS,
  CONTRACT_LABELS,
  formatScore,
  hiringApi,
  positionsLabel,
  projectLabel,
  REASON_LABELS,
  SOURCE_LABELS,
  summaryLabel,
  type Hiring,
} from './api.ts'
import { CandidateStatusBadge, StageBadge } from './parts.tsx'
import { useHiring, type Run } from './useHiring.ts'

/** Acciones de quien consulta: RRHH o Dirección deciden; quien la pidió cancela si nadie la ha tratado. */
function Actions({ item, run, busy }: { item: Hiring; run: Run; busy: boolean }) {
  const [mode, setMode] = useState<'none' | 'approve' | 'reject'>('none')
  const [text, setText] = useState('')
  const isHrStep = item.stage === 'pending_hr'

  if (!item.canDecide && !item.canCancel) {
    if (item.stage === 'filled') {
      return <p className="text-sm text-muted">Todas las plazas de esta vacante están cubiertas.</p>
    }
    const current = item.progress.find((step) => step.state === 'current')
    return (
      <p className="text-sm text-muted">
        No tienes acciones pendientes en esta solicitud.
        {current && ` Ahora le toca a ${current.label}.`}
        {item.stage === 'authorized' && item.canHire && item.candidateSummary.selected > 0 && ' Hay candidatos elegidos pendientes de contratar en «Candidatos».'}
        {item.stage === 'authorized' && item.canAddCandidates && item.candidateSummary.selected === 0 && ' Agrega o evalúa candidatos desde la sección «Candidatos».'}
        {item.stage === 'authorized' && item.canChooseCandidates && ' Revisa los candidatos en la sección «Candidatos».'}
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

/** Enlace del formulario de la evaluación técnica: uno por vacante; lo pone RRHH. */
function EvaluationForm({ item, run, busy }: { item: Hiring; run: Run; busy: boolean }) {
  const [editing, setEditing] = useState(false)
  const [url, setUrl] = useState(item.evaluationFormUrl ?? '')

  if (editing) {
    const submit = async (event: FormEvent) => {
      event.preventDefault()
      if (await run(() => hiringApi.setFormUrl(item.id, url.trim()))) setEditing(false)
    }
    return (
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-2 rounded-xl bg-accent-soft p-3">
        <label className={LABEL} htmlFor="hiring-form-url">Enlace del formulario de Microsoft Forms</label>
        <input
          id="hiring-form-url"
          type="url"
          maxLength={500}
          placeholder="https://forms.office.com/…"
          className={INPUT}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => setEditing(false)}>
            Volver
          </button>
          <button type="submit" className={BUTTON_PRIMARY} disabled={busy}>
            {busy ? 'Guardando…' : 'Guardar enlace'}
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-accent-soft px-3 py-2 text-sm">
      <span className="font-semibold">Evaluación técnica</span>
      <span className="flex flex-wrap items-center gap-3">
        {item.evaluationFormUrl ? (
          <a
            href={item.evaluationFormUrl}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 font-semibold text-accent hover:underline"
          >
            Abrir formulario <ExternalLink size={14} aria-hidden="true" />
          </a>
        ) : (
          <span className="text-muted">Sin enlace al formulario</span>
        )}
        {item.canEvaluate && (
          <button type="button" className="cursor-pointer font-semibold text-accent hover:underline" onClick={() => setEditing(true)}>
            {item.evaluationFormUrl ? 'Cambiar' : 'Poner enlace'}
          </button>
        )}
      </span>
    </div>
  )
}

/** Candidatos de una vacante autorizada o cubierta. Dirección solo ve el resumen. */
function Candidates({ item, run, busy }: { item: Hiring; run: Run; busy: boolean }) {
  const summary = item.candidateSummary
  return (
    <section className={`${CARD} flex flex-col gap-3 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xs font-bold tracking-wider text-secondary uppercase">Candidatos</h2>
          <p className="mt-0.5 text-sm text-muted">{summaryLabel(summary, item.positions)}</p>
        </div>
        {item.canAddCandidates && (
          <Link
            to={`/contratacion/${item.id}/candidatos/nuevo`}
            className={`${BUTTON_PRIMARY} flex items-center gap-1.5`}
          >
            <UserPlus size={16} aria-hidden="true" /> Agregar candidato
          </Link>
        )}
      </div>

      {item.candidates !== null && (item.stage === 'authorized' || item.evaluationFormUrl !== null) && (
        <EvaluationForm key={item.evaluationFormUrl ?? ''} item={item} run={run} busy={busy} />
      )}

      {item.candidates === null && (
        <p className="text-sm text-muted">Los datos de los candidatos solo los ven RRHH y quien pidió la vacante.</p>
      )}
      {item.candidates?.length === 0 && (
        <p className="text-sm text-muted">
          {item.canAddCandidates ? 'Aún no hay candidatos: agrégalos del Banco de Talentos o da de alta uno nuevo.' : 'RRHH aún no ha agregado candidatos.'}
        </p>
      )}
      {item.candidates?.map((candidate) => (
        <ListRow
          key={candidate.linkId}
          to={`/contratacion/${item.id}/candidatos/${candidate.linkId}`}
          title={candidate.fullName}
          subtitle={[
            candidate.hiredEmployeeNumber ? `ficha ${candidate.hiredEmployeeNumber}` : null,
            candidate.evaluationScore !== null ? `calificación ${formatScore(candidate.evaluationScore)}` : null,
            candidate.education,
            SOURCE_LABELS[candidate.source],
            `agregado ${formatMoment(candidate.addedAt)}`,
          ]
            .filter(Boolean)
            .join(' · ')}
          right={<CandidateStatusBadge status={candidate.status} />}
        />
      ))}
      {item.canChooseCandidates && summary.pending > 0 && (
        <p className="text-xs text-muted">
          Abre cada candidato para decidir si {CANDIDATE_STATUS_LABELS.shortlisted.toLowerCase()} o se descarta.
        </p>
      )}
    </section>
  )
}

// Detalle de una solicitud de vacante: toda la información, el seguimiento, los candidatos y las acciones.
export default function DetailPage() {
  const id = Number(useParams().id)
  const location = useLocation()
  const back = (location.state as { from?: string } | null)?.from ?? '/contratacion'
  const { item, error, actionError, busy, run } = useHiring(id)

  const rejected = item?.progress.find((step) => step.state === 'rejected')
  const cancelled = item?.stage === 'cancelled'
  const filled = item?.stage === 'filled'
  const showCandidates = item?.stage === 'authorized' || item?.stage === 'filled'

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
          {filled && (
            <p className="rounded-xl bg-blue-100 px-4 py-3 text-sm font-medium text-blue-800">
              Vacante cubierta{item.filledAt ? ` el ${formatMoment(item.filledAt)}` : ''} ({positionsLabel(item.positions)}).
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
            <div className="flex flex-col gap-4 min-[1000px]:col-span-2">
              {showCandidates && <Candidates item={item} run={run} busy={busy} />}

              <div className={`${CARD} grid grid-cols-1 content-start gap-x-10 gap-y-7 p-6 min-[700px]:grid-cols-2`}>
                <Section title="Vacante">
                  <Row label="Puesto" value={item.jobTitle} />
                  {item.jobProfileId !== null && (
                    <Row
                      label="Perfil del catálogo"
                      value={
                        <Link to={`/perfiles/${item.jobProfileId}`} className="font-semibold text-accent hover:underline">
                          {item.jobProfileTitle ?? 'Ver perfil'}
                        </Link>
                      }
                    />
                  )}
                  <Row label="Plazas" value={item.positions} />
                  {showCandidates && <Row label="Plazas cubiertas" value={`${item.candidateSummary.hired} de ${item.positions}`} />}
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
