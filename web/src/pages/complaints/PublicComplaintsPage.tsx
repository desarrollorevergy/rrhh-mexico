import { Check, Copy, Search, ShieldCheck } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import logo from '../../assets/revergy-logo.png'
import { ThemeToggle } from '../../layout/ThemeToggle.tsx'
import { messageOf } from '../admin/ui.ts'
import {
  publicComplaintsApi,
  STATUS_LABELS,
  STATUS_TONES,
  TYPE_LABELS,
  type ComplaintType,
  type PublicComplaint,
} from './api.ts'
import {
  Alert,
  Badge,
  Button,
  CARD,
  DetailRow,
  DetailSection,
  Eyebrow,
  Field,
  formatMoment,
  Input,
  Select,
  Textarea,
  TextSection,
} from '../../ui/index.ts'

const TYPES: ComplaintType[] = ['queja', 'sugerencia', 'denuncia_etica', 'denuncia_seguridad']

type Mode = 'submit' | 'lookup'

function SubmitTab({ onLookupFolio }: { onLookupFolio: (folio: string) => void }) {
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([])
  const [reportType, setReportType] = useState<ComplaintType>('queja')
  const [departmentId, setDepartmentId] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<PublicComplaint | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    publicComplaintsApi
      .options()
      .then((res) => {
        if (!cancelled) setDepartments(res.departments)
      })
      .catch(() => {
        // Si falla la carga opcional de departamentos, igual se puede enviar como General.
      })
    return () => {
      cancelled = true
    }
  }, [])

  const copyFolio = async (folio: string) => {
    try {
      await navigator.clipboard.writeText(folio)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      // Sin portapapeles disponible.
    }
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const saved = await publicComplaintsApi.submit({
        reportType,
        departmentId: departmentId ? Number(departmentId) : null,
        description,
      })
      setCreated(saved)
      setDescription('')
      setDepartmentId('')
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  if (created) {
    return (
      <div className={`${CARD} flex flex-col items-center gap-4 p-6 text-center min-[700px]:p-8`}>
        <span className="flex size-14 items-center justify-center rounded-full bg-success-soft text-success-ink">
          <Check size={28} aria-hidden="true" />
        </span>
        <div>
          <h2 className="text-xl font-bold">Tu registro fue enviado de forma anónima</h2>
          <p className="mt-1 text-sm text-muted">
            Guarda este folio único: es la única forma de consultar después el estatus y la respuesta dada a tu caso.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2 rounded-card border border-border bg-bg px-5 py-3">
          <span className="font-mono text-2xl font-bold tracking-wider text-accent">{created.folio}</span>
          <Button variant="secondary" onClick={() => void copyFolio(created.folio)}>
            {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
            {copied ? 'Copiado' : 'Copiar folio'}
          </Button>
        </div>

        <div className="mt-2 flex flex-wrap justify-center gap-2">
          <Button variant="secondary" onClick={() => onLookupFolio(created.folio)}>
            Consultar estatus de este folio
          </Button>
          <Button onClick={() => setCreated(null)}>
            Enviar otro registro
          </Button>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={(event) => void submit(event)} className={`${CARD} flex flex-col gap-4 p-5 min-[700px]:p-6`}>
      <div className="grid grid-cols-1 gap-4 min-[600px]:grid-cols-2">
        <Field label="Tipo de registro" id="complaint-type" required>
          <Select
            value={reportType}
            onChange={(event) => setReportType(event.target.value as ComplaintType)}
          >
            {TYPES.map((type) => (
              <option key={type} value={type}>{TYPE_LABELS[type]}</option>
            ))}
          </Select>
        </Field>

        <Field label="Departamento relacionado" id="complaint-dept" optional>
          <Select
            value={departmentId}
            onChange={(event) => setDepartmentId(event.target.value)}
          >
            <option value="">General / Sin especificar</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>{dept.name}</option>
            ))}
          </Select>
        </Field>
      </div>

      <Field
        label="Descripción detallada"
        id="complaint-description"
        required
        hint={<>Mínimo 10 caracteres ({description.trim().length} / 4000). La carga de archivos adjuntos estará disponible más adelante.</>}
      >
        <Textarea
          minLength={10}
          maxLength={4000}
          rows={6}
          placeholder="Describe qué ocurrió, cuándo o tu propuesta de mejora. Si deseas mantener el anonimato, evita incluir tu nombre en el texto."
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex justify-end">
        <Button type="submit" loading={saving} disabled={description.trim().length < 10}>
          Enviar de forma anónima
        </Button>
      </div>
    </form>
  )
}

function LookupTab({ initialFolio }: { initialFolio: string }) {
  const [folio, setFolio] = useState(initialFolio)
  const [result, setResult] = useState<PublicComplaint | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const runLookup = async (target: string) => {
    const clean = target.trim()
    if (!clean) return
    setLoading(true)
    setError(null)
    try {
      setResult(await publicComplaintsApi.lookup(clean))
    } catch (cause) {
      setResult(null)
      setError(messageOf(cause))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!initialFolio) return
    let cancelled = false
    publicComplaintsApi
      .lookup(initialFolio)
      .then((found) => {
        if (!cancelled) setResult(found)
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setResult(null)
          setError(messageOf(cause))
        }
      })
    return () => {
      cancelled = true
    }
  }, [initialFolio])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    void runLookup(folio)
  }

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className={`${CARD} flex flex-col gap-3 p-5 sm:flex-row sm:items-end`}>
        <Field label="Folio único" id="lookup-folio" required className="flex-1">
          <Input
            maxLength={20}
            placeholder="Ej. BQ-7K4M-9P2X" className="font-mono uppercase"
            value={folio}
            onChange={(event) => setFolio(event.target.value)}
          />
        </Field>
        <Button type="submit"  disabled={loading || !folio.trim()}>
          <Search size={16} aria-hidden="true" />
          {loading ? 'Buscando…' : 'Consultar folio'}
        </Button>
      </form>

      {error && <Alert tone="danger">{error}</Alert>}

      {result && (
        <div className={`${CARD} flex flex-col gap-6 p-6`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-tag border border-border px-2.5 py-1 font-mono text-sm font-bold">{result.folio}</span>
            <Badge tone={STATUS_TONES[result.status]}>
              {STATUS_LABELS[result.status]}
            </Badge>
          </div>

          <DetailSection title="Estado del caso">
            <DetailRow label="Tipo de registro" value={TYPE_LABELS[result.reportType]} />
            <DetailRow label="Departamento" value={result.departmentName ?? 'General / Sin especificar'} />
            <DetailRow label="Fecha de envío" value={formatMoment(result.createdAt)} />
            <DetailRow label="Última actualización" value={formatMoment(result.updatedAt)} />
          </DetailSection>

          <TextSection
            title="Respuesta / seguimiento de RRHH y Comité de Ética"
            text={result.resolution ?? 'Tu registro sigue en proceso de revisión; vuelve a consultar con este mismo folio más adelante.'}
          />
        </div>
      )}
    </div>
  )
}

// Página pública independiente: funciona sin inicio de sesión ni carga de usuario.
export default function PublicComplaintsPage() {
  const [params, setParams] = useSearchParams()
  const mode: Mode = params.get('modo') === 'consulta' ? 'lookup' : 'submit'
  const [lookupSeed, setLookupSeed] = useState('')

  const selectMode = (next: Mode, folio = '') => {
    setLookupSeed(folio)
    setParams(next === 'lookup' ? { modo: 'consulta' } : {}, { replace: true })
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg text-text">
      <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-border bg-surface px-4 min-[700px]:px-10">
        <div className="flex items-center gap-3">
          <span className="flex h-11 shrink-0 items-center rounded-control in-data-[theme=dark]:bg-white in-data-[theme=dark]:px-2">
            <img src={logo} alt="Revergy" className="h-11 w-[130px] object-contain" />
          </span>
          <span className="hidden rounded-full bg-accent-soft px-3 py-1 text-xs font-semibold text-accent sm:inline-flex">
            Canal confidencial y 100&nbsp;% anónimo
          </span>
        </div>
        <ThemeToggle />
      </header>

      <main className="mx-auto flex w-full max-w-form flex-1 flex-col gap-4 px-4 py-6 min-[700px]:px-8">
        <div>
          <Eyebrow always>ÉTICA Y TRANSPARENCIA</Eyebrow>
          <h1 className="text-page-title">Buzón de Quejas y Sugerencias</h1>
        </div>

        <div className="flex items-start gap-3 rounded-card border border-border bg-surface px-4 py-3 text-sm text-secondary">
          <ShieldCheck size={20} aria-hidden="true" className="mt-0.5 shrink-0 text-accent" />
          <p>
            Este buzón no requiere iniciar sesión y <strong>no registra tu identidad, correo electrónico ni dirección IP</strong>. Lo atienden
            únicamente Recursos Humanos y el Comité de Ética.
          </p>
        </div>

        <div role="tablist" className="flex gap-1 border-b border-border">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'submit'}
            onClick={() => selectMode('submit')}
            className={`-mb-px cursor-pointer border-b-2 px-4 py-2 text-sm font-semibold ${
              mode === 'submit' ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-text'
            }`}
          >
            Enviar registro
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'lookup'}
            onClick={() => selectMode('lookup')}
            className={`-mb-px cursor-pointer border-b-2 px-4 py-2 text-sm font-semibold ${
              mode === 'lookup' ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-text'
            }`}
          >
            Consultar folio
          </button>
        </div>

        {mode === 'submit' ? (
          <SubmitTab onLookupFolio={(folio) => selectMode('lookup', folio)} />
        ) : (
          <LookupTab key={lookupSeed} initialFolio={lookupSeed} />
        )}
      </main>
    </div>
  )
}
