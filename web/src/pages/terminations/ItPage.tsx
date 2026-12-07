import { useEffect, useState } from 'react'
import { messageOf } from '../admin/ui.ts'
import { formatDate, terminationsApi, type ItTask } from './api.ts'
import { ListRow } from './parts.tsx'
import { Alert, CardTitle, EmptyState, ListSkeleton, Page, PageHeader, PendingPill } from '../../ui/index.ts'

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
          <span className="rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success-ink">Atendida</span>
        ) : (
          <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-ink">Por atender</span>
        )
      }
    />
  )

  return (
    <Page>
      <PageHeader
        eyebrow="SOLICITUDES DE BAJA"
        title="Bajas para IT"
        subtitle="Desactiva cuentas y licencias (M365, ERP, accesos) y recoge los equipos asignados."
        actions={tasks && <PendingPill count={pending.length} label="por atender" empty="Nada por atender" />}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {!tasks && !error && <ListSkeleton />}
      {tasks && tasks.length === 0 && <EmptyState>Aún no hay bajas procesadas.</EmptyState>}
      {pending.length > 0 && <CardTitle className="mt-2">Por atender</CardTitle>}
      {pending.map(row)}
      {done.length > 0 && <CardTitle className="mt-2">Atendidas</CardTitle>}
      {done.map(row)}
    </Page>
  )
}
