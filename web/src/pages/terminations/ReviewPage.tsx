import { useEffect, useMemo, useState } from 'react'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { messageOf } from '../admin/ui.ts'
import {
  formatDate,
  STAGE_LABELS,
  STAGE_TONES,
  type Termination,
  terminationsApi,
  type TerminationStage,
  TYPE_LABELS,
} from './api.ts'
import { ListRow } from './parts.tsx'
import {
  Alert,
  Badge,
  EmptyState,
  FilterSelect,
  ListSkeleton,
  Page,
  PageHeader,
  PendingPill,
  ProgressSteps,
  ResultCount,
  SearchBox,
  Toolbar,
} from '../../ui/index.ts'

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
    <Page>
      <PageHeader
        eyebrow="SOLICITUDES DE BAJA"
        title="Revisión"
        subtitle={isHr ? 'Todas las solicitudes de baja.' : 'Solicitudes de despido.'}
        actions={items && <PendingPill count={pendingCount} label="por atender" empty="Nada por atender" />}
      />

      <Toolbar>
        <SearchBox
          label="Buscar colaborador"
          placeholder="Buscar por nombre, número o departamento"
          value={search}
          onChange={setSearch}
        />
        <FilterSelect
          label="Filtrar por estado"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'todo', label: 'Por atender' },
            { value: 'all', label: 'Todas' },
            ...(Object.keys(STAGE_LABELS) as TerminationStage[]).map((stage) => ({ value: stage, label: STAGE_LABELS[stage] })),
          ]}
        />
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {!items && !error && <ListSkeleton />}
      {items && <ResultCount count={visible.length} singular="solicitud" plural="solicitudes" />}
      {items && visible.length === 0 && <EmptyState>No hay solicitudes con este filtro.</EmptyState>}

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
          right={<Badge tone={STAGE_TONES[item.stage]}>{STAGE_LABELS[item.stage]}</Badge>}
        >
          <ProgressSteps progress={item.progress} />
        </ListRow>
      ))}
    </Page>
  )
}
