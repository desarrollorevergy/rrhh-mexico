import { useEffect, useState } from 'react'
import { messageOf } from '../admin/ui.ts'
import {
  AREA_LABELS,
  type DebtTask,
  formatDate,
  STAGE_LABELS,
  STAGE_TONES,
  terminationsApi,
} from './api.ts'
import { ListRow } from './parts.tsx'
import {
  Alert,
  Badge,
  CardTitle,
  EmptyState,
  ListSkeleton,
  Page,
  PageHeader,
  PendingPill,
  ProgressSteps,
} from '../../ui/index.ts'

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
    <Page>
      <PageHeader
        eyebrow="SOLICITUDES DE BAJA"
        title="Validación de adeudos"
        subtitle="Indica si el colaborador tiene adeudos con tu área antes de su baja."
        // Sin pendientes ya lo dice la lista de abajo: el aviso solo aparece si hay algo que validar.
        actions={tasks && pending.length > 0 && <PendingPill count={pending.length} label="por validar" empty="" />}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {!tasks && !error && <ListSkeleton />}

      {tasks && <CardTitle className="mt-2">Por validar</CardTitle>}
      {tasks && pending.length === 0 && <EmptyState>Nada por validar.</EmptyState>}
      {pending.map((task) => (
        <ListRow
          key={task.id}
          id={task.id}
          title={task.employeeName}
          subtitle={subtitle(task)}
          right={
            <span className="rounded-full bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-ink">
              Falta {task.pendingAreas.map((area) => AREA_LABELS[area]).join(' y ')}
            </span>
          }
        >
          <ProgressSteps progress={task.progress} />
        </ListRow>
      ))}

      {done.length > 0 && <CardTitle className="mt-2">Ya validadas</CardTitle>}
      {done.map((task) => (
        <ListRow key={task.id} id={task.id} title={task.employeeName} subtitle={subtitle(task)} right={<Badge tone={STAGE_TONES[task.stage]}>{STAGE_LABELS[task.stage]}</Badge>}>
          <ProgressSteps progress={task.progress} />
        </ListRow>
      ))}
    </Page>
  )
}
