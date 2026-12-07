import { ExternalLink, Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import { onboardingApi, type MaterialProfileOption, type OnboardingMaterial } from './api.ts'
import {
  Alert,
  Button,
  buttonClasses,
  CARD,
  Field,
  formatMoment,
  Input,
  PageHeader,
  PageSkeleton,
  Select,
  Textarea,
  useConfirm,
} from '../../ui/index.ts'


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
  const [confirm, confirmDialog] = useConfirm()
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
      <div className="mx-auto max-w-form px-4 py-6 text-text">
        <Alert tone="danger">{loadError}</Alert>
      </div>
    )
  }
  if (!form) return <PageSkeleton />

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
    if (!(await confirm({ title: `¿Eliminar el material «${material.title}»?`, description: 'Se quita del catálogo de inducción y no se puede recuperar.', confirmLabel: 'Eliminar material', tone: 'danger' }))) return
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
    <form onSubmit={(event) => void submit(event)} className="mx-auto max-w-form px-4 py-6 text-text min-[700px]:px-8">
      {confirmDialog}
      <PageHeader eyebrow="ONBOARDING" title={id === null ? 'Nuevo material' : 'Editar material'} back={backTo} />

      <section className={`${CARD} mt-4 grid grid-cols-1 gap-x-4 gap-y-3 p-5 min-[650px]:grid-cols-2 min-[700px]:p-6`}>
        <Field label="Título" id="mat-title" required className="min-[650px]:col-span-2">
          <Input
            maxLength={150}
            placeholder="Ej. Reglamento interior de trabajo"
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
          />
        </Field>
        <Field
          label="Enlace"
          id="mat-url"
          required
          hint="Documento de SharePoint u OneDrive, video, presentación… Debe empezar por https://. Subir archivos estará disponible más adelante."
          className="min-[650px]:col-span-2"
        >
          <Input
            type="url"
            maxLength={1000}
            placeholder="https://…"
            value={form.url}
            onChange={(e) => set('url', e.target.value)}
          />
        </Field>
        <Field label="Descripción" id="mat-description" className="min-[650px]:col-span-2">
          <Textarea
            maxLength={1000}
            placeholder="Qué debe revisar el colaborador y por qué"
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </Field>
        <Field label="Para quién" id="mat-profile">
          <Select value={form.jobProfileId} onChange={(e) => set('jobProfileId', e.target.value)}>
            <option value="">General · todos los puestos</option>
            {profileChoices.map((profile) => (
              <option key={profile.id} value={profile.id}>
                {profile.departmentName ? `${profile.title} · ${profile.departmentName}` : profile.title}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Estatus" id="mat-status" hint="Solo los activos se asignan a los nuevos onboardings.">
          <Select
            value={form.isActive ? 'active' : 'inactive'}
            onChange={(e) => set('isActive', e.target.value === 'active')}
          >
            <option value="active">Activo</option>
            <option value="inactive">Inactivo</option>
          </Select>
        </Field>
        {material && (
          <p className="text-xs text-muted min-[650px]:col-span-2">Última modificación: {formatMoment(material.updatedAt)}</p>
        )}
      </section>

      {formError && <Alert tone="danger" className="mt-4">{formError}</Alert>}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {material && (
            <>
              <a href={material.url} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: 'secondary' })}>
                <ExternalLink size={16} aria-hidden="true" /> Abrir enlace
              </a>
              <Button variant="danger-outline" disabled={saving} onClick={() => void remove()}>
                <Trash2 size={16} aria-hidden="true" /> Eliminar
              </Button>
            </>
          )}
        </div>
        <div className="flex gap-2">
          <Link to={backTo} className={buttonClasses({ variant: 'secondary' })}>Cancelar</Link>
          <Button type="submit" loading={saving}>
            Guardar material
          </Button>
        </div>
      </div>
    </form>
  )
}
