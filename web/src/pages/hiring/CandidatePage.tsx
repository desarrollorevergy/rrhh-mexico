import { ArrowLeft, ExternalLink } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../admin/EmployeesTab.tsx'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL } from '../admin/ui.ts'
import { formatMoment } from '../shared/format.ts'
import { CARD, ProgressTimeline, Row, Section, SideCard, TextSection, type ProgressItem } from '../shared/requests.tsx'
import { formatScore, hiringApi, SOURCE_LABELS, type Candidate, type Hiring } from './api.ts'
import { CandidateStatusBadge } from './parts.tsx'
import { useHiring, type Run } from './useHiring.ts'

const TEXTAREA = `${INPUT} h-auto py-2`

/** Seguimiento del candidato: lo agrega RRHH, lo revisa quien pidió la vacante, RRHH lo evalúa y se decide. */
function progressOf(candidate: Candidate): ProgressItem[] {
  const evaluated = candidate.evaluationScore !== null
  const discarded = candidate.status === 'discarded'
  const review: ProgressItem = {
    key: 'review',
    label: 'Revisión del responsable',
    state: candidate.status === 'pending' ? 'current' : 'done',
    byName: null,
    at: null,
    note: null,
  }
  const evaluation: ProgressItem = {
    key: 'evaluation',
    label: 'Evaluación técnica',
    state: evaluated ? 'done' : candidate.status === 'shortlisted' ? 'current' : discarded ? 'skipped' : 'pending',
    byName: candidate.evaluatedByName,
    at: candidate.evaluatedAt,
    note: evaluated ? `Calificación ${formatScore(candidate.evaluationScore!)}${candidate.evaluationComment ? `: ${candidate.evaluationComment}` : ''}` : null,
  }
  // La última decisión de quien pidió la vacante: pasa a evaluación o descarte (antes o después de evaluar).
  const decision: ProgressItem = {
    key: 'decision',
    label: discarded ? 'Descartado' : 'Pasa a evaluación',
    state: discarded ? 'rejected' : 'done',
    byName: candidate.decidedByName,
    at: candidate.decidedAt,
    note: candidate.discardReason,
  }
  const added: ProgressItem = { key: 'added', label: 'Agregado por RRHH', state: 'done', byName: candidate.addedByName, at: candidate.addedAt, note: null }
  if (candidate.status === 'pending') return [added, review, evaluation]
  if (discarded && evaluated) return [added, evaluation, decision]
  if (discarded) return [added, decision]
  return [added, decision, evaluation]
}

/** RRHH registra el resultado. No se corrige: se confirma antes de guardar. */
function EvaluationFormCard({ item, candidate, run, busy }: { item: Hiring; candidate: Candidate; run: Run; busy: boolean }) {
  const [score, setScore] = useState('')
  const [comment, setComment] = useState('')
  const value = Number(score)
  const valid = score.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!window.confirm(`¿Registrar la calificación ${formatScore(value)} para ${candidate.fullName}? Después no se puede corregir.`)) return
    void run(() => hiringApi.evaluate(item.id, candidate.linkId, value, comment.trim()))
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      {item.evaluationFormUrl ? (
        <a href={item.evaluationFormUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
          Abrir formulario de la vacante <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : (
        <p className="text-xs text-muted">La vacante aún no tiene enlace al formulario; puedes ponerlo en su detalle.</p>
      )}
      <div>
        <label className={LABEL} htmlFor="candidate-score">Calificación (0 a 100)</label>
        <input
          id="candidate-score"
          type="number"
          required
          min={0}
          max={100}
          step={0.01}
          inputMode="decimal"
          className={INPUT}
          value={score}
          onChange={(event) => setScore(event.target.value)}
        />
      </div>
      <div>
        <label className={LABEL} htmlFor="candidate-evaluation-comment">Observaciones (opcional)</label>
        <textarea
          id="candidate-evaluation-comment"
          maxLength={1000}
          rows={3}
          className={TEXTAREA}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </div>
      <p className="text-xs text-muted">Una vez registrada, la evaluación no se puede corregir.</p>
      <button type="submit" className={BUTTON_PRIMARY} disabled={busy || !valid}>
        {busy ? 'Guardando…' : 'Registrar evaluación'}
      </button>
    </form>
  )
}

function Actions({ item, candidate, run, busy }: { item: Hiring; candidate: Candidate; run: Run; busy: boolean }) {
  const navigate = useNavigate()
  const [discarding, setDiscarding] = useState(false)
  const [reason, setReason] = useState('')
  const evaluated = candidate.evaluationScore !== null
  const canRemove = item.canAddCandidates && candidate.status === 'pending'
  const canRecord = item.canEvaluate && candidate.status === 'shortlisted' && !evaluated
  const choose = item.canChooseCandidates
  const canDiscard = choose && candidate.status !== 'discarded'
  const canUndo = choose && candidate.status !== 'pending' && !evaluated

  if (discarding) {
    const submit = (event: FormEvent) => {
      event.preventDefault()
      void run(() => hiringApi.discard(item.id, candidate.linkId, reason.trim()))
    }
    return (
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <label className={LABEL} htmlFor="candidate-discard">Motivo del descarte</label>
          <textarea id="candidate-discard" required maxLength={1000} rows={3} className={TEXTAREA} value={reason} onChange={(event) => setReason(event.target.value)} />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => setDiscarding(false)}>
            Volver
          </button>
          <button type="submit" className={BUTTON_PRIMARY} disabled={busy || !reason.trim()}>
            {busy ? 'Guardando…' : 'Descartar'}
          </button>
        </div>
      </form>
    )
  }

  const remove = async () => {
    if (!window.confirm(`¿Quitar a ${candidate.fullName} de esta vacante? Seguirá en el Banco de Talentos.`)) return
    const ok = await run(() => hiringApi.removeCandidate(item.id, candidate.linkId))
    if (ok) void navigate(`/contratacion/${item.id}`, { replace: true })
  }

  if (!canRecord && !canDiscard && !canUndo && !canRemove) {
    const waiting =
      candidate.status === 'pending'
        ? 'Lo revisa quien pidió la vacante.'
        : candidate.status === 'shortlisted' && !evaluated
          ? 'RRHH registrará su evaluación técnica.'
          : candidate.status === 'shortlisted'
            ? 'Quien pidió la vacante decide con el resultado de la evaluación.'
            : 'Descartado.'
    return <p className="text-sm text-muted">{waiting}</p>
  }

  return (
    <div className="flex flex-col gap-2">
      {canRecord && <EvaluationFormCard item={item} candidate={candidate} run={run} busy={busy} />}
      {choose && candidate.status === 'pending' && (
        <button type="button" className={BUTTON_PRIMARY} disabled={busy} onClick={() => void run(() => hiringApi.shortlist(item.id, candidate.linkId))}>
          {busy ? 'Guardando…' : 'Pasa a evaluación'}
        </button>
      )}
      {choose && candidate.status === 'shortlisted' && !evaluated && (
        <p className="text-sm text-muted">Está en evaluación: RRHH registrará el resultado.</p>
      )}
      {choose && candidate.status === 'shortlisted' && evaluated && (
        <p className="text-sm text-muted">Con el resultado de la evaluación decides si sigue en el proceso o lo descartas.</p>
      )}
      {canDiscard && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => setDiscarding(true)}>
          Descartar
        </button>
      )}
      {canUndo && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => void run(() => hiringApi.undoChoice(item.id, candidate.linkId))}>
          {busy ? 'Guardando…' : 'Deshacer decisión'}
        </button>
      )}
      {canRemove && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => void remove()}>
          Quitar de la vacante
        </button>
      )}
    </div>
  )
}

// Candidato de una vacante: sus datos, la evaluación técnica, el seguimiento y las acciones.
export default function CandidatePage() {
  const params = useParams()
  const id = Number(params.id)
  const linkId = Number(params.linkId)
  const { item, error, actionError, busy, run } = useHiring(id)
  const candidate = item?.candidates?.find((entry) => entry.linkId === linkId) ?? null

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-3 py-4 text-text min-[700px]:px-6">
      <div className="flex items-center gap-3">
        <Link
          to={`/contratacion/${id}`}
          aria-label="Volver a la vacante"
          title="Volver a la vacante"
          className="rounded-lg p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={20} />
        </Link>
        <div>
          <p className="text-[13px] font-bold text-accent">CONTRATACIÓN{item ? ` · ${item.folio} ${item.jobTitle}` : ''}</p>
          <h1 className="text-xl font-bold">Candidato</h1>
        </div>
      </div>

      {error && <p className={ERROR_BOX}>{error}</p>}
      {actionError && <p role="alert" className={ERROR_BOX}>{actionError}</p>}
      {item && !candidate && <p className={ERROR_BOX}>Este candidato ya no está en la vacante o no tienes acceso a él.</p>}

      {item && candidate && (
        <>
          <header className={`${CARD} flex flex-wrap items-center gap-4 p-5`}>
            <Avatar name={candidate.fullName} size="size-14 text-lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="text-xl font-bold">{candidate.fullName}</span>
                <CandidateStatusBadge status={candidate.status} />
                {candidate.evaluationScore !== null && (
                  <span className="rounded-full bg-brand-blue px-2.5 py-0.5 text-xs font-semibold text-white">
                    Calificación {formatScore(candidate.evaluationScore)}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-sm text-muted">{[candidate.email, candidate.phone].filter(Boolean).join('  ·  ')}</p>
            </div>
          </header>

          <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
            <div className={`${CARD} grid grid-cols-1 content-start gap-x-10 gap-y-7 p-6 min-[700px]:grid-cols-2 min-[1000px]:col-span-2`}>
              <Section title="Contacto">
                <Row label="Correo" value={candidate.email} />
                <Row label="Teléfono" value={candidate.phone} />
                <Row label="Origen" value={SOURCE_LABELS[candidate.source]} />
              </Section>
              <Section title="Evaluación técnica">
                <Row label="Calificación" value={candidate.evaluationScore !== null ? formatScore(candidate.evaluationScore) : null} />
                <Row label="Registrada por" value={candidate.evaluatedByName} />
                <Row label="Fecha" value={candidate.evaluatedAt ? formatMoment(candidate.evaluatedAt) : null} />
              </Section>
              <Section title="Perfil">
                <Row label="Escolaridad" value={candidate.education} />
              </Section>
              <div className="flex flex-col gap-7 min-[700px]:col-span-2">
                {candidate.evaluationComment && <TextSection title="Observaciones de la evaluación" text={candidate.evaluationComment} />}
                <TextSection title="Experiencia" text={candidate.experience ?? '—'} />
                {candidate.notes && <TextSection title="Notas de RRHH" text={candidate.notes} />}
              </div>
              <p className="text-xs text-muted min-[700px]:col-span-2">El CV se podrá adjuntar más adelante.</p>
            </div>

            <div className="flex flex-col gap-4">
              <SideCard title="Acciones">
                <Actions
                  key={`${candidate.linkId}-${candidate.status}-${candidate.evaluatedAt ?? ''}`}
                  item={item}
                  candidate={candidate}
                  run={run}
                  busy={busy}
                />
              </SideCard>
              <SideCard title="Seguimiento">
                <ProgressTimeline progress={progressOf(candidate)} />
              </SideCard>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
