import { ArrowLeft } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL, messageOf } from '../admin/ui.ts'
import { CARD } from '../shared/requests.tsx'
import { hiringApi, MANUAL_SOURCES, SOURCE_LABELS, type CandidateInput, type CandidateSource, type TalentMatch } from './api.ts'
import { useHiring } from './useHiring.ts'

const EMPTY: CandidateInput = { fullName: '', email: '', phone: '', education: '', experience: '', source: '', notes: '' }
const TEXTAREA = `${INPUT} h-auto py-2`

/** Busca en el Banco de Talentos y vincula al candidato elegido. */
function FromBank({ hiringId, onDone }: { hiringId: number; onDone: () => void }) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<{ term: string; items: TalentMatch[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  // Busca al dejar de escribir.
  useEffect(() => {
    const clean = term.trim()
    if (clean.length < 2) return
    let cancelled = false
    const timer = setTimeout(() => {
      hiringApi.searchTalent(hiringId, clean).then(
        (items) => {
          if (!cancelled) setResults({ term: clean, items })
        },
        (cause: unknown) => {
          if (!cancelled) setError(messageOf(cause))
        },
      )
    }, 300)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [hiringId, term])

  const link = async (candidateId: number) => {
    setBusyId(candidateId)
    setError(null)
    try {
      await hiringApi.linkCandidate(hiringId, candidateId)
      onDone()
    } catch (cause) {
      setError(messageOf(cause))
      setBusyId(null)
    }
  }

  const clean = term.trim()
  const shown = clean.length >= 2 && results?.term === clean ? results.items : null

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        aria-label="Buscar en el Banco de Talentos"
        placeholder="Nombre, correo o teléfono (mínimo 2 letras)"
        className={INPUT}
        value={term}
        onChange={(event) => setTerm(event.target.value)}
      />
      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}
      {shown?.length === 0 && <p className="text-sm text-muted">No hay coincidencias en el banco. Dalo de alta como candidato nuevo.</p>}
      {shown?.map((match) => (
        <div key={match.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{match.fullName}</p>
            <p className="truncate text-xs text-muted">{[match.email, match.phone, match.education].filter(Boolean).join(' · ')}</p>
          </div>
          <button type="button" className={BUTTON_PRIMARY} disabled={busyId !== null} onClick={() => void link(match.id)}>
            {busyId === match.id ? 'Agregando…' : 'Agregar a la vacante'}
          </button>
        </div>
      ))}
    </div>
  )
}

/** Alta de un candidato nuevo: entra al Banco de Talentos y queda vinculado a la vacante. */
function NewCandidate({ hiringId, onDone }: { hiringId: number; onDone: () => void }) {
  const [form, setForm] = useState<CandidateInput>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (key: keyof CandidateInput) => (event: { target: { value: string } }) =>
    setForm((current) => ({ ...current, [key]: event.target.value }))
  const hasContact = Boolean(form.email.trim() || form.phone.trim())

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await hiringApi.addCandidate(hiringId, form)
      onDone()
    } catch (cause) {
      setError(messageOf(cause))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="grid gap-3 min-[600px]:grid-cols-2">
      <div className="min-[600px]:col-span-2">
        <label className={LABEL} htmlFor="candidate-name">Nombre completo</label>
        <input id="candidate-name" required maxLength={200} className={INPUT} value={form.fullName} onChange={set('fullName')} />
      </div>
      <div>
        <label className={LABEL} htmlFor="candidate-email">Correo</label>
        <input id="candidate-email" type="email" maxLength={254} className={INPUT} value={form.email} onChange={set('email')} />
      </div>
      <div>
        <label className={LABEL} htmlFor="candidate-phone">Teléfono</label>
        <input id="candidate-phone" type="tel" maxLength={20} className={INPUT} value={form.phone} onChange={set('phone')} />
      </div>
      <p className="-mt-1 text-xs text-muted min-[600px]:col-span-2">Al menos un medio de contacto: correo o teléfono.</p>
      <div>
        <label className={LABEL} htmlFor="candidate-source">¿De dónde llegó?</label>
        <select id="candidate-source" required className={INPUT} value={form.source} onChange={set('source')}>
          <option value="">Elige el origen</option>
          {MANUAL_SOURCES.map((value: CandidateSource) => (
            <option key={value} value={value}>{SOURCE_LABELS[value]}</option>
          ))}
        </select>
      </div>
      <div>
        <label className={LABEL} htmlFor="candidate-education">Escolaridad</label>
        <input id="candidate-education" maxLength={500} className={INPUT} value={form.education} onChange={set('education')} />
      </div>
      <div className="min-[600px]:col-span-2">
        <label className={LABEL} htmlFor="candidate-experience">Experiencia resumida</label>
        <textarea id="candidate-experience" maxLength={1000} rows={3} className={TEXTAREA} value={form.experience} onChange={set('experience')} />
      </div>
      <div className="min-[600px]:col-span-2">
        <label className={LABEL} htmlFor="candidate-notes">Notas de RRHH</label>
        <textarea id="candidate-notes" maxLength={1000} rows={2} className={TEXTAREA} value={form.notes} onChange={set('notes')} />
      </div>
      {error && <p role="alert" className={`${ERROR_BOX} min-[600px]:col-span-2`}>{error}</p>}
      <div className="flex justify-end min-[600px]:col-span-2">
        <button type="submit" className={BUTTON_PRIMARY} disabled={saving || !hasContact}>
          {saving ? 'Guardando…' : 'Guardar y agregar a la vacante'}
        </button>
      </div>
    </form>
  )
}

// RRHH agrega un candidato a una vacante autorizada: del Banco de Talentos o nuevo.
export default function AddCandidatePage() {
  const id = Number(useParams().id)
  const navigate = useNavigate()
  const { item, error } = useHiring(id)
  const [tab, setTab] = useState<'bank' | 'new'>('bank')
  const done = () => void navigate(`/contratacion/${id}`, { replace: true })

  return (
    <div className="mx-auto max-w-3xl px-3 py-4 text-text">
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
          <h1 className="text-xl font-bold">Agregar candidato</h1>
        </div>
      </div>

      {error && <p className={`${ERROR_BOX} mt-4`}>{error}</p>}
      {item && !item.canAddCandidates && (
        <p className={`${ERROR_BOX} mt-4`}>Solo RRHH agrega candidatos, y solo a vacantes autorizadas por Dirección.</p>
      )}

      {item?.canAddCandidates && (
        <section className={`${CARD} mt-4 flex flex-col gap-4 p-4`}>
          <div role="tablist" aria-label="Cómo agregar" className="grid grid-cols-2 gap-1 rounded-xl bg-accent-soft p-1">
            {(
              [
                ['bank', 'Del Banco de Talentos'],
                ['new', 'Candidato nuevo'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="tab"
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent ${
                  tab === value ? 'bg-surface text-text shadow-sm' : 'text-muted hover:text-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'bank' ? <FromBank hiringId={id} onDone={done} /> : <NewCandidate hiringId={id} onDone={done} />}
          <div className="flex justify-end">
            <Link to={`/contratacion/${id}`} className={`${BUTTON_SECONDARY} flex items-center`}>Cancelar</Link>
          </div>
        </section>
      )}
    </div>
  )
}
