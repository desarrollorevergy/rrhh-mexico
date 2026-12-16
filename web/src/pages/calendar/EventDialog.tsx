import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, DatePicker, Dialog, Field, Input, SegmentedControl, Textarea, useConfirm } from '../../ui/index.ts'
import { calendarApi, EVENT_TYPE_OPTIONS, fullDate, type CalendarItem, type EventType } from './api.ts'

/** Título que se propone al elegir el tipo, mientras RRHH no haya escrito uno propio. */
const SUGGESTED_TITLE: Record<EventType, string> = {
  pago_nomina: 'Pago de nómina',
  corte_incidencias: 'Corte de incidencias',
  evento: '',
}

/**
 * Alta o edición de una fecha del calendario (solo RRHH). Con `item`, edita y permite eliminar.
 * Los festivos no pasan por aquí: se mantienen en Configuración → Festivos.
 */
export function EventDialog({
  item,
  initialDate,
  onClose,
  onSaved,
}: {
  item?: CalendarItem
  initialDate?: string
  onClose: () => void
  /** Tras guardar o eliminar; recibe la fecha afectada para mostrarla. */
  onSaved: (date: string) => void
}) {
  const editing = item?.eventId != null
  const [confirm, confirmDialog] = useConfirm()
  const [date, setDate] = useState(item?.date ?? initialDate ?? '')
  const [type, setType] = useState<EventType | ''>(item && item.type !== 'festivo' ? item.type : '')
  const [title, setTitle] = useState(item?.title ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const missing = {
    date: !date ? 'Elige la fecha' : null,
    type: !type ? 'Elige el tipo' : null,
    title: !title.trim() ? 'Escribe el título' : null,
  }

  const chooseType = (next: EventType) => {
    // Se cambia el título solo si sigue siendo el propuesto (o está vacío).
    const suggested = type ? SUGGESTED_TITLE[type] : ''
    if (!title.trim() || title === suggested) setTitle(SUGGESTED_TITLE[next])
    setType(next)
  }

  const save = async () => {
    setSubmitted(true)
    if (missing.date || missing.type || missing.title || !type) {
      setError('Completa los campos marcados.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const body = { date, type, title, description }
      const saved = editing ? await calendarApi.update(item.eventId!, body) : await calendarApi.create(body)
      onSaved(saved.date)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar')
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!item?.eventId) return
    const ok = await confirm({
      title: `¿Eliminar «${item.title}»?`,
      description: `Deja de aparecer el ${fullDate(item.date)} en el calendario de todos.`,
      confirmLabel: 'Eliminar fecha',
      tone: 'danger',
    })
    if (!ok) return
    setBusy(true)
    setError(null)
    try {
      await calendarApi.remove(item.eventId)
      onSaved(item.date)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo eliminar')
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={editing ? 'Editar fecha' : 'Nueva fecha del calendario'}
      description="La ven todos los colaboradores en el inicio y en el calendario."
      confirmLabel={editing ? 'Guardar cambios' : 'Añadir fecha'}
      busy={busy}
      error={error}
      noValidate
      onConfirm={() => void save()}
      onClose={onClose}
    >
      {confirmDialog}
      <div className="flex flex-col gap-4">
        <Field label="Tipo" required error={submitted ? missing.type : null}>
          <SegmentedControl options={EVENT_TYPE_OPTIONS} value={type} onChange={chooseType} />
        </Field>
        <Field label="Fecha" required error={submitted ? missing.date : null}>
          <DatePicker value={date} onChange={setDate} />
        </Field>
        <Field label="Título" required error={submitted ? missing.title : null} hint="Lo que se ve en el calendario, en pocas palabras.">
          <Input value={title} maxLength={120} onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field label="Detalle" optional hint="Por ejemplo, a qué quincena corresponde o hasta qué hora hay plazo.">
          <Textarea value={description} maxLength={500} rows={2} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        {editing && (
          <div>
            <Button variant="danger-outline" size="sm" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={16} aria-hidden="true" />
              Eliminar fecha
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
