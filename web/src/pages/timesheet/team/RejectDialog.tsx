import { useState } from 'react'
import { Dialog, Field, Textarea } from '../../../ui/index.ts'
import { parseDateKey, type WeekDay } from '../api.ts'

interface Props {
  days: WeekDay[]
  saving: boolean
  error: string | null
  onConfirm: (rejectedEntryIds: number[], reason: string) => void
  onClose: () => void
}

const dayLabel = (date: string) =>
  parseDateKey(date).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })

// Rechazo de la semana: el supervisor marca los días con el problema e indica el motivo.
// Solo esos días podrá corregirlos el colaborador.
export function RejectDialog({ days, saving, error, onConfirm, onClose }: Props) {
  // Lo habitual es que el problema esté en los días sin salida: vienen marcados.
  const [selected, setSelected] = useState<number[]>(() => days.filter((day) => !day.complete).map((day) => day.id))
  const [reason, setReason] = useState('')

  const toggle = (id: number) =>
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))

  return (
    <Dialog
      title="Rechazar semana"
      description="Marca los días que el colaborador debe corregir. Solo esos días podrá editarlos."
      tone="danger"
      confirmLabel="Rechazar semana"
      busy={saving}
      confirmDisabled={selected.length === 0 || !reason.trim()}
      error={error}
      onConfirm={() => onConfirm(selected, reason.trim())}
      onClose={onClose}
    >
      <fieldset className="relative">
        <legend className="sr-only">Días a corregir</legend>
        <ul className="flex flex-col gap-1">
          {days.map((day) => (
            <li key={day.id}>
              <label className="flex cursor-pointer items-center gap-2.5 rounded-control px-2 py-1.5 hover:bg-accent-soft-strong">
                <input type="checkbox" className="size-4" checked={selected.includes(day.id)} onChange={() => toggle(day.id)} />
                <span className="flex-1 text-sm first-letter:uppercase">{dayLabel(day.workDate)}</span>
                {!day.complete && <span className="text-xs font-semibold text-danger-ink">Sin salida</span>}
              </label>
            </li>
          ))}
        </ul>
      </fieldset>

      <Field label="Motivo del rechazo" required hint="El colaborador lo verá junto a los días marcados.">
        <Textarea maxLength={1000} placeholder="Explica qué debe corregirse" value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
    </Dialog>
  )
}
