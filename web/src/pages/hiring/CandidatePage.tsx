import { ArrowLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Avatar } from '../admin/EmployeesTab.tsx'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL } from '../admin/ui.ts'
import { CARD, ProgressTimeline, Row, Section, SideCard, TextSection, type ProgressItem } from '../shared/requests.tsx'
import { hiringApi, SOURCE_LABELS, type Candidate, type Hiring } from './api.ts'
import { CandidateStatusBadge } from './parts.tsx'
import { useHiring, type Run } from './useHiring.ts'

/** Seguimiento del candidato en la vacante: lo agregó RRHH y lo revisa quien pidió la vacante. */
function progressOf(candidate: Candidate): ProgressItem[] {
  const decided = candidate.status !== 'pending'
  return [
    { key: 'added', label: 'Agregado por RRHH', state: 'done', byName: candidate.addedByName, at: candidate.addedAt, note: null },
    {
      key: 'review',
      label: candidate.status === 'shortlisted' ? 'Pasa a evaluación' : candidate.status === 'discarded' ? 'Descartado' : 'Revisión del responsable',
      state: candidate.status === 'discarded' ? 'rejected' : decided ? 'done' : 'current',
      byName: candidate.decidedByName,
      at: candidate.decidedAt,
      note: candidate.discardReason,
    },
    { key: 'evaluation', label: 'Evaluación técnica', state: candidate.status === 'discarded' ? 'skipped' : 'pending', byName: null, at: null, note: null },
  ]
}

function Actions({ item, candidate, run, busy }: { item: Hiring; candidate: Candidate; run: Run; busy: boolean }) {
  const navigate = useNavigate()
  const [discarding, setDiscarding] = useState(false)
  const [reason, setReason] = useState('')
  const canRemove = item.canAddCandidates && candidate.status === 'pending'

  if (!item.canChooseCandidates && !canRemove) {
    return (
      <p className="text-sm text-muted">
        {candidate.status === 'pending' ? 'Lo revisa quien pidió la vacante.' : 'Quien pidió la vacante ya lo revisó.'}
      </p>
    )
  }

  if (discarding) {
    const submit = (event: FormEvent) => {
      event.preventDefault()
      void run(() => hiringApi.discard(item.id, candidate.linkId, reason.trim()))
    }
    return (
      <form onSubmit={submit} className="flex flex-col gap-3">
        <div>
          <label className={LABEL} htmlFor="candidate-discard">Motivo del descarte</label>
          <textarea
            id="candidate-discard"
            required
            maxLength={1000}
            rows={3}
            className={`${INPUT} h-auto py-2`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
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

  return (
    <div className="flex flex-col gap-2">
      {item.canChooseCandidates && candidate.status === 'pending' && (
        <>
          <button type="button" className={BUTTON_PRIMARY} disabled={busy} onClick={() => void run(() => hiringApi.shortlist(item.id, candidate.linkId))}>
            {busy ? 'Guardando…' : 'Pasa a evaluación'}
          </button>
          <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => setDiscarding(true)}>
            Descartar
          </button>
        </>
      )}
      {item.canChooseCandidates && candidate.status !== 'pending' && (
        <>
          <p className="text-sm text-muted">Puedes deshacer tu decisión: el candidato vuelve a «Sin revisar».</p>
          <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => void run(() => hiringApi.undoChoice(item.id, candidate.linkId))}>
            {busy ? 'Guardando…' : 'Deshacer decisión'}
          </button>
        </>
      )}
      {canRemove && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => void remove()}>
          Quitar de la vacante
        </button>
      )}
    </div>
  )
}

// Candidato de una vacante: sus datos, el seguimiento y la decisión de quien pidió la vacante.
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
              <Section title="Perfil">
                <Row label="Escolaridad" value={candidate.education} />
              </Section>
              <div className="flex flex-col gap-7 min-[700px]:col-span-2">
                <TextSection title="Experiencia" text={candidate.experience ?? '—'} />
                {candidate.notes && <TextSection title="Notas de RRHH" text={candidate.notes} />}
              </div>
              <p className="text-xs text-muted min-[700px]:col-span-2">El CV se podrá adjuntar más adelante.</p>
            </div>

            <div className="flex flex-col gap-4">
              <SideCard title="Acciones">
                <Actions key={`${candidate.linkId}-${candidate.status}`} item={item} candidate={candidate} run={run} busy={busy} />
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
