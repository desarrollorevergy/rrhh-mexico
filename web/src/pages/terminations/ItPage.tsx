import { useEffect, useState } from 'react'
import { ERROR_BOX, messageOf } from '../admin/ui.ts'
import { formatDate, terminationsApi, type ItTask } from './api.ts'
import { CARD, ListRow, PAGE, PageTitle } from './parts.tsx'

// IT / Sistemas: bajas procesadas por RRHH. Mientras no haya avisos por correo, esta lista hace de
// aviso. La marca de «atendida» está en el detalle.
export default function ItPage() {
  const [tasks, setTasks] = useState<ItTask[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    terminationsApi
      .it()
      .then((list) => {
        if (!cancelled) setTasks(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const pending = (tasks ?? []).filter((task) => !task.itDoneAt)
  const done = (tasks ?? []).filter((task) => task.itDoneAt)
  const row = (task: ItTask) => (
    <ListRow
      key={task.id}
      id={task.id}
      title={task.employeeName}
      subtitle={[task.email, task.jobTitle, `fecha efectiva ${formatDate(task.effectiveDate)}`].filter(Boolean).join(' · ')}
      right={
        task.itDoneAt ? (
          <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">Atendida</span>
        ) : (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Por atender</span>
        )
      }
    />
  )

  return (
    <div className={PAGE}>
      <PageTitle
        title="Bajas para IT"
        subtitle={
          pending.length === 0
            ? 'No hay bajas pendientes de atender.'
            : 'Desactiva cuentas y licencias (M365, ERP, accesos) y recoge los equipos asignados.'
        }
      />
      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}
      {tasks && tasks.length === 0 && <p className={`${CARD} p-4 text-sm text-muted`}>Aún no hay bajas procesadas.</p>}
      {pending.map(row)}
      {done.length > 0 && <h2 className="mt-3 text-sm font-bold text-secondary">Atendidas</h2>}
      {done.map(row)}
    </div>
  )
}
