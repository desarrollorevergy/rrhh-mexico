import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import {
  formatDate,
  projectLabel,
  SURVEY_CRITERIA,
  terminationsApi,
  TYPE_LABELS,
  type Candidate,
  type Survey,
  type TerminationType,
} from './api.ts'
import {
  Alert,
  Button,
  buttonClasses,
  CARD,
  ComboBox,
  DatePicker,
  DetailSkeleton,
  Field,
  Page,
  PageHeader,
  Select,
  Textarea,
} from '../../ui/index.ts'

type Scores = Record<keyof Survey, number | null>
const NO_SCORES: Scores = { quality: null, proactivity: null, attendance: null, teamwork: null, safety: null }

// Nueva solicitud de baja: colaborador (su equipo directo, o cualquiera para RRHH), datos de la
// baja y encuesta de salida. Departamento y analítica salen de la ficha.
export default function NewPage() {
  const navigate = useNavigate()
  const [data, setData] = useState<{ minDate: string; employees: Candidate[] } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  // ?colaborador= llega desde el expediente; si no está entre los permitidos, el campo queda vacío.
  const [params] = useSearchParams()
  const [employeeId, setEmployeeId] = useState(() => params.get('colaborador') ?? '')
  const [type, setType] = useState<TerminationType | ''>('')
  const [effectiveDate, setEffectiveDate] = useState('')
  const [reason, setReason] = useState('')
  const [scores, setScores] = useState<Scores>(NO_SCORES)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // Tras el primer intento de enviar se marcan los campos que faltan (el botón nunca se desactiva).
  const [attempted, setAttempted] = useState(false)

  useEffect(() => {
    let cancelled = false
    terminationsApi
      .candidates()
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const employee = data?.employees.find((item) => String(item.id) === employeeId) ?? null
  const missingCriteria = SURVEY_CRITERIA.filter((criterion) => scores[criterion.key] === null)
  const errors = {
    employee: employee ? null : 'Elige el colaborador.',
    type: type ? null : 'Elige el tipo de baja.',
    date: effectiveDate ? null : 'Elige la fecha propuesta.',
    reason: reason.trim() ? null : 'Escribe el motivo de la baja.',
    survey: missingCriteria.length > 0 ? `Falta calificar: ${missingCriteria.map((criterion) => criterion.label.toLowerCase()).join(', ')}.` : null,
  }
  const missing = Object.values(errors).filter(Boolean).length
  const show = (message: string | null) => (attempted ? message : null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setAttempted(true)
    if (!employee || !type || missing > 0) return
    setSaving(true)
    setError(null)
    try {
      await terminationsApi.create({
        employeeId: employee.id,
        type,
        effectiveDate,
        reason,
        survey: scores as Survey,
      })
      void navigate('/bajas/mias')
    } catch (cause) {
      setError(messageOf(cause))
      setSaving(false)
    }
  }

  return (
    <Page width="form">
      <PageHeader eyebrow="SOLICITUDES DE BAJA" title="Nueva solicitud de baja" back="/bajas/mias" />

      {loadError && <Alert tone="danger">{loadError}</Alert>}
      {!data && !loadError && <DetailSkeleton />}

      {data && data.employees.length === 0 && (
        <p className={`${CARD} p-4 text-sm text-muted`}>
          No hay colaboradores a los que puedas solicitar la baja: solo los de tu equipo directo, sin otra baja en curso.
        </p>
      )}

      {data && data.employees.length > 0 && (
        <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <section className={`${CARD} flex flex-col gap-3 p-4`}>
            <h2 className="text-overline text-secondary uppercase">Colaborador</h2>
            <Field label="Colaborador" id="termination-employee" required error={show(errors.employee)}>
              <ComboBox
                value={employeeId || null}
                options={data.employees.map((item) => ({
                  id: String(item.id),
                  label: item.fullName,
                  description: [item.employeeNumber, item.jobTitle].filter(Boolean).join(' · '),
                }))}
                onChange={(key) => setEmployeeId(key ?? '')}
                placeholder="Busca por nombre o número"
                emptyText="Ningún colaborador coincide con la búsqueda."
              />
            </Field>
            {employee && (
              <dl className="grid gap-2 rounded-card bg-accent-soft p-3 text-sm min-[600px]:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted">Puesto</dt>
                  <dd className="font-medium">{employee.jobTitle ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Departamento</dt>
                  <dd className="font-medium">{employee.departmentName ?? '—'}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Analítica</dt>
                  <dd className="font-medium">{projectLabel(employee) ?? '—'}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className={`${CARD} grid gap-3 p-4 min-[600px]:grid-cols-2`}>
            <h2 className="text-overline text-secondary uppercase min-[600px]:col-span-2">Baja</h2>
            <Field
              label="Tipo de baja"
              id="termination-type"
              required
              error={show(errors.type)}
              hint={type === 'despido' ? 'Un despido necesita primero la aprobación de Dirección.' : undefined}
            >
              <Select value={type} onChange={(event) => setType(event.target.value as TerminationType)}>
                <option value="">Elige el tipo</option>
                {(Object.keys(TYPE_LABELS) as TerminationType[]).map((value) => (
                  <option key={value} value={value}>{TYPE_LABELS[value]}</option>
                ))}
              </Select>
            </Field>
            <Field
              label="Fecha propuesta"
              id="termination-date"
              required
              error={show(errors.date)}
              hint={<>Al menos 3 días laborables después de hoy: desde el {formatDate(data.minDate)}.</>}
            >
              <DatePicker min={data.minDate} value={effectiveDate} onChange={setEffectiveDate} />
            </Field>
            <Field label="Motivo" id="termination-reason" required error={show(errors.reason)} className="min-[600px]:col-span-2">
              <Textarea
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </section>

          <section className={`${CARD} p-4`}>
            <h2 className="text-overline text-secondary uppercase">Encuesta de salida</h2>
            <p className="mt-1 text-xs text-muted">Califica cada criterio del 1 (muy bajo) al 5 (excelente). Los 5 son obligatorios.</p>
            <div className="mt-3 flex flex-col divide-y divide-border">
              {SURVEY_CRITERIA.map((criterion) => (
                <fieldset key={criterion.key} className="relative flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <legend className="sr-only">{criterion.label}</legend>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold" aria-hidden="true">{criterion.label}</p>
                    <p className={attempted && scores[criterion.key] === null ? 'text-xs font-medium text-danger-ink' : 'text-xs text-muted'}>
                      {attempted && scores[criterion.key] === null ? 'Falta calificar este criterio.' : criterion.hint}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((value) => {
                      const selected = scores[criterion.key] === value
                      return (
                        <label
                          key={value}
                          className={`relative flex size-9 cursor-pointer items-center justify-center rounded-control border text-sm font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
                            selected ? 'border-primary bg-primary text-white' : 'border-border hover:bg-accent-soft'
                          }`}
                        >
                          <input
                            type="radio"
                            name={criterion.key}
                            value={value}
                            checked={selected}
                            onChange={() => setScores((current) => ({ ...current, [criterion.key]: value }))}
                            className="sr-only"
                          />
                          {value}
                        </label>
                      )
                    })}
                  </div>
                </fieldset>
              ))}
            </div>
          </section>

          <p className="text-xs text-muted">Los documentos de soporte (carta de renuncia, evaluación…) se podrán adjuntar más adelante.</p>

          {attempted && missing > 0 && (
            <Alert tone="danger">
              {missing === 1 ? 'Falta un dato' : `Faltan ${missing} datos`} para enviar la solicitud: revisa los campos marcados.
            </Alert>
          )}
          {error && <Alert tone="danger">{error}</Alert>}

          <div className="flex justify-end gap-2">
            <Link to="/bajas/mias" className={buttonClasses({ variant: 'secondary' })}>Cancelar</Link>
            <Button type="submit" loading={saving}>
              Enviar solicitud
            </Button>
          </div>
        </form>
      )}
    </Page>
  )
}
