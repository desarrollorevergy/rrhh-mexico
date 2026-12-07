import { useEffect, useState } from 'react'
import { Alert, Dialog, Field, Input, Select } from '../../ui/index.ts'
import { ProjectPicker } from './ProjectPicker.tsx'
import {
  buildSchedule,
  parseDateKey,
  SHIFT_TYPES,
  timesheetApi,
  toTimeInput,
  type EntryCorrection,
  type Project,
  type ShiftType,
  type WeekDay,
} from './api.ts'

interface Props {
  day: WeekDay
  /** Aviso sobre el formulario, por ejemplo el motivo del rechazo. */
  notice?: string | null
  saving: boolean
  error: string | null
  onSave: (changes: EntryCorrection) => void
  onClose: () => void
}

// Corrección manual de una jornada: horario, analítica, tipo y dieta.
export function CorrectEntryDialog({ day, notice, saving, error, onSave, onClose }: Props) {
  const [projects, setProjects] = useState<Project[]>([])
  const [projectId, setProjectId] = useState<number | null>(day.projectId)
  const [shiftType, setShiftType] = useState<ShiftType>(day.shiftType)
  const [perDiem, setPerDiem] = useState(day.perDiem)
  const initialIn = toTimeInput(day.clockIn)
  const initialOut = toTimeInput(day.clockOut)
  const [timeIn, setTimeIn] = useState(initialIn)
  const [timeOut, setTimeOut] = useState(initialOut)

  useEffect(() => {
    let cancelled = false
    timesheetApi.projects().then(
      (list) => {
        if (!cancelled) setProjects(list)
      },
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [])

  const schedule = timeIn ? buildSchedule(day.workDate, timeIn, timeOut) : null
  // Una corrección no puede dejar una jornada que ya tenía salida sin ella.
  const valid = Boolean(timeIn) && projectId !== null && !(initialOut && !timeOut)

  const save = () => {
    if (!schedule || projectId === null) return
    const changes: EntryCorrection = {}
    if (projectId !== day.projectId) changes.projectId = projectId
    if (shiftType !== day.shiftType) changes.shiftType = shiftType
    if (perDiem !== day.perDiem) changes.perDiem = perDiem
    // Las horas solo se envían si se tocaron, para no perder los segundos del fichaje original.
    if (timeIn !== initialIn) changes.clockIn = schedule.clockIn.toISOString()
    if (timeOut !== initialOut && schedule.clockOut) changes.clockOut = schedule.clockOut.toISOString()
    // Si cambia la entrada y la salida cae al día siguiente, la salida también se recoloca.
    if (timeIn !== initialIn && timeOut && schedule.clockOut) changes.clockOut = schedule.clockOut.toISOString()
    onSave(changes)
  }

  return (
    <Dialog
      title="Corregir jornada"
      description={parseDateKey(day.workDate).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}
      confirmLabel="Guardar corrección"
      busy={saving}
      confirmDisabled={!valid}
      error={error}
      onConfirm={save}
      onClose={onClose}
    >
      {notice && (
        <Alert tone="danger" size="sm" title="Motivo del rechazo">
          {notice}
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Entrada" required>
          <Input type="time" controlSize="lg" value={timeIn} onChange={(event) => setTimeIn(event.target.value)} />
        </Field>
        <Field label="Salida" error={initialOut && !timeOut ? 'La jornada ya tenía salida: no se puede dejar vacía.' : null}>
          <Input type="time" controlSize="lg" value={timeOut} onChange={(event) => setTimeOut(event.target.value)} />
        </Field>
        {schedule?.nextDay && <p className="col-span-2 -mt-1 text-xs text-muted">La jornada termina al día siguiente.</p>}

        <Field label="Analítica / Proyecto" id="fix-project" className="col-span-2">
          <ProjectPicker id="fix-project" projects={projects} value={projectId} onChange={setProjectId} disabled={projects.length === 0} />
        </Field>
        <Field label="Tipo de jornada">
          <Select controlSize="lg" value={shiftType} onChange={(event) => setShiftType(event.target.value as ShiftType)}>
            {SHIFT_TYPES.map((type) => (
              <option key={type.id} value={type.id}>
                {type.label}
              </option>
            ))}
          </Select>
        </Field>
        <label className="flex cursor-pointer items-end gap-2 pb-3 text-sm font-semibold">
          <input type="checkbox" className="size-4" checked={perDiem} onChange={(event) => setPerDiem(event.target.checked)} />
          Aplicar dieta
        </label>
      </div>
    </Dialog>
  )
}
