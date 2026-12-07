import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import { profilesApi, type JobProfileDetail, type JobProfileInput } from './api.ts'
import { Alert, Button, buttonClasses, CARD, Field, Input, PageHeader, PageSkeleton, Select, Textarea } from '../../ui/index.ts'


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
      <h2 className="text-overline text-secondary uppercase">{title}</h2>
      <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 min-[650px]:grid-cols-2">{children}</div>
    </section>
  )
}

// Alta y edición de un perfil de puesto en sus 6 secciones. Solo RRHH.
export default function ProfileFormPage() {
  const params = useParams()
  const id = params.id === undefined ? null : Number(params.id)
  const navigate = useNavigate()
  const backTo = id === null ? '/perfiles/catalogo' : `/perfiles/${id}`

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
      <div className="mx-auto max-w-page px-4 py-6 text-text">
        <Alert tone="danger">{loadError}</Alert>
      </div>
    )
  }
  if (!form) return <PageSkeleton />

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
    <form onSubmit={(event) => void submit(event)} className="mx-auto max-w-page px-4 py-6 text-text min-[700px]:px-8">
      <PageHeader eyebrow="PERFILES DE PUESTO" title={id === null ? 'Nuevo perfil de puesto' : 'Editar perfil de puesto'} subtitle="Los requisitos se reutilizan al pedir una vacante en Contratación." back={backTo} />

      <div className="mt-4 flex flex-col gap-4">
        <FormSection title="1. Identificación">
          <Field label="Nombre del puesto" id="prof-title" required>
            <Input maxLength={100} value={form.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field label="Departamento" id="prof-dept" required>
            <Select value={form.departmentId} onChange={(e) => set('departmentId', e.target.value)}>
              <option value="">Elige el departamento</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>{dept.name}</option>
              ))}
            </Select>
          </Field>
          <Field label="Área" id="prof-area">
            <Input maxLength={100} value={form.area} onChange={(e) => set('area', e.target.value)} />
          </Field>
          <Field label="Reporta a" id="prof-reports">
            <Input maxLength={100} value={form.reportsTo} onChange={(e) => set('reportsTo', e.target.value)} />
          </Field>
          <Field label="Nivel jerárquico" id="prof-level">
            <Input
              maxLength={60}
              placeholder="Ej. Operativo, Técnico, Jefatura, Gerencia"
              value={form.hierarchyLevel}
              onChange={(e) => set('hierarchyLevel', e.target.value)}
            />
          </Field>
          {id !== null && (
            <Field label="Estatus" id="prof-status">
              <Select value={form.isActive ? 'active' : 'inactive'} onChange={(e) => set('isActive', e.target.value === 'active')}>
                <option value="active">Activo</option>
                <option value="inactive">Inactivo</option>
              </Select>
            </Field>
          )}
        </FormSection>

        <FormSection title="2. Objetivo del puesto">
          <Field label="Propósito principal del puesto" id="prof-objective" required className="min-[650px]:col-span-2">
            <Textarea
              maxLength={1000}
              value={form.objective}
              onChange={(e) => set('objective', e.target.value)}
            />
          </Field>
        </FormSection>

        <FormSection title="3. Funciones principales">
          <Field label="Responsabilidades clave" id="prof-functions" required className="min-[650px]:col-span-2">
            <Textarea
              maxLength={3000}
              rows={5}
              placeholder="1. …&#10;2. …"
              value={form.mainFunctions}
              onChange={(e) => set('mainFunctions', e.target.value)}
            />
          </Field>
        </FormSection>

        <FormSection title="4. Requisitos">
          <Field label="Escolaridad requerida" id="prof-education" required>
            <Textarea maxLength={500} rows={2} value={form.education} onChange={(e) => set('education', e.target.value)} />
          </Field>
          <Field label="Experiencia requerida" id="prof-experience" required>
            <Textarea maxLength={500} rows={2} value={form.experience} onChange={(e) => set('experience', e.target.value)} />
          </Field>
          <Field label="Conocimientos técnicos" id="prof-tech" required className="min-[650px]:col-span-2">
            <Textarea
              maxLength={1000}
              value={form.technicalKnowledge}
              onChange={(e) => set('technicalKnowledge', e.target.value)}
            />
          </Field>
          <Field label="Idiomas requeridos" id="prof-lang" className="min-[650px]:col-span-2">
            <Input maxLength={300} value={form.languages} onChange={(e) => set('languages', e.target.value)} />
          </Field>
        </FormSection>

        <FormSection title="5. Competencias">
          <Field label="Habilidades blandas y técnicas" id="prof-comp" className="min-[650px]:col-span-2">
            <Textarea maxLength={2000} value={form.competencies} onChange={(e) => set('competencies', e.target.value)} />
          </Field>
        </FormSection>

        <FormSection title="6. Condiciones de trabajo">
          <Field label="Horario" id="prof-schedule">
            <Input maxLength={300} value={form.workSchedule} onChange={(e) => set('workSchedule', e.target.value)} />
          </Field>
          <Field label="Ubicación" id="prof-location">
            <Input maxLength={300} value={form.location} onChange={(e) => set('location', e.target.value)} />
          </Field>
          <Field label="Viajes requeridos" id="prof-travel" className="min-[650px]:col-span-2">
            <Input maxLength={300} value={form.travelRequired} onChange={(e) => set('travelRequired', e.target.value)} />
          </Field>
          <Field label="Posibles riesgos laborales" id="prof-risks" className="min-[650px]:col-span-2">
            <Textarea maxLength={1000} rows={2} value={form.occupationalRisks} onChange={(e) => set('occupationalRisks', e.target.value)} />
          </Field>
        </FormSection>

        {formError && <Alert tone="danger">{formError}</Alert>}

        <div className="flex justify-end gap-2">
          <Link to={backTo} className={buttonClasses({ variant: 'secondary' })}>Cancelar</Link>
          <Button type="submit"  loading={saving}>
            Guardar perfil
          </Button>
        </div>
      </div>
    </form>
  )
}
