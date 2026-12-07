import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import { CONTRACT_LABELS, hiringApi, REASON_LABELS, type ContractType, type HiringOptions, type HiringReason } from './api.ts'
import {
  Alert,
  Button,
  buttonClasses,
  CARD,
  ComboBox,
  DatePicker,
  DetailSkeleton,
  Field,
  formatDate,
  Input,
  Page,
  PageHeader,
  Select,
  Textarea,
} from '../../ui/index.ts'

/** Opción «sin perfil» del buscador de perfiles: el puesto y los requisitos se escriben a mano. */
const MANUAL = 'manual'

const SECTION_TITLE = 'text-overline text-secondary uppercase min-[600px]:col-span-2'

// Nueva solicitud de vacante: la piden el responsable y RRHH. Pasa por RRHH y después por Dirección.
export default function NewPage() {
  const navigate = useNavigate()
  const [options, setOptions] = useState<HiringOptions | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [jobProfileId, setJobProfileId] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [departmentId, setDepartmentId] = useState('')
  const [projectId, setProjectId] = useState('')
  const [positions, setPositions] = useState('1')
  const [reason, setReason] = useState<HiringReason | ''>('')
  const [contractType, setContractType] = useState<ContractType | ''>('')
  const [startDate, setStartDate] = useState('')
  const [education, setEducation] = useState('')
  const [experience, setExperience] = useState('')
  const [technicalKnowledge, setTechnicalKnowledge] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    hiringApi
      .options()
      .then((result) => {
        if (cancelled) return
        setOptions(result)
        if (result.defaultDepartmentId) setDepartmentId(String(result.defaultDepartmentId))
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!reason || !contractType) return
    setSaving(true)
    setError(null)
    try {
      const created = await hiringApi.create({
        jobProfileId: jobProfileId ? Number(jobProfileId) : null,
        jobTitle,
        departmentId: Number(departmentId),
        projectId: Number(projectId),
        positions: Number(positions),
        reason,
        contractType,
        startDate,
        education,
        experience,
        technicalKnowledge,
      })
      void navigate(`/contratacion/${created.id}`, { state: { from: '/contratacion/mias' } })
    } catch (cause) {
      setError(messageOf(cause))
      setSaving(false)
    }
  }

  return (
    <Page width="form">
      <PageHeader eyebrow="CONTRATACIÓN" title="Nueva solicitud de personal" back="/contratacion/mias" />

      {loadError && <Alert tone="danger">{loadError}</Alert>}
      {!options && !loadError && <DetailSkeleton />}

      {options && (
        <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <section className={`${CARD} grid gap-3 p-4 min-[600px]:grid-cols-2`}>
            <h2 className={SECTION_TITLE}>Vacante</h2>
            {options.jobProfiles.length > 0 && (
              <Field
                label="Perfil de puesto del catálogo"
                id="hiring-profile"
                optional
                hint="Al elegir un perfil se rellenan el puesto, el departamento y los requisitos como base; puedes ajustarlos si hace falta."
                className="min-[600px]:col-span-2"
              >
                <ComboBox
                  value={jobProfileId || MANUAL}
                  options={[
                    { id: MANUAL, label: 'Escribir puesto y requisitos a mano' },
                    ...options.jobProfiles.map((item) => ({ id: String(item.id), label: item.title, description: item.departmentName })),
                  ]}
                  onChange={(key) => {
                    const value = key === null || key === MANUAL ? '' : key
                    setJobProfileId(value)
                    const chosen = options.jobProfiles.find((item) => String(item.id) === value)
                    if (chosen) {
                      setJobTitle(chosen.title)
                      setDepartmentId(String(chosen.departmentId))
                      setEducation(chosen.education)
                      setExperience(chosen.experience)
                      setTechnicalKnowledge(chosen.technicalKnowledge)
                    }
                  }}
                  emptyText="Ningún perfil coincide con la búsqueda."
                />
              </Field>
            )}
            <Field label="Puesto solicitado" id="hiring-job" required className="min-[600px]:col-span-2">
              <Input maxLength={100} value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} />
            </Field>
            <Field label="Departamento" id="hiring-department" required>
              <Select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                <option value="">Elige el departamento</option>
                {options.departments.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Analítica" id="hiring-project" required hint="Pasará a la ficha de quien se contrate.">
              <ComboBox
                value={projectId || null}
                options={options.projects.map((item) => ({ id: String(item.id), label: item.name ? `${item.code} · ${item.name}` : item.code }))}
                onChange={(key) => setProjectId(key ?? '')}
                placeholder="Busca por código o nombre"
                emptyText="Ninguna analítica coincide con la búsqueda."
              />
            </Field>
            <Field label="Número de plazas" id="hiring-positions" required>
              <Input
                type="number"
                min={1}
                max={50}
                step={1}
                value={positions}
                onChange={(event) => setPositions(event.target.value)}
              />
            </Field>
            <Field label="Motivo" id="hiring-reason" required>
              <Select value={reason} onChange={(event) => setReason(event.target.value as HiringReason)}>
                <option value="">Elige el motivo</option>
                {(Object.keys(REASON_LABELS) as HiringReason[]).map((value) => (
                  <option key={value} value={value}>{REASON_LABELS[value]}</option>
                ))}
              </Select>
            </Field>
            <Field label="Tipo de contrato" id="hiring-contract" required>
              <Select value={contractType} onChange={(event) => setContractType(event.target.value as ContractType)}>
                <option value="">Elige el tipo</option>
                {(Object.keys(CONTRACT_LABELS) as ContractType[]).map((value) => (
                  <option key={value} value={value}>{CONTRACT_LABELS[value]}</option>
                ))}
              </Select>
            </Field>
            <Field
              label="Fecha de ingreso"
              id="hiring-start"
              required
              hint={<>Al menos 2 semanas después de hoy: desde el {formatDate(options.minDate)}.</>}
            >
              <DatePicker min={options.minDate} value={startDate} onChange={setStartDate} />
            </Field>
          </section>

          <section className={`${CARD} flex flex-col gap-3 p-4`}>
            <h2 className={SECTION_TITLE}>Requisitos del puesto</h2>
            <Field label="Escolaridad requerida" id="hiring-education" required>
              <Textarea maxLength={500} rows={2} value={education} onChange={(event) => setEducation(event.target.value)} />
            </Field>
            <Field label="Experiencia requerida" id="hiring-experience" required>
              <Textarea maxLength={500} rows={2} value={experience} onChange={(event) => setExperience(event.target.value)} />
            </Field>
            <Field label="Conocimientos técnicos" id="hiring-knowledge" required>
              <Textarea
                maxLength={1000}
                value={technicalKnowledge}
                onChange={(event) => setTechnicalKnowledge(event.target.value)}
              />
            </Field>
          </section>

          <p className="text-xs text-muted">La solicitud pasa por RRHH y después por Dirección. La vacante se abre cuando Dirección la autoriza.</p>

          {error && <Alert tone="danger">{error}</Alert>}

          <div className="flex justify-end gap-2">
            <Link to="/contratacion/mias" className={buttonClasses({ variant: 'secondary' })}>Cancelar</Link>
            <Button type="submit" loading={saving}>
              Enviar solicitud
            </Button>
          </div>
        </form>
      )}
    </Page>
  )
}
