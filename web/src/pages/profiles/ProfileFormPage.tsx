import { ArrowLeft } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL, messageOf } from '../admin/ui.ts'
import { CARD } from '../shared/requests.tsx'
import { profilesApi, type JobProfileDetail, type JobProfileInput } from './api.ts'

const TEXTAREA = `${INPUT} h-auto py-2`

const EMPTY: Omit<JobProfileInput, 'departmentId'> & { departmentId: string } = {
  title: '',
  departmentId: '',
  area: '',
  reportsTo: '',
  hierarchyLevel: '',
  objective: '',
  mainFunctions: '',
  education: '',
  experience: '',
  technicalKnowledge: '',
  languages: '',
  competencies: '',
  workSchedule: '',
  location: '',
  travelRequired: '',
  occupationalRisks: '',
  isActive: true,
}

type FormState = typeof EMPTY

function fromProfile(profile: JobProfileDetail): FormState {
  return {
    title: profile.title,
    departmentId: String(profile.departmentId),
    area: profile.area ?? '',
    reportsTo: profile.reportsTo ?? '',
    hierarchyLevel: profile.hierarchyLevel ?? '',
    objective: profile.objective,
    mainFunctions: profile.mainFunctions,
    education: profile.education,
    experience: profile.experience,
    technicalKnowledge: profile.technicalKnowledge,
    languages: profile.languages ?? '',
    competencies: profile.competencies ?? '',
    workSchedule: profile.workSchedule ?? '',
    location: profile.location ?? '',
    travelRequired: profile.travelRequired ?? '',
    occupationalRisks: profile.occupationalRisks ?? '',
    isActive: profile.isActive,
  }
}

function FormSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`${CARD} p-5 min-[700px]:p-6`}>
      <h2 className="text-xs font-bold tracking-wider text-secondary uppercase">{title}</h2>
      <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 min-[650px]:grid-cols-2">{children}</div>
    </section>
  )
}

// Alta y edición de un perfil de puesto en sus 6 secciones. Solo RRHH.
export default function ProfileFormPage() {
  const params = useParams()
  const id = params.id === undefined ? null : Number(params.id)
  const navigate = useNavigate()
  const backTo = id === null ? '/perfiles' : `/perfiles/${id}`

  const [form, setForm] = useState<FormState | null>(id === null ? EMPTY : null)
  const [departments, setDepartments] = useState<{ id: number; name: string }[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([profilesApi.options(), id === null ? null : profilesApi.get(id)])
      .then(([options, existing]) => {
        if (cancelled) return
        setDepartments(options.departments)
        if (existing) setForm(fromProfile(existing))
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
      <div className="mx-auto max-w-4xl px-4 py-6 text-text">
        <p className={ERROR_BOX}>{loadError}</p>
      </div>
    )
  }
  if (!form) return null

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) => setForm((prev) => (prev ? { ...prev, [field]: value } : prev))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const payload: JobProfileInput = { ...form, departmentId: Number(form.departmentId) }
      const saved = id === null ? await profilesApi.create(payload) : await profilesApi.update(id, payload)
      void navigate(`/perfiles/${saved.id}`)
    } catch (cause) {
      setFormError(messageOf(cause))
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="mx-auto max-w-4xl px-4 py-6 text-text min-[700px]:px-8">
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
          <p className="text-[13px] font-bold text-accent">PERFILES DE PUESTO</p>
          <h1 className="text-xl font-bold">{id === null ? 'Nuevo perfil de puesto' : 'Editar perfil de puesto'}</h1>
          <p className="text-xs text-muted">Los requisitos se reutilizan al pedir una vacante en Contratación.</p>
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-4">
        <FormSection title="1. Identificación">
          <div>
            <label className={LABEL} htmlFor="prof-title">Nombre del puesto *</label>
            <input id="prof-title" required maxLength={100} className={INPUT} value={form.title} onChange={(e) => set('title', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="prof-dept">Departamento *</label>
            <select id="prof-dept" required className={INPUT} value={form.departmentId} onChange={(e) => set('departmentId', e.target.value)}>
              <option value="">Elige el departamento</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>{dept.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={LABEL} htmlFor="prof-area">Área</label>
            <input id="prof-area" maxLength={100} className={INPUT} value={form.area} onChange={(e) => set('area', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="prof-reports">Reporta a</label>
            <input id="prof-reports" maxLength={100} className={INPUT} value={form.reportsTo} onChange={(e) => set('reportsTo', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="prof-level">Nivel jerárquico</label>
            <input
              id="prof-level"
              maxLength={60}
              placeholder="Ej. Operativo, Técnico, Jefatura, Gerencia"
              className={INPUT}
              value={form.hierarchyLevel}
              onChange={(e) => set('hierarchyLevel', e.target.value)}
            />
          </div>
          {id !== null && (
            <div>
              <label className={LABEL} htmlFor="prof-status">Estatus</label>
              <select id="prof-status" className={INPUT} value={form.isActive ? 'active' : 'inactive'} onChange={(e) => set('isActive', e.target.value === 'active')}>
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
              </select>
            </div>
          )}
        </FormSection>

        <FormSection title="2. Objetivo del puesto">
          <div className="min-[650px]:col-span-2">
            <label className={LABEL} htmlFor="prof-objective">Propósito principal del puesto *</label>
            <textarea
              id="prof-objective"
              required
              maxLength={1000}
              rows={3}
              className={TEXTAREA}
              value={form.objective}
              onChange={(e) => set('objective', e.target.value)}
            />
          </div>
        </FormSection>

        <FormSection title="3. Funciones principales">
          <div className="min-[650px]:col-span-2">
            <label className={LABEL} htmlFor="prof-functions">Responsabilidades clave *</label>
            <textarea
              id="prof-functions"
              required
              maxLength={3000}
              rows={5}
              placeholder="1. …&#10;2. …"
              className={TEXTAREA}
              value={form.mainFunctions}
              onChange={(e) => set('mainFunctions', e.target.value)}
            />
          </div>
        </FormSection>

        <FormSection title="4. Requisitos">
          <div>
            <label className={LABEL} htmlFor="prof-education">Escolaridad requerida *</label>
            <textarea id="prof-education" required maxLength={500} rows={2} className={TEXTAREA} value={form.education} onChange={(e) => set('education', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="prof-experience">Experiencia requerida *</label>
            <textarea id="prof-experience" required maxLength={500} rows={2} className={TEXTAREA} value={form.experience} onChange={(e) => set('experience', e.target.value)} />
          </div>
          <div className="min-[650px]:col-span-2">
            <label className={LABEL} htmlFor="prof-tech">Conocimientos técnicos *</label>
            <textarea
              id="prof-tech"
              required
              maxLength={1000}
              rows={3}
              className={TEXTAREA}
              value={form.technicalKnowledge}
              onChange={(e) => set('technicalKnowledge', e.target.value)}
            />
          </div>
          <div className="min-[650px]:col-span-2">
            <label className={LABEL} htmlFor="prof-lang">Idiomas requeridos</label>
            <input id="prof-lang" maxLength={300} className={INPUT} value={form.languages} onChange={(e) => set('languages', e.target.value)} />
          </div>
        </FormSection>

        <FormSection title="5. Competencias">
          <div className="min-[650px]:col-span-2">
            <label className={LABEL} htmlFor="prof-comp">Habilidades blandas y técnicas</label>
            <textarea id="prof-comp" maxLength={2000} rows={3} className={TEXTAREA} value={form.competencies} onChange={(e) => set('competencies', e.target.value)} />
          </div>
        </FormSection>

        <FormSection title="6. Condiciones de trabajo">
          <div>
            <label className={LABEL} htmlFor="prof-schedule">Horario</label>
            <input id="prof-schedule" maxLength={300} className={INPUT} value={form.workSchedule} onChange={(e) => set('workSchedule', e.target.value)} />
          </div>
          <div>
            <label className={LABEL} htmlFor="prof-location">Ubicación</label>
            <input id="prof-location" maxLength={300} className={INPUT} value={form.location} onChange={(e) => set('location', e.target.value)} />
          </div>
          <div className="min-[650px]:col-span-2">
            <label className={LABEL} htmlFor="prof-travel">Viajes requeridos</label>
            <input id="prof-travel" maxLength={300} className={INPUT} value={form.travelRequired} onChange={(e) => set('travelRequired', e.target.value)} />
          </div>
          <div className="min-[650px]:col-span-2">
            <label className={LABEL} htmlFor="prof-risks">Posibles riesgos laborales</label>
            <textarea id="prof-risks" maxLength={1000} rows={2} className={TEXTAREA} value={form.occupationalRisks} onChange={(e) => set('occupationalRisks', e.target.value)} />
          </div>
        </FormSection>

        {formError && <p role="alert" className={ERROR_BOX}>{formError}</p>}

        <div className="flex justify-end gap-2">
          <Link to={backTo} className={`${BUTTON_SECONDARY} flex items-center`}>Cancelar</Link>
          <button type="submit" className={BUTTON_PRIMARY} disabled={saving}>
            {saving ? 'Guardando…' : 'Guardar perfil'}
          </button>
        </div>
      </div>
    </form>
  )
}
