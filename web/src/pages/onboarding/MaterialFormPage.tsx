import { ArrowLeft, ExternalLink, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL, messageOf } from '../admin/ui.ts'
import { formatMoment } from '../shared/format.ts'
import { CARD } from '../shared/requests.tsx'
import { onboardingApi, type MaterialProfileOption, type OnboardingMaterial } from './api.ts'

const TEXTAREA = `${INPUT} h-auto py-2`

interface FormState {
  title: string
  description: string
  url: string
  /** '' = general. */
  jobProfileId: string
  isActive: boolean
}

const EMPTY: FormState = { title: '', description: '', url: '', jobProfileId: '', isActive: true }

const fromMaterial = (m: OnboardingMaterial): FormState => ({
  title: m.title,
  description: m.description ?? '',
  url: m.url,
  jobProfileId: m.jobProfileId === null ? '' : String(m.jobProfileId),
  isActive: m.isActive,
})

// Alta y edición de un material de onboarding (enlace). Solo RRHH.
export default function MaterialFormPage() {
  const params = useParams()
  const id = params.id === undefined ? null : Number(params.id)
  const location = useLocation()
  const navigate = useNavigate()
  const backTo = (location.state as { from?: string } | null)?.from ?? '/onboarding'

  const [form, setForm] = useState<FormState | null>(id === null ? EMPTY : null)
  const [material, setMaterial] = useState<OnboardingMaterial | null>(null)
  const [profiles, setProfiles] = useState<MaterialProfileOption[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([onboardingApi.materialOptions(), id === null ? null : onboardingApi.material(id)])
      .then(([options, existing]) => {
        if (cancelled) return
        setProfiles(options.jobProfiles)
        if (existing) {
          setMaterial(existing)
          setForm(fromMaterial(existing))
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-6 text-text">
        <p className={ERROR_BOX}>{loadError}</p>
      </div>
    )
  }
  if (!form) return null

  // Si el perfil del material ya no está activo, se sigue mostrando para no perderlo al editar.
  const profileChoices =
    material?.jobProfileId && !profiles.some((p) => p.id === material.jobProfileId)
      ? [
          ...profiles,
          { id: material.jobProfileId, title: `${material.jobProfileTitle ?? 'Perfil'} (inactivo)`, departmentName: material.departmentName ?? '' },
        ]
      : profiles

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) => setForm((prev) => (prev ? { ...prev, [field]: value } : prev))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const payload = { ...form, jobProfileId: form.jobProfileId === '' ? null : Number(form.jobProfileId) }
      if (id === null) await onboardingApi.createMaterial(payload)
      else await onboardingApi.updateMaterial(id, payload)
      void navigate(backTo)
    } catch (cause) {
      setFormError(messageOf(cause))
      setSaving(false)
    }
  }

  const remove = async () => {
    if (id === null || !material) return
    if (!window.confirm(`¿Eliminar el material «${material.title}»?`)) return
    setSaving(true)
    setFormError(null)
    try {
      await onboardingApi.removeMaterial(id)
      void navigate(backTo, { replace: true })
    } catch (cause) {
      setFormError(messageOf(cause))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mx-auto max-w-3xl px-4 py-6 text-text min-[700px]:px-8">
      <div className="flex items-center gap-3">
        <Link
          to={backTo}
          aria-label="Volver"
          title="Volver"
          className="rounded-lg p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={20} />
        </Link>
        <div>
          <p className="text-[13px] font-bold text-accent">ONBOARDING</p>
          <h1 className="text-xl font-bold">{id === null ? 'Nuevo material' : 'Editar material'}</h1>
        </div>
      </div>

      <section className={`${CARD} mt-4 grid grid-cols-1 gap-x-4 gap-y-3 p-5 min-[650px]:grid-cols-2 min-[700px]:p-6`}>
        <div className="min-[650px]:col-span-2">
          <label className={LABEL} htmlFor="mat-title">Título *</label>
          <input
            id="mat-title"
            required
            maxLength={150}
            placeholder="Ej. Reglamento interior de trabajo"
            className={INPUT}
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </div>
        <div className="min-[650px]:col-span-2">
          <label className={LABEL} htmlFor="mat-url">Enlace *</label>
          <input
            id="mat-url"
            type="url"
            required
            maxLength={1000}
            placeholder="https://…"
            className={INPUT}
            value={form.url}
            onChange={(e) => set('url', e.target.value)}
          />
          <p className="mt-1 text-xs text-muted">
            Documento de SharePoint u OneDrive, video, presentación… Debe empezar por https://. Subir archivos estará disponible más adelante.
          </p>
        </div>
        <div className="min-[650px]:col-span-2">
          <label className={LABEL} htmlFor="mat-description">Descripción</label>
          <textarea
            id="mat-description"
            maxLength={1000}
            rows={3}
            placeholder="Qué debe revisar el colaborador y por qué"
            className={TEXTAREA}
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </div>
        <div>
          <label className={LABEL} htmlFor="mat-profile">Para quién</label>
          <select id="mat-profile" className={INPUT} value={form.jobProfileId} onChange={(e) => set('jobProfileId', e.target.value)}>
            <option value="">General · todos los puestos</option>
            {profileChoices.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.departmentName ? `${profile.title} · ${profile.departmentName}` : profile.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={LABEL} htmlFor="mat-status">Estatus</label>
          <select
            id="mat-status"
            className={INPUT}
            value={form.isActive ? 'active' : 'inactive'}
            onChange={(e) => set('isActive', e.target.value === 'active')}
          >
            <option value="active">Activo</option>
            <option value="inactive">Inactivo</option>
          </select>
          <p className="mt-1 text-xs text-muted">Solo los activos se asignan a los nuevos onboardings.</p>
        </div>
        {material && (
          <p className="text-xs text-muted min-[650px]:col-span-2">Última modificación: {formatMoment(material.updatedAt)}</p>
        )}
      </section>

      {formError && <p role="alert" className={`${ERROR_BOX} mt-4`}>{formError}</p>}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {material && (
            <>
              <a href={material.url} target="_blank" rel="noopener noreferrer" className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}>
                <ExternalLink size={16} aria-hidden="true" /> Abrir enlace
              </a>
              <button type="button" disabled={saving} onClick={() => void remove()} className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}>
                <Trash2 size={16} aria-hidden="true" /> Eliminar
              </button>
            </>
          )}
        </div>
        <div className="flex gap-2">
          <Link to={backTo} className={`${BUTTON_SECONDARY} flex items-center`}>Cancelar</Link>
          <button type="submit" className={BUTTON_PRIMARY} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar material'}
          </button>
        </div>
      </div>
    </form>
  )
}
