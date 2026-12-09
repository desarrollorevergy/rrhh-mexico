import { ExternalLink, UserCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { usePageLabel } from '../../navigation/pageLabel.ts'
import {
  type Candidate,
  CANDIDATE_STATUS_LABELS,
  CANDIDATE_STATUS_TONES,
  formatScore,
  type Hiring,
  hiringApi,
  SOURCE_LABELS,
} from './api.ts'
import { useHiring, type Run } from './useHiring.ts'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  buttonClasses,
  CARD,
  DatePicker,
  DetailRow,
  DetailSection,
  DetailSkeleton,
  Field,
  formatMoment,
  Input,
  Page,
  PageHeader,
  type ProgressItem,
  ProgressTimeline,
  RequestHeader,
  SideCard,
  Textarea,
  TextSection,
  useConfirm,
} from '../../ui/index.ts'


/** Seguimiento del candidato: agregado → revisión → evaluación → selección → contratación. */
function progressOf(candidate: Candidate): ProgressItem[] {
  const evaluated = candidate.evaluationScore !== null
  const discarded = candidate.status === 'discarded'
  const selected = candidate.status === 'selected' || candidate.status === 'hired'
  const hired = candidate.status === 'hired'

  const added: ProgressItem = {
    key: 'added',
    label: 'Agregado por RRHH',
    state: 'done',
    byName: candidate.addedByName,
    at: candidate.addedAt,
    note: null,
  }
  const evaluation: ProgressItem = {
    key: 'evaluation',
    label: 'Evaluación técnica',
    state: evaluated ? 'done' : candidate.status === 'shortlisted' ? 'current' : discarded ? 'skipped' : 'pending',
    byName: candidate.evaluatedByName,
    at: candidate.evaluatedAt,
    note: evaluated
      ? `Calificación ${formatScore(candidate.evaluationScore!)}${candidate.evaluationComment ? `: ${candidate.evaluationComment}` : ''}`
      : null,
  }

  if (candidate.status === 'pending') {
    return [
      added,
      { key: 'review', label: 'Revisión del responsable', state: 'current', byName: null, at: null, note: null },
      evaluation,
      { key: 'hire', label: 'Contratación', state: 'pending', byName: null, at: null, note: null },
    ]
  }
  if (discarded) {
    const decision: ProgressItem = {
      key: 'decision',
      label: 'Descartado',
      state: 'rejected',
      byName: candidate.decidedByName,
      at: candidate.decidedAt,
      note: candidate.discardReason,
    }
    return evaluated ? [added, evaluation, decision] : [added, decision]
  }

  const shortlisted: ProgressItem = {
    key: 'shortlisted',
    label: 'Pasa a evaluación',
    state: 'done',
    byName: candidate.decidedByName,
    at: candidate.decidedAt,
    note: null,
  }
  const selectionStep: ProgressItem = {
    key: 'selected',
    label: selected ? 'Elegido para contratar' : 'Decisión tras evaluación',
    state: selected ? 'done' : evaluated ? 'current' : 'pending',
    byName: candidate.selectedByName,
    at: candidate.selectedAt,
    note: null,
  }
  const hireStep: ProgressItem = {
    key: 'hire',
    label: hired ? 'Contratado' : 'Contratación y ficha',
    state: hired ? 'done' : selected ? 'current' : 'pending',
    byName: candidate.hiredByName,
    at: candidate.hiredAt,
    note: candidate.hiredEmployeeNumber ? `Ficha ${candidate.hiredEmployeeNumber}` : null,
  }
  return [added, shortlisted, evaluation, selectionStep, hireStep]
}

/** RRHH registra el resultado. No se corrige: se confirma antes de guardar. */
function EvaluationFormCard({ item, candidate, run, busy }: { item: Hiring; candidate: Candidate; run: Run; busy: boolean }) {
  const [score, setScore] = useState('')
  const [comment, setComment] = useState('')
  const [confirm, confirmDialog] = useConfirm()
  const value = Number(score)
  const valid = score.trim() !== '' && Number.isFinite(value) && value >= 0 && value <= 100
  const [attempted, setAttempted] = useState(false)
  const scoreError = attempted && !valid ? (score.trim() === '' ? 'Escribe la calificación.' : 'La calificación va de 0 a 100.') : null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setAttempted(true)
    if (!valid) return
    const ok = await confirm({
      title: `¿Registrar ${formatScore(value)} para ${candidate.fullName}?`,
      description: 'La calificación queda en el expediente del candidato y después no se puede corregir.',
      confirmLabel: 'Registrar evaluación',
    })
    if (!ok) return
    void run(() => hiringApi.evaluate(item.id, candidate.linkId, value, comment.trim()))
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      {confirmDialog}
      {item.evaluationFormUrl ? (
        <a href={item.evaluationFormUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm font-semibold text-accent hover:underline">
          Abrir formulario de la vacante <ExternalLink size={14} aria-hidden="true" />
        </a>
      ) : (
        <p className="text-xs text-muted">La vacante aún no tiene enlace al formulario; puedes ponerlo en su detalle.</p>
      )}
      <Field label="Calificación (0 a 100)" id="candidate-score" required error={scoreError}>
        <Input
          type="number"
          min={0}
          max={100}
          step={0.01}
          inputMode="decimal"
          value={score}
          onChange={(event) => setScore(event.target.value)}
        />
      </Field>
      <Field label="Observaciones" id="candidate-evaluation-comment" optional>
        <Textarea
          maxLength={1000}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </Field>
      <p className="text-xs text-muted">Una vez registrada, la evaluación no se puede corregir.</p>
      <Button type="submit" loading={busy}>
        Registrar evaluación
      </Button>
    </form>
  )
}

/** RRHH formaliza la contratación: crea la ficha del empleado y cierra la vacante al cubrir todas las plazas. */
function HireFormCard({ item, candidate, run, busy }: { item: Hiring; candidate: Candidate; run: Run; busy: boolean }) {
  const [hireDate, setHireDate] = useState(item.startDate)
  const [contractEnd, setContractEnd] = useState('')
  const [employeeNumber, setEmployeeNumber] = useState('')
  const [email, setEmail] = useState('')
  const [confirm, confirmDialog] = useConfirm()
  const closesVacancy = item.candidateSummary.hired + 1 >= item.positions
  const [attempted, setAttempted] = useState(false)
  const hireDateError = hireDate === '' ? 'Elige la fecha de ingreso.' : null
  const contractEndError =
    item.contractType !== 'indefinido' && contractEnd && hireDate && contractEnd < hireDate ? 'El fin del contrato no puede ser anterior al ingreso.' : null

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setAttempted(true)
    if (hireDateError || contractEndError) return
    const ok = await confirm({
      title: `¿Contratar a ${candidate.fullName}?`,
      description: closesVacancy
        ? 'Se creará su ficha de empleado. Con esta contratación quedan cubiertas todas las plazas y la vacante se cierra.'
        : 'Se creará su ficha de empleado con los datos de este formulario.',
      confirmLabel: 'Contratar',
    })
    if (!ok) return
    void run(() =>
      hiringApi.hireCandidate(item.id, candidate.linkId, {
        hireDate,
        contractEnd: item.contractType !== 'indefinido' && contractEnd ? contractEnd : undefined,
        employeeNumber: employeeNumber.trim() || undefined,
        email: email.trim() || undefined,
      }),
    )
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-3">
      {confirmDialog}
      <p className="text-xs text-muted">
        Se creará su ficha con el puesto, departamento, analítica y tipo de contrato de la vacante. Número y correo de empresa se pueden completar después.
      </p>
      <Field label="Fecha de ingreso (Alta IMSS)" id="hire-date" required error={attempted ? hireDateError : null}>
        <DatePicker value={hireDate} onChange={setHireDate} />
      </Field>
      {item.contractType !== 'indefinido' && (
        <Field label="Fin del contrato" id="hire-contract-end" optional error={attempted ? contractEndError : null}>
          <DatePicker min={hireDate || undefined} value={contractEnd} onChange={setContractEnd} />
        </Field>
      )}
      <Field label="Núm. de empleado" id="hire-employee-number" optional>
        <Input
          maxLength={20}
          placeholder="AUTO-… si se deja vacío"
          value={employeeNumber}
          onChange={(event) => setEmployeeNumber(event.target.value)}
        />
      </Field>
      <Field label="Correo de empresa" id="hire-email" optional>
        <Input
          type="email"
          maxLength={254}
          placeholder="Pendiente si IT aún no crea la cuenta"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field>
      <Button type="submit" loading={busy}>
        Contratar y crear ficha
      </Button>
    </form>
  )
}

function Actions({ item, candidate, run, busy }: { item: Hiring; candidate: Candidate; run: Run; busy: boolean }) {
  const navigate = useNavigate()
  const [discarding, setDiscarding] = useState(false)
  const [reason, setReason] = useState('')
  const [confirm, confirmDialog] = useConfirm()
  const evaluated = candidate.evaluationScore !== null
  const hired = candidate.status === 'hired'
  const canRemove = item.canAddCandidates && candidate.status === 'pending'
  const canRecord = item.canEvaluate && candidate.status === 'shortlisted' && !evaluated
  const canHire = item.canHire && candidate.status === 'selected'
  const choose = item.canChooseCandidates
  const slotsTaken = item.candidateSummary.selected + item.candidateSummary.hired >= item.positions
  const canSelect = choose && candidate.status === 'shortlisted' && evaluated
  const canDiscard = choose && candidate.status !== 'discarded' && !hired
  const canUndo = choose && candidate.status !== 'pending' && !evaluated

  if (hired) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted">
          {/* La hora va al final y sin punto: ya termina en «a.m.» / «p.m.». */}
          Su ficha ya está creada en Empleados.{candidate.hiredAt ? ` Contratado el ${formatMoment(candidate.hiredAt)}` : ''}
        </p>
        {candidate.hiredEmployeeId !== null && (
          <Link to={`/empleados/${candidate.hiredEmployeeId}`} className={buttonClasses({ variant: 'secondary' })}>
            <UserCheck size={16} aria-hidden="true" />
            Ver ficha{candidate.hiredEmployeeNumber ? ` (${candidate.hiredEmployeeNumber})` : ''}
          </Link>
        )}
      </div>
    )
  }

  if (item.stage === 'filled') {
    return <p className="text-sm text-muted">La vacante ya está cubierta; no admite más cambios.</p>
  }

  if (discarding) {
    const submit = (event: FormEvent) => {
      event.preventDefault()
      void run(() => hiringApi.discard(item.id, candidate.linkId, reason.trim()))
    }
    return (
      <form onSubmit={submit} className="flex flex-col gap-3">
        <Field label="Motivo del descarte" id="candidate-discard" required>
          <Textarea maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => setDiscarding(false)}>
            Volver
          </Button>
          <Button type="submit" variant="danger" loading={busy} disabled={!reason.trim()}>
            Descartar candidato
          </Button>
        </div>
      </form>
    )
  }

  const remove = async () => {
    const confirmed = await confirm({
      title: `¿Quitar a ${candidate.fullName} de esta vacante?`,
      description: 'Deja de estar en el proceso de esta vacante, pero sigue en el Banco de Talentos.',
      confirmLabel: 'Quitar de la vacante',
      tone: 'danger',
    })
    if (!confirmed) return
    const ok = await run(() => hiringApi.removeCandidate(item.id, candidate.linkId))
    if (ok) void navigate(`/contratacion/${item.id}`, { replace: true })
  }

  const select = async () => {
    const ok = await confirm({
      title: `¿Elegir a ${candidate.fullName} para contratar?`,
      description: 'RRHH formalizará su alta en esta vacante.',
      confirmLabel: 'Elegir para contratar',
    })
    if (!ok) return
    void run(() => hiringApi.selectCandidate(item.id, candidate.linkId))
  }

  if (!canRecord && !canHire && !canSelect && !canDiscard && !canUndo && !canRemove) {
    const waiting =
      candidate.status === 'pending'
        ? 'Lo revisa quien pidió la vacante.'
        : candidate.status === 'shortlisted' && !evaluated
          ? 'RRHH registrará su evaluación técnica.'
          : candidate.status === 'shortlisted'
            ? 'Quien pidió la vacante decide con el resultado de la evaluación.'
            : candidate.status === 'selected'
              ? 'Elegido para contratar: RRHH creará su ficha de empleado.'
              : 'Descartado.'
    return <p className="text-sm text-muted">{waiting}</p>
  }

  return (
    <div className="flex flex-col gap-2">
      {confirmDialog}
      {canRecord && <EvaluationFormCard item={item} candidate={candidate} run={run} busy={busy} />}
      {canHire && <HireFormCard item={item} candidate={candidate} run={run} busy={busy} />}
      {choose && candidate.status === 'pending' && (
        <Button loading={busy} onClick={() => void run(() => hiringApi.shortlist(item.id, candidate.linkId))}>
          Pasa a evaluación
        </Button>
      )}
      {choose && candidate.status === 'shortlisted' && !evaluated && (
        <p className="text-sm text-muted">Está en evaluación: RRHH registrará el resultado.</p>
      )}
      {canSelect && !slotsTaken && (
        <Button loading={busy} onClick={() => void select()}>
          Elegir para contratar
        </Button>
      )}
      {canSelect && slotsTaken && (
        <p className="text-xs text-muted">Ya hay candidatos elegidos o contratados para todas las plazas de esta vacante.</p>
      )}
      {choose && candidate.status === 'selected' && !canHire && (
        <p className="text-sm text-muted">Elegido para contratar: RRHH formalizará el alta y creará su ficha.</p>
      )}
      {canDiscard && (
        <Button variant="secondary" disabled={busy} onClick={() => setDiscarding(true)}>
          Descartar
        </Button>
      )}
      {canUndo && (
        <Button variant="secondary" loading={busy} onClick={() => void run(() => hiringApi.undoChoice(item.id, candidate.linkId))}>
          Deshacer decisión
        </Button>
      )}
      {canRemove && (
        <Button variant="secondary" disabled={busy} onClick={() => void remove()}>
          Quitar de la vacante
        </Button>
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
  usePageLabel(candidate?.fullName)

  return (
    <Page width="wide">
      <PageHeader
        eyebrow="CONTRATACIÓN"
        title="Candidato"
        subtitle={item ? `${item.folio} · ${item.jobTitle}` : undefined}
        back={`/contratacion/${id}`}
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {actionError && <Alert tone="danger">{actionError}</Alert>}
      {!item && !error && <DetailSkeleton />}
      {item && !candidate && <Alert tone="danger">Este candidato ya no está en la vacante o no tienes acceso a él.</Alert>}

      {item && candidate && (
        <>
          <RequestHeader
            leading={<Avatar name={candidate.fullName} size="md" />}
            title={candidate.fullName}
            badge={
              <>
                <Badge tone={CANDIDATE_STATUS_TONES[candidate.status]}>{CANDIDATE_STATUS_LABELS[candidate.status]}</Badge>
                {candidate.evaluationScore !== null && <Badge tone="accent">Calificación {formatScore(candidate.evaluationScore)}</Badge>}
              </>
            }
            subtitle={[candidate.email, candidate.phone].filter(Boolean).join('  ·  ')}
          />

          <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
            <div className={`${CARD} grid grid-cols-1 content-start gap-x-10 gap-y-7 p-6 min-[700px]:grid-cols-2 min-[1000px]:col-span-2`}>
              <DetailSection title="Contacto">
                <DetailRow label="Correo" value={candidate.email} />
                <DetailRow label="Teléfono" value={candidate.phone} />
                <DetailRow label="Origen" value={SOURCE_LABELS[candidate.source]} />
              </DetailSection>
              <DetailSection title="Evaluación técnica">
                <DetailRow label="Calificación" value={candidate.evaluationScore !== null ? formatScore(candidate.evaluationScore) : null} />
                <DetailRow label="Registrada por" value={candidate.evaluatedByName} />
                <DetailRow label="Fecha" value={candidate.evaluatedAt ? formatMoment(candidate.evaluatedAt) : null} />
              </DetailSection>
              <DetailSection title="Perfil">
                <DetailRow label="Escolaridad" value={candidate.education} />
              </DetailSection>
              {candidate.status === 'hired' && (
                <DetailSection title="Contratación">
                  <DetailRow
                    label="Ficha de empleado"
                    value={
                      candidate.hiredEmployeeId !== null ? (
                        <Link to={`/empleados/${candidate.hiredEmployeeId}`} className="font-semibold text-accent hover:underline">
                          {candidate.hiredEmployeeNumber ?? `#${candidate.hiredEmployeeId}`}
                        </Link>
                      ) : null
                    }
                  />
                  <DetailRow label="Contratado por" value={candidate.hiredByName} />
                  <DetailRow label="Fecha" value={candidate.hiredAt ? formatMoment(candidate.hiredAt) : null} />
                </DetailSection>
              )}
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
    </Page>
  )
}
