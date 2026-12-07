import { Trash2 } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { apiDelete, apiGet, apiPost } from '../../api/client.ts'
import { messageOf } from './ui.ts'
import { Alert, Button, DatePicker, Field, Input, useConfirm } from '../../ui/index.ts'

interface Holiday {
  id: number
  date: string
  name: string
}

// "2026-12-25" → "viernes, 25 de diciembre". Se interpreta como fecha local, sin desfase.
function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
}

export function HolidaysTab() {
  const [confirm, confirmDialog] = useConfirm()
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [holidays, setHolidays] = useState<Holiday[]>([])
  const [date, setDate] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    apiGet<Holiday[]>(`/api/holidays?year=${year}`)
      .then((list) => {
        if (!cancelled) setHolidays(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [year])

  const add = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const created = await apiPost<Holiday>('/api/holidays', { date, name })
      // Si el festivo es de otro año, se cambia a ese año para que se vea.
      const createdYear = Number(created.date.slice(0, 4))
      if (createdYear === year) {
        setHolidays((list) => [...list, created].sort((a, b) => a.date.localeCompare(b.date)))
      } else {
        setYear(createdYear)
      }
      setDate('')
      setName('')
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  const remove = async (holiday: Holiday) => {
    if (!(await confirm({ title: `¿Quitar el festivo «${holiday.name}»?`, description: 'Deja de contar como día no laborable en vacaciones y en el parte de horas.', confirmLabel: 'Quitar festivo', tone: 'danger' }))) return
    setError(null)
    try {
      await apiDelete(`/api/holidays/${holiday.id}`)
      setHolidays((list) => list.filter((item) => item.id !== holiday.id))
    } catch (cause) {
      setError(messageOf(cause))
    }
  }

  return (
    <>
      {confirmDialog}
      <form onSubmit={(event) => void add(event)} className="flex flex-wrap items-end gap-2">
        <Field label="Año" id="holiday-year">
          <Input
            type="number"
            min={2000}
            max={2100} className="w-24"
            value={year}
            onChange={(event) => {
              const value = Number(event.target.value)
              if (Number.isInteger(value) && value >= 2000 && value <= 2100) setYear(value)
            }}
          />
        </Field>
        <div className="ml-auto" />
        <Field label="Fecha" id="holiday-date" required className="w-48">
          <DatePicker value={date} onChange={setDate} />
        </Field>
        <Field label="Festivo" id="holiday-name" required className="min-w-40 flex-1">
          <Input maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Button type="submit"  disabled={saving}>
          Añadir festivo
        </Button>
      </form>

      {error && <Alert tone="danger" className="mt-3">{error}</Alert>}

      <ul className="mt-3 rounded-card border border-border bg-surface">
        {holidays.map((holiday) => (
          <li key={holiday.id} className="flex items-center gap-3 border-b border-border px-3 py-2 text-sm last:border-0">
            <span className="w-56 shrink-0 text-muted first-letter:uppercase">{formatDate(holiday.date)}</span>
            <span className="flex-1 font-semibold text-text">{holiday.name}</span>
            <button
              type="button"
              title={`Quitar ${holiday.name}`}
              aria-label={`Quitar ${holiday.name}`}
              className="cursor-pointer rounded-control p-2 text-secondary hover:bg-accent-soft-strong"
              onClick={() => void remove(holiday)}
            >
              <Trash2 size={16} />
            </button>
          </li>
        ))}
        {holidays.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted">Sin festivos en {year}.</li>}
      </ul>
    </>
  )
}
