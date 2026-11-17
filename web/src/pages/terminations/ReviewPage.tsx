import { useEffect, useMemo, useState } from 'react'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { ERROR_BOX, INPUT, messageOf } from '../admin/ui.ts'
import { formatDate, STAGE_LABELS, terminationsApi, TYPE_LABELS, type Termination, type TerminationStage } from './api.ts'
import { CARD, ListRow, PAGE, PageTitle, ProgressSteps, StageBadge } from './parts.tsx'

type Filter = 'todo' | 'all' | TerminationStage

const needsAction = (item: Termination) => item.canDecideDirection || item.canProcess

// Revisión: RRHH ve todas; Dirección, los despidos. Las acciones están en el detalle de cada una.
export default function ReviewPage() {
  const { roles } = useAuth()
  const isHr = hasRole(roles, 'rrhh')

  const [items, setItems] = useState<Termination[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('todo')
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    terminationsApi
      .review()
      .then((list) => {
        if (!cancelled) setItems(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      if (filter === 'todo' && !needsAction(item)) return false
      if (filter !== 'todo' && filter !== 'all' && item.stage !== filter) return false
      return !term || `${item.employeeName} ${item.departmentName ?? ''} ${item.employeeNumber}`.toLowerCase().includes(term)
    })
  }, [items, filter, search])

  const pendingCount = (items ?? []).filter(needsAction).length

  return (
    <div className={PAGE}>
      <PageTitle
        title="Revisión"
        subtitle={`${isHr ? 'Todas las solicitudes de baja.' : 'Solicitudes de despido.'} ${
          pendingCount === 0 ? 'No tienes ninguna por atender.' : `Tienes ${pendingCount} por atender.`
        }`}
      />

      <div className="flex flex-wrap gap-2">
        <select aria-label="Filtrar por estado" className={`${INPUT} w-auto`} value={filter} onChange={(event) => setFilter(event.target.value as Filter)}>
          <option value="todo">Por atender</option>
          <option value="all">Todas</option>
          {(Object.keys(STAGE_LABELS) as TerminationStage[]).map((stage) => (
            <option key={stage} value={stage}>{STAGE_LABELS[stage]}</option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Buscar colaborador"
          placeholder="Buscar por nombre, número o departamento"
          className={`${INPUT} min-w-0 flex-1`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}
      {items && visible.length === 0 && <p className={`${CARD} p-4 text-sm text-muted`}>No hay solicitudes con este filtro.</p>}

      {visible.map((item) => (
        <ListRow
          key={item.id}
          id={item.id}
          title={item.employeeName}
          subtitle={[
            TYPE_LABELS[item.type],
            `fecha propuesta ${formatDate(item.effectiveDate)}`,
            item.departmentName,
            `solicitó ${item.requestedByName}`,
          ]
            .filter(Boolean)
            .join(' · ')}
          right={<StageBadge stage={item.stage} />}
        >
          <ProgressSteps progress={item.progress} />
        </ListRow>
      ))}
    </div>
  )
}
