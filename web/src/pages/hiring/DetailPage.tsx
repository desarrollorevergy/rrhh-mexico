import { Briefcase, ChevronRight, ExternalLink, UserPlus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { usePageLabel } from '../../navigation/pageLabel.ts'
import {
  CANDIDATE_STATUS_LABELS,
  CANDIDATE_STATUS_TONES,
  type CandidateStatus,
  CONTRACT_LABELS,
  formatScore,
  type Hiring,
  hiringApi,
  positionsLabel,
  projectLabel,
  REASON_LABELS,
  SOURCE_LABELS,
  STAGE_LABELS,
  STAGE_TONES,
  summaryLabel,
} from './api.ts'
import { useHiring, type Run } from './useHiring.ts'
import {
  Alert,
  Badge,
  Button,
  buttonClasses,
  CARD,
  DetailRow,
  DetailSection,
  DetailSkeleton,
  Field,
  formatDate,
  formatMoment,
  Input,
  ListRow,
  Page,
  PageHeader,
  ProgressTimeline,
  RequestHeader,
  SideCard,
  Textarea,
  TextSection,
  useConfirm,
} from '../../ui/index.ts'

interface NextStep {
  linkId: number
  name: string
  action: string
}

/**
 * Qué le toca hacer con los candidatos a quien consulta una vacante autorizada, persona por persona,
 * para ir directo al candidato en lugar de buscarlo en la lista:
 *   RRHH: contratar a los elegidos y registrar la evaluación de los que pasan a evaluación.
 *   Quien la pidió: revisar los nuevos y decidir sobre los ya evaluados.
 */
function nextSteps(item: Hiring): NextStep[] {
  const steps: NextStep[] = []
  for (const candidate of item.candidates ?? []) {
    const evaluated = candidate.evaluatedAt !== null
    let action: string | null = null
    if (item.canHire && candidate.status === 'selected') action = 'Contratar y crear ficha'
    else if (item.canEvaluate && candidate.status === 'shortlisted' && !evaluated) action = 'Registrar evaluación'
    else if (item.canChooseCandidates && candidate.status === 'shortlisted' && evaluated) action = 'Elegir o descartar'
    else if (item.canChooseCandidates && candidate.status === 'pending') action = 'Revisar candidato'
    if (action) steps.push({ linkId: candidate.linkId, name: candidate.fullName, action })
  }
  return steps
}

function NextSteps({ item, steps }: { item: Hiring; steps: NextStep[] }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-muted">{steps.length === 1 ? 'Tienes un candidato pendiente:' : `Tienes ${steps.length} candidatos pendientes:`}</p>
      <ul className="flex flex-col gap-1.5">
        {steps.map((step) => (
          <li key={step.linkId}>
            <Link
              to={`/contratacion/${item.id}/candidatos/${step.linkId}`}
              className="flex items-center justify-between gap-2 rounded-control border border-border px-3 py-2 text-sm hover:border-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
            >
              <span className="min-w-0">
                <span className="block truncate font-semibold text-text">{step.name}</span>
                <span className="block text-xs text-accent">{step.action}</span>
              </span>
              <ChevronRight size={16} aria-hidden="true" className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Acciones de quien consulta: RRHH o Dirección deciden; quien la pidió cancela si nadie la ha tratado. */
function Actions({ item, run, busy }: { item: Hiring; run: Run; busy: boolean }) {
  const [mode, setMode] = useState<'none' | 'approve' | 'reject'>('none')
  const [text, setText] = useState('')
  const [confirm, confirmDialog] = useConfirm()
  const isHrStep = item.stage === 'pending_hr'

  if (!item.canDecide && !item.canCancel) {
    const steps = item.stage === 'authorized' ? nextSteps(item) : []
    if (steps.length > 0) return <NextSteps item={item} steps={steps} />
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
        <Field label={approving ? 'Comentario' : 'Motivo del rechazo'} optional={approving} required={!approving}>
          <Textarea maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setMode('none')
              setText('')
            }}
          >
            Volver
          </Button>
          <Button type="submit" variant={approving ? 'primary' : 'danger'} loading={busy} disabled={!approving && !text.trim()}>
            {approving ? (isHrStep ? 'Dar visto bueno' : 'Autorizar vacante') : 'Rechazar solicitud'}
          </Button>
        </div>
      </form>
    )
  }

  const cancel = async () => {
    const ok = await confirm({
      title: `¿Cancelar la solicitud ${item.folio}?`,
      description: 'La vacante deja de tramitarse y no se puede reactivar: habría que pedirla de nuevo.',
      confirmLabel: 'Cancelar solicitud',
      tone: 'danger',
    })
    if (ok) void run(() => hiringApi.cancel(item.id))
  }

  return (
    <div className="flex flex-col gap-2">
      {confirmDialog}
      {item.canDecide && (
        <>
          <Button disabled={busy} onClick={() => setMode('approve')}>
            {isHrStep ? 'Dar visto bueno' : 'Autorizar vacante'}
          </Button>
          <Button variant="danger-outline" disabled={busy} onClick={() => setMode('reject')}>
            Rechazar solicitud
          </Button>
        </>
      )}
      {item.canCancel && (
        <Button variant="ghost" disabled={busy} onClick={() => void cancel()}>
          Cancelar solicitud
        </Button>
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
      <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-2 rounded-card bg-accent-soft p-3">
        <Field label="Enlace del formulario de Microsoft Forms" hint="Pega el enlace para responder, no el de edición.">
          <Input type="url" maxLength={500} placeholder="https://forms.office.com/…" value={url} onChange={(event) => setUrl(event.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => setEditing(false)}>
            Volver
          </Button>
          <Button type="submit" loading={busy}>
            Guardar enlace
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-card bg-accent-soft px-3 py-2 text-sm">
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
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            {item.evaluationFormUrl ? 'Cambiar' : 'Poner enlace'}
          </Button>
        )}
      </span>
    </div>
  )
}

/** Candidatos agrupados por etapa, en el orden en que piden trabajo: primero lo que hay que decidir. */
const CANDIDATE_GROUPS: { id: string; label: string; statuses: CandidateStatus[]; collapsed?: boolean }[] = [
  { id: 'selected', label: 'Elegidos para contratar', statuses: ['selected'] },
  { id: 'shortlisted', label: 'En evaluación', statuses: ['shortlisted'] },
  { id: 'pending', label: 'Sin revisar', statuses: ['pending'] },
  { id: 'hired', label: 'Contratados', statuses: ['hired'] },
  { id: 'discarded', label: 'Descartados', statuses: ['discarded'], collapsed: true },
]

/** Candidatos de una vacante autorizada o cubierta. Dirección solo ve el resumen. */
function Candidates({ item, run, busy }: { item: Hiring; run: Run; busy: boolean }) {
  const summary = item.candidateSummary
  return (
    <section className={`${CARD} flex flex-col gap-3 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-overline text-secondary uppercase">Candidatos</h2>
          <p className="mt-0.5 text-sm text-muted">{summaryLabel(summary, item.positions)}</p>
        </div>
        {item.canAddCandidates && (
          <Link
            to={`/contratacion/${item.id}/candidatos/nuevo`}
            className={buttonClasses()}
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
      {CANDIDATE_GROUPS.map((group) => {
        const members = (item.candidates ?? []).filter((candidate) => group.statuses.includes(candidate.status))
        if (members.length === 0) return null
        const rows = members.map((candidate) => (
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
          />
        ))
        const heading = `${group.label} · ${members.length}`
        // Los descartados no piden nada: quedan plegados para no alargar la lista.
        return group.collapsed ? (
          <details key={group.id}>
            <summary className="cursor-pointer text-sm font-semibold text-secondary hover:text-text">{heading}</summary>
            <div className="mt-2 flex flex-col gap-2">{rows}</div>
          </details>
        ) : (
          <div key={group.id} className="flex flex-col gap-2">
            <h3>
              <Badge tone={CANDIDATE_STATUS_TONES[group.statuses[0]]}>{heading}</Badge>
            </h3>
            {rows}
          </div>
        )
      })}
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
  usePageLabel(item?.folio)

  return (
    <Page width="wide">
      <PageHeader eyebrow="CONTRATACIÓN" title="Solicitud de vacante" back={back} />

      {error && <Alert tone="danger">{error}</Alert>}
      {actionError && <Alert tone="danger">{actionError}</Alert>}
      {!item && !error && <DetailSkeleton />}

      {item && (
        <>
          <RequestHeader
            leading={
              <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                <Briefcase size={26} />
              </span>
            }
            folio={item.folio}
            title={item.jobTitle}
            badge={<Badge tone={STAGE_TONES[item.stage]}>{STAGE_LABELS[item.stage]}</Badge>}
            subtitle={[positionsLabel(item.positions), item.departmentName, projectLabel(item)].join('  ·  ')}
          />

          {rejected && (
            <Alert tone="danger">
              Rechazada por {rejected.label}
              {rejected.byName ? ` (${rejected.byName})` : ''}: {rejected.note}
            </Alert>
          )}
          {cancelled && <Alert tone="neutral">Cancelada por quien la pidió.</Alert>}
          {filled && (
            <Alert tone="info">
              Vacante cubierta{item.filledAt ? ` el ${formatMoment(item.filledAt)}` : ''} ({positionsLabel(item.positions)}).
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
            <div className="flex flex-col gap-4 min-[1000px]:col-span-2">
              {showCandidates && <Candidates item={item} run={run} busy={busy} />}

              <div className={`${CARD} grid grid-cols-1 content-start gap-x-10 gap-y-7 p-6 min-[700px]:grid-cols-2`}>
                <DetailSection title="Vacante">
                  <DetailRow label="Puesto" value={item.jobTitle} />
                  {item.jobProfileId !== null && (
                    <DetailRow
                      label="Perfil del catálogo"
                      value={
                        <Link to={`/perfiles/${item.jobProfileId}`} className="font-semibold text-accent hover:underline">
                          {item.jobProfileTitle ?? 'Ver perfil'}
                        </Link>
                      }
                    />
                  )}
                  <DetailRow label="Plazas" value={item.positions} />
                  {showCandidates && <DetailRow label="Plazas cubiertas" value={`${item.candidateSummary.hired} de ${item.positions}`} />}
                  <DetailRow label="Departamento" value={item.departmentName} />
                  <DetailRow label="Analítica" value={projectLabel(item)} />
                </DetailSection>
                <DetailSection title="Condiciones">
                  <DetailRow label="Motivo" value={REASON_LABELS[item.reason]} />
                  <DetailRow label="Tipo de contrato" value={CONTRACT_LABELS[item.contractType]} />
                  <DetailRow label="Fecha de ingreso" value={formatDate(item.startDate)} />
                  <DetailRow label="Solicitada por" value={item.requestedByName} />
                  <DetailRow label="Fecha de solicitud" value={formatMoment(item.createdAt)} />
                </DetailSection>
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
    </Page>
  )
}
