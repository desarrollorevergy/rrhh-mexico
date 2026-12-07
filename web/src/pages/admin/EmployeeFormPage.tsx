import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  BLOOD_TYPES,
  CONTRACT_TYPE_LABELS,
  employeesApi,
  MARITAL_STATUS_LABELS,
  type Department,
  type EmployeeFile,
  type EmployeeSummary,
  type Project,
} from './employees.ts'
import {
  Alert,
  Button,
  buttonClasses,
  CARD,
  ComboBox,
  DatePicker,
  Field,
  Input,
  Page,
  PageHeader,
  PageSkeleton,
  Select,
  type ComboBoxOption,
} from '../../ui/index.ts'
import { messageOf } from './ui.ts'
import { profilesApi, type JobProfileSummary } from '../profiles/api.ts'


/** Campos de texto del formulario: todos viajan como texto y la API los valida y normaliza. */
const TEXT_FIELDS = [
  'employeeNumber', 'fullName', 'email', 'jobTitle', 'jobProfileId', 'hireDate', 'imssEndDate', 'departmentId', 'supervisorId',
  'projectId', 'rfc', 'nss', 'curp', 'personalEmail', 'personalPhone', 'workPhone', 'maritalStatus',
  'emergencyContactName', 'emergencyContactPhone', 'bloodType', 'homeAddress', 'sizePants', 'sizeTshirt',
  'sizeShoes', 'sizeJacket', 'sizeShirt', 'contractType', 'contractStart', 'contractEnd',
] as const

type TextField = (typeof TEXT_FIELDS)[number]
type FormState = Record<TextField, string> & { isActive: boolean; criminalRecordLetter: boolean }

/** Opción de la lista de departamentos que abre el alta de uno nuevo. */
const NEW_DEPARTMENT = '__new__'

const ID_FIELDS: readonly TextField[] = ['departmentId', 'supervisorId', 'projectId', 'jobProfileId']

function emptyForm(): FormState {
  const text = Object.fromEntries(TEXT_FIELDS.map((field) => [field, ''])) as Record<TextField, string>
  return { ...text, isActive: true, criminalRecordLetter: false }
}

function toForm(employee: EmployeeFile): FormState {
  const text = Object.fromEntries(
    TEXT_FIELDS.map((field) => [field, employee[field] == null ? '' : String(employee[field])]),
  ) as Record<TextField, string>
  return { ...text, isActive: employee.isActive, criminalRecordLetter: employee.criminalRecordLetter ?? false }
}

function toBody(form: FormState): Record<string, unknown> {
  const body: Record<string, unknown> = { isActive: form.isActive, criminalRecordLetter: form.criminalRecordLetter }
  for (const field of TEXT_FIELDS) {
    const value = form[field].trim()
    body[field] = ID_FIELDS.includes(field) ? (value ? Number(value) : null) : value
  }
  return body
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className={`${CARD} p-5 min-[700px]:p-6`}>
      <h2 className="text-overline text-secondary uppercase">{title}</h2>
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-3 min-[600px]:grid-cols-2 min-[1000px]:grid-cols-3">{children}</div>
    </section>
  )
}

const WIDE = 'min-[600px]:col-span-2'

// Alta y edición del expediente de un empleado, con todos sus datos por secciones. Solo RRHH.
export default function EmployeeFormPage() {
  const params = useParams()
  const id = params.id === undefined ? null : Number(params.id)
  const navigate = useNavigate()

  const [form, setForm] = useState<FormState | null>(id === null ? emptyForm() : null)
  const [employees, setEmployees] = useState<EmployeeSummary[]>([])
  const [departments, setDepartments] = useState<Department[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [profiles, setProfiles] = useState<JobProfileSummary[]>([])
  const [newDepartment, setNewDepartment] = useState('')
  // Alta de un departamento nuevo abierta en lugar de la lista («Volver» la cierra sin cambiar nada).
  const [addingDepartment, setAddingDepartment] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      employeesApi.list(),
      employeesApi.departments(),
      employeesApi.projects(),
      profilesApi.list(),
      id === null ? null : employeesApi.get(id),
    ])
      .then(([employeeList, departmentList, projectList, profileList, employee]) => {
        if (cancelled) return
        setEmployees(employeeList)
        setDepartments(departmentList)
        // Si su analítica ya no está activa no viene en el catálogo: se añade para no perderla al guardar.
        const own =
          employee?.projectId && employee.projectCode && !projectList.some((project) => project.id === employee.projectId)
            ? [{ id: employee.projectId, code: employee.projectCode, name: employee.projectName, detail: null }]
            : []
        setProjects([...projectList, ...own])
        setProfiles(profileList.filter((item) => item.isActive || item.id === employee?.jobProfileId))
        if (employee) setForm(toForm(employee))
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const backTo = id === null ? '/empleados/lista' : `/empleados/${id}`

  if (loadError) {
    return (
      <Page width="page">
        <Alert tone="danger">{loadError}</Alert>
      </Page>
    )
  }
  if (!form) return <PageSkeleton />

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) =>
    setForm((current) => (current ? { ...current, [field]: value } : current))

  /** Campo de texto, fecha, correo o teléfono enlazado al formulario. */
  const input = (
    field: TextField,
    label: string,
    options: { type?: string; required?: boolean; maxLength?: number; wide?: boolean; hint?: string; upper?: boolean; placeholder?: string } = {},
  ) => (
    <Field
      label={label}
      id={`emp-${field}`}
      required={options.required}
      hint={options.hint}
      className={options.wide ? WIDE : undefined}
    >
      <Input
        type={options.type ?? 'text'}
        maxLength={options.maxLength}
        placeholder={options.placeholder}
        className={options.upper ? 'font-mono uppercase' : undefined}
        value={form[field]}
        onChange={(event) => set(field, options.upper ? event.target.value.toUpperCase() : event.target.value)}
      />
    </Field>
  )

  const select = (field: TextField, label: string, empty: string, choices: [value: string, label: string][], wide = false) => (
    <Field label={label} id={`emp-${field}`} className={wide ? WIDE : undefined}>
      <Select value={form[field]} onChange={(event) => set(field, event.target.value)}>
        <option value="">{empty}</option>
        {choices.map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </Select>
    </Field>
  )

  /** Catálogo largo (analítica, supervisor): lista con buscador. Borrar el texto deja el campo vacío. */
  const combo = (field: TextField, label: string, placeholder: string, choices: ComboBoxOption<string>[], wide = false) => (
    <Field label={label} id={`emp-${field}`} className={wide ? WIDE : undefined}>
      <ComboBox
        value={form[field] || null}
        options={choices}
        onChange={(key) => set(field, key ?? '')}
        placeholder={placeholder}
      />
    </Field>
  )

  const date = (field: TextField, label: string, hint?: string) => (
    <Field label={label} id={`emp-${field}`} hint={hint}>
      <DatePicker value={form[field]} onChange={(value) => set(field, value)} />
    </Field>
  )

  const addDepartment = async () => {
    const name = newDepartment.trim()
    if (!name) return
    setFormError(null)
    try {
      const created = await employeesApi.createDepartment(name)
      setDepartments((list) => [...list, created].sort((a, b) => a.name.localeCompare(b.name)))
      set('departmentId', created.id.toString())
      setNewDepartment('')
      setAddingDepartment(false)
    } catch (cause) {
      setFormError(messageOf(cause))
    }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    try {
      const saved = id === null ? await employeesApi.create(toBody(form)) : await employeesApi.update(id, toBody(form))
      void navigate(`/empleados/${saved.id}`)
    } catch (cause) {
      setFormError(messageOf(cause))
      setSaving(false)
    }
  }

  const indefinite = form.contractType === 'indefinido'

  return (
    <form onSubmit={(event) => void save(event)} className="mx-auto flex w-full max-w-page flex-col gap-4 px-4 py-6 text-text min-[700px]:px-8">
      <PageHeader
        eyebrow="FICHA DE EMPLEADO"
        title={id === null ? 'Nuevo empleado' : 'Editar expediente'}
        subtitle="Solo son obligatorios el número y el nombre; el correo de empresa enlaza su cuenta M365."
        back={backTo}
      />

      <div className="flex flex-col gap-4">
        <Section title="Datos generales">
          {input('employeeNumber', 'Núm. de empleado', { required: true, maxLength: 20 })}
          {input('fullName', 'Nombre completo', { required: true, maxLength: 200, wide: true })}
          {input('email', 'Email empresa', {
            type: 'email',
            maxLength: 254,
            wide: true,
            hint: 'Con este correo se enlaza su cuenta de Microsoft 365 con la ficha. Puede quedar vacío mientras IT la crea.',
          })}
          <Field label="Estatus" id="emp-status">
            <Select value={form.isActive ? 'active' : 'inactive'} onChange={(event) => set('isActive', event.target.value === 'active')}>
              <option value="active">Activo</option>
              <option value="inactive">Baja</option>
            </Select>
          </Field>
        </Section>

        <Section title="Datos laborales">
          <Field label="Perfil de puesto" id="emp-jobProfileId">
            <ComboBox
              value={form.jobProfileId || null}
              options={profiles.map((item) => ({ id: String(item.id), label: item.title, description: item.departmentName }))}
              placeholder="Sin perfil asignado"
              emptyText="Ningún perfil coincide con la búsqueda."
              onChange={(key) => {
                const value = key ?? ''
                const chosen = profiles.find((item) => String(item.id) === value)
                setForm((current) => {
                  if (!current) return current
                  return {
                    ...current,
                    jobProfileId: value,
                    jobTitle: !current.jobTitle.trim() && chosen ? chosen.title : current.jobTitle,
                    departmentId: !current.departmentId && chosen ? String(chosen.departmentId) : current.departmentId,
                  }
                })
              }}
            />
          </Field>
          {input('jobTitle', 'Puesto de trabajo', { maxLength: 100 })}
          {combo(
            'projectId',
            'Analítica',
            'Sin analítica: busca por código o nombre',
            projects.map((project) => ({ id: String(project.id), label: project.name ? `${project.code} · ${project.name}` : project.code })),
            true,
          )}
          {/* El alta de un departamento nuevo es una opción más de la lista: aparece donde se elige. */}
          <Field
            label="Departamento"
            id="emp-departmentId"
            hint={addingDepartment ? 'Escribe el nombre: se crea y queda elegido.' : undefined}
          >
            {!addingDepartment ? (
              <Select
                value={form.departmentId}
                onChange={(event) => {
                  if (event.target.value === NEW_DEPARTMENT) {
                    setNewDepartment('')
                    setAddingDepartment(true)
                  } else set('departmentId', event.target.value)
                }}
              >
                <option value="">Sin departamento</option>
                {departments.map((item) => (
                  <option key={item.id} value={String(item.id)}>{item.name}</option>
                ))}
                <option value={NEW_DEPARTMENT}>+ Añadir departamento…</option>
              </Select>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Input
                  autoFocus
                  className="basis-full"
                  maxLength={100}
                  placeholder="Nombre del departamento"
                  value={newDepartment}
                  onChange={(event) => setNewDepartment(event.target.value)}
                  onKeyDown={(event) => {
                    // Enter crea el departamento, no envía el formulario de la ficha.
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void addDepartment()
                    }
                  }}
                />
                <Button variant="secondary" disabled={!newDepartment.trim()} onClick={() => void addDepartment()}>
                  Añadir
                </Button>
                <Button variant="ghost" onClick={() => setAddingDepartment(false)}>
                  Volver
                </Button>
              </div>
            )}
          </Field>
          {combo(
            'supervisorId',
            'Supervisor / Responsable',
            'Sin supervisor: busca por nombre',
            employees
              .filter((item) => item.isActive && item.id !== id)
              .map((item) => ({ id: String(item.id), label: item.fullName, description: item.jobTitle ?? undefined })),
          )}
          {input('workPhone', 'Teléfono empresa', { type: 'tel', maxLength: 30 })}
        </Section>

        <Section title="Contrato e IMSS">
          {select('contractType', 'Tipo de contrato', 'Sin especificar', Object.entries(CONTRACT_TYPE_LABELS))}
          {date('contractStart', 'Inicio de contrato')}
          <Field
            label="Fin de contrato"
            id="emp-contractEnd"
            hint={indefinite ? 'Un contrato indefinido no tiene fecha de fin.' : undefined}
          >
            <DatePicker
              disabled={indefinite}
              min={form.contractStart || undefined}
              value={indefinite ? '' : form.contractEnd}
              onChange={(value) => set('contractEnd', value)}
            />
          </Field>
          {date('hireDate', 'Alta IMSS Revergy', 'De esta fecha sale la antigüedad para las vacaciones.')}
          {date('imssEndDate', 'Baja IMSS')}
        </Section>

        <Section title="Identificación" hint="Datos sensibles: solo los ven Recursos Humanos y el propio empleado.">
          {input('rfc', 'RFC', { maxLength: 15, upper: true, placeholder: '13 caracteres' })}
          {input('nss', 'NSS', { maxLength: 13, upper: true, placeholder: '11 dígitos' })}
          {input('curp', 'CURP', { maxLength: 20, upper: true, placeholder: '18 caracteres' })}
          <label className={`flex items-center gap-2 text-sm ${WIDE}`}>
            <input type="checkbox" className="size-4" checked={form.criminalRecordLetter} onChange={(event) => set('criminalRecordLetter', event.target.checked)} />
            Entregó la carta de no antecedentes penales
          </label>
        </Section>

        <Section title="Datos personales">
          {input('personalEmail', 'Email personal', { type: 'email', maxLength: 254 })}
          {input('personalPhone', 'Teléfono personal', { type: 'tel', maxLength: 30 })}
          {select('maritalStatus', 'Estado civil', 'Sin especificar', Object.entries(MARITAL_STATUS_LABELS))}
          {select('bloodType', 'Tipo de sangre', 'Sin especificar', BLOOD_TYPES.map((type) => [type, type]))}
          {input('homeAddress', 'Domicilio particular', { maxLength: 500, wide: true })}
        </Section>

        <Section title="En caso de emergencia">
          {input('emergencyContactName', 'Nombre del contacto', { maxLength: 200, wide: true })}
          {input('emergencyContactPhone', 'Teléfono del contacto', { type: 'tel', maxLength: 30 })}
        </Section>

        <Section title="Tallas">
          {input('sizePants', 'Pantalón', { maxLength: 20 })}
          {input('sizeTshirt', 'Playera', { maxLength: 20 })}
          {input('sizeShirt', 'Camisa', { maxLength: 20 })}
          {input('sizeShoes', 'Calzado', { maxLength: 20 })}
          {input('sizeJacket', 'Rompevientos y chamarra de frío', { maxLength: 20 })}
        </Section>
      </div>

      {formError && <Alert tone="danger">{formError}</Alert>}

      <div className="sticky bottom-0 flex justify-end gap-2 border-t border-border bg-bg py-3">
        <Link to={backTo} className={buttonClasses({ variant: 'secondary' })}>
          Cancelar
        </Link>
        <Button type="submit" loading={saving}>
          {id === null ? 'Crear empleado' : 'Guardar cambios'}
        </Button>
      </div>
    </form>
  )
}
