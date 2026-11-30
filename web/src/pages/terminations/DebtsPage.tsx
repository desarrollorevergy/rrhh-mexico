import { useEffect, useState } from 'react'
import { ERROR_BOX, messageOf } from '../admin/ui.ts'
import { AREA_LABELS, formatDate, terminationsApi, type DebtTask } from './api.ts'
import { PendingPill } from '../shared/toolbar.tsx'
import { CARD, GroupTitle, ListRow, PAGE, PageTitle, ProgressSteps, StageBadge } from './parts.tsx'

// Controlling y Almacén: bajas por validar y ya validadas. La validación se hace en el detalle.
export default function DebtsPage() {
  const [tasks, setTasks] = useState<DebtTask[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    terminationsApi
      .debts()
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

  const pending = (tasks ?? []).filter((task) => task.pendingAreas.length > 0)
  const done = (tasks ?? []).filter((task) => task.pendingAreas.length === 0)
  const subtitle = (task: DebtTask) =>
    [task.jobTitle, task.departmentName, `fecha propuesta ${formatDate(task.effectiveDate)}`].filter(Boolean).join(' · ')

  return (
    <div className={PAGE}>
      <PageTitle title="Validación de adeudos" subtitle="Indica si el colaborador tiene adeudos con tu área antes de su baja.">
        {tasks && <PendingPill count={pending.length} label="por validar" empty="Nada por validar" />}
      </PageTitle>
      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}

      {tasks && <GroupTitle>Por validar</GroupTitle>}
      {tasks && pending.length === 0 && <p className={`${CARD} p-6 text-center text-sm text-muted`}>Nada por validar.</p>}
      {pending.map((task) => (
        <ListRow
          key={task.id}
          id={task.id}
          title={task.employeeName}
          subtitle={subtitle(task)}
          right={
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
              Falta {task.pendingAreas.map((area) => AREA_LABELS[area]).join(' y ')}
            </span>
          }
        >
          <ProgressSteps progress={task.progress} />
        </ListRow>
      ))}

      {done.length > 0 && <GroupTitle>Ya validadas</GroupTitle>}
      {done.map((task) => (
        <ListRow key={task.id} id={task.id} title={task.employeeName} subtitle={subtitle(task)} right={<StageBadge stage={task.stage} />}>
          <ProgressSteps progress={task.progress} />
        </ListRow>
      ))}
    </div>
  )
}
