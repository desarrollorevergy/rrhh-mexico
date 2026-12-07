import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import { hiringApi, MANUAL_SOURCES, SOURCE_LABELS, type CandidateInput, type CandidateSource, type TalentMatch } from './api.ts'
import { useHiring } from './useHiring.ts'
import {
  Alert,
  Button,
  buttonClasses,
  CARD,
  DetailSkeleton,
  Field,
  Input,
  Page,
  PageHeader,
  Select,
  Textarea,
} from '../../ui/index.ts'

const EMPTY: CandidateInput = { fullName: '', email: '', phone: '', education: '', experience: '', source: '', notes: '' }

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
      <Field label="Buscar en el Banco de Talentos" hint="Escribe al menos 2 letras del nombre, correo o teléfono.">
        <Input type="search" value={term} onChange={(event) => setTerm(event.target.value)} />
      </Field>
      {error && <Alert tone="danger">{error}</Alert>}
      {shown?.length === 0 && <p className="text-sm text-muted">No hay coincidencias en el banco. Dalo de alta como candidato nuevo.</p>}
      {shown?.map((match) => (
        <div key={match.id} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border p-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{match.fullName}</p>
            <p className="truncate text-xs text-muted">{[match.email, match.phone, match.education].filter(Boolean).join(' · ')}</p>
          </div>
          <Button loading={busyId === match.id} disabled={busyId !== null} onClick={() => void link(match.id)}>
            Agregar a la vacante
          </Button>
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
  // Tras el primer intento de guardar se marcan los campos que faltan (el botón nunca se desactiva).
  const [attempted, setAttempted] = useState(false)
  const errors = {
    name: form.fullName.trim() ? null : 'Escribe el nombre del candidato.',
    contact: hasContact ? null : 'Indica al menos un medio de contacto: correo o teléfono.',
    source: form.source ? null : 'Elige de dónde llegó.',
  }
  const show = (message: string | null) => (attempted ? message : null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setAttempted(true)
    if (Object.values(errors).some(Boolean)) return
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
    <form noValidate onSubmit={(event) => void submit(event)} className="grid gap-3 min-[600px]:grid-cols-2">
      <Field label="Nombre completo" id="candidate-name" required error={show(errors.name)} className="min-[600px]:col-span-2">
        <Input maxLength={200} value={form.fullName} onChange={set('fullName')} />
      </Field>
      <Field label="Correo" id="candidate-email">
        <Input type="email" maxLength={254} value={form.email} onChange={set('email')} />
      </Field>
      <Field label="Teléfono" id="candidate-phone">
        <Input type="tel" maxLength={20} value={form.phone} onChange={set('phone')} />
      </Field>
      <p className={`-mt-1 text-xs min-[600px]:col-span-2 ${show(errors.contact) ? 'font-medium text-danger-ink' : 'text-muted'}`}>
        Al menos un medio de contacto: correo o teléfono.
      </p>
      <Field label="¿De dónde llegó?" id="candidate-source" required error={show(errors.source)}>
        <Select value={form.source} onChange={set('source')}>
          <option value="">Elige el origen</option>
          {MANUAL_SOURCES.map((value: CandidateSource) => (
            <option key={value} value={value}>{SOURCE_LABELS[value]}</option>
          ))}
        </Select>
      </Field>
      <Field label="Escolaridad" id="candidate-education">
        <Input maxLength={500} value={form.education} onChange={set('education')} />
      </Field>
      <Field label="Experiencia resumida" id="candidate-experience" className="min-[600px]:col-span-2">
        <Textarea maxLength={1000} value={form.experience} onChange={set('experience')} />
      </Field>
      <Field label="Notas de RRHH" id="candidate-notes" className="min-[600px]:col-span-2">
        <Textarea maxLength={1000} rows={2} value={form.notes} onChange={set('notes')} />
      </Field>
      {error && <Alert tone="danger" className="min-[600px]:col-span-2">{error}</Alert>}
      <div className="flex justify-end min-[600px]:col-span-2">
        <Button type="submit" loading={saving}>
          Guardar y agregar a la vacante
        </Button>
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
    <Page width="form">
      <PageHeader
        eyebrow="CONTRATACIÓN"
        title="Agregar candidato"
        subtitle={item ? `${item.folio} · ${item.jobTitle}` : undefined}
        back={`/contratacion/${id}`}
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {!item && !error && <DetailSkeleton />}
      {item && !item.canAddCandidates && (
        <Alert tone="danger">Solo RRHH agrega candidatos, y solo a vacantes autorizadas por Dirección.</Alert>
      )}

      {item?.canAddCandidates && (
        <section className={`${CARD} flex flex-col gap-4 p-4`}>
          <div role="tablist" aria-label="Cómo agregar" className="grid grid-cols-2 gap-1 rounded-card bg-accent-soft p-1">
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
                className={`cursor-pointer rounded-control px-3 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-accent ${
                  tab === value ? 'bg-surface text-text shadow-card' : 'text-muted hover:text-text'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'bank' ? <FromBank hiringId={id} onDone={done} /> : <NewCandidate hiringId={id} onDone={done} />}
          <div className="flex justify-end">
            <Link to={`/contratacion/${id}`} className={buttonClasses({ variant: 'secondary' })}>Cancelar</Link>
          </div>
        </section>
      )}
    </Page>
  )
}
