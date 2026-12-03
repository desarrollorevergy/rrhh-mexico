import { ArrowLeft } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL, messageOf } from '../admin/ui.ts'
import { formatDate } from '../shared/format.ts'
import { CARD } from '../shared/requests.tsx'
import { CONTRACT_LABELS, hiringApi, REASON_LABELS, type ContractType, type HiringOptions, type HiringReason } from './api.ts'

const TEXTAREA = `${INPUT} h-auto py-2`
const SECTION_TITLE = 'text-xs font-bold tracking-wider text-secondary uppercase min-[600px]:col-span-2'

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
    <div className="mx-auto max-w-3xl px-3 py-4 text-text">
      <div className="flex items-center gap-3">
        <Link
          to="/contratacion/mias"
          aria-label="Volver a mis solicitudes"
          title="Volver a mis solicitudes"
          className="rounded-lg p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={20} />
        </Link>
        <h1 className="text-xl font-bold">Nueva solicitud de personal</h1>
      </div>

      {loadError && <p className={`${ERROR_BOX} mt-4`}>{loadError}</p>}

      {options && (
        <form onSubmit={(event) => void submit(event)} className="mt-4 flex flex-col gap-4">
          <section className={`${CARD} grid gap-3 p-4 min-[600px]:grid-cols-2`}>
            <h2 className={SECTION_TITLE}>Vacante</h2>
            {options.jobProfiles.length > 0 && (
              <div className="min-[600px]:col-span-2">
                <label className={LABEL} htmlFor="hiring-profile">Perfil de puesto del catálogo (opcional)</label>
                <select
                  id="hiring-profile"
                  className={INPUT}
                  value={jobProfileId}
                  onChange={(event) => {
                    const value = event.target.value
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
                >
                  <option value="">Escribir puesto y requisitos a mano</option>
                  {options.jobProfiles.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title} · {item.departmentName}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-muted">
                  Al elegir un perfil se rellenan el puesto, el departamento y los requisitos como base; puedes ajustarlos si hace falta.
                </p>
              </div>
            )}
            <div className="min-[600px]:col-span-2">
              <label className={LABEL} htmlFor="hiring-job">Puesto solicitado</label>
              <input id="hiring-job" required maxLength={100} className={INPUT} value={jobTitle} onChange={(event) => setJobTitle(event.target.value)} />
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-department">Departamento</label>
              <select id="hiring-department" required className={INPUT} value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
                <option value="">Elige el departamento</option>
                {options.departments.map((item) => (
                  <option key={item.id} value={item.id}>{item.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-project">Analítica</label>
              <select id="hiring-project" required className={INPUT} value={projectId} onChange={(event) => setProjectId(event.target.value)}>
                <option value="">Elige la analítica</option>
                {options.projects.map((item) => (
                  <option key={item.id} value={item.id}>{item.name ? `${item.code} · ${item.name}` : item.code}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted">Pasará a la ficha de quien se contrate.</p>
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-positions">Número de plazas</label>
              <input
                id="hiring-positions"
                type="number"
                required
                min={1}
                max={50}
                step={1}
                className={INPUT}
                value={positions}
                onChange={(event) => setPositions(event.target.value)}
              />
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-reason">Motivo</label>
              <select id="hiring-reason" required className={INPUT} value={reason} onChange={(event) => setReason(event.target.value as HiringReason)}>
                <option value="">Elige el motivo</option>
                {(Object.keys(REASON_LABELS) as HiringReason[]).map((value) => (
                  <option key={value} value={value}>{REASON_LABELS[value]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-contract">Tipo de contrato</label>
              <select id="hiring-contract" required className={INPUT} value={contractType} onChange={(event) => setContractType(event.target.value as ContractType)}>
                <option value="">Elige el tipo</option>
                {(Object.keys(CONTRACT_LABELS) as ContractType[]).map((value) => (
                  <option key={value} value={value}>{CONTRACT_LABELS[value]}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-start">Fecha de ingreso</label>
              <input
                id="hiring-start"
                type="date"
                required
                min={options.minDate}
                className={INPUT}
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
              />
              <p className="mt-1 text-xs text-muted">Al menos 2 semanas después de hoy: desde el {formatDate(options.minDate)}.</p>
            </div>
          </section>

          <section className={`${CARD} flex flex-col gap-3 p-4`}>
            <h2 className={SECTION_TITLE}>Requisitos del puesto</h2>
            <div>
              <label className={LABEL} htmlFor="hiring-education">Escolaridad requerida</label>
              <textarea id="hiring-education" required maxLength={500} rows={2} className={TEXTAREA} value={education} onChange={(event) => setEducation(event.target.value)} />
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-experience">Experiencia requerida</label>
              <textarea id="hiring-experience" required maxLength={500} rows={2} className={TEXTAREA} value={experience} onChange={(event) => setExperience(event.target.value)} />
            </div>
            <div>
              <label className={LABEL} htmlFor="hiring-knowledge">Conocimientos técnicos</label>
              <textarea
                id="hiring-knowledge"
                required
                maxLength={1000}
                rows={3}
                className={TEXTAREA}
                value={technicalKnowledge}
                onChange={(event) => setTechnicalKnowledge(event.target.value)}
              />
            </div>
          </section>

          <p className="text-xs text-muted">La solicitud pasa por RRHH y después por Dirección. La vacante se abre cuando Dirección la autoriza.</p>

          {error && <p role="alert" className={ERROR_BOX}>{error}</p>}

          <div className="flex justify-end gap-2">
            <Link to="/contratacion/mias" className={`${BUTTON_SECONDARY} flex items-center`}>Cancelar</Link>
            <button type="submit" className={BUTTON_PRIMARY} disabled={saving}>
              {saving ? 'Enviando…' : 'Enviar solicitud'}
            </button>
          </div>
        </form>
      )}
    </div>
  )
}
