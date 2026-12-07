import { useEffect, useMemo, useState } from 'react'
import { messageOf } from '../admin/ui.ts'
import { hiringApi, STAGE_LABELS, type Hiring, type HiringStage } from './api.ts'
import { HiringRow } from './parts.tsx'
import {
  Alert,
  EmptyState,
  FilterSelect,
  ListSkeleton,
  Page,
  PageHeader,
  PendingPill,
  ResultCount,
  SearchBox,
  Toolbar,
} from '../../ui/index.ts'

type Filter = 'todo' | 'all' | HiringStage

// Revisión: RRHH y Dirección ven todas las vacantes. Las acciones están en el detalle de cada una.
export default function ReviewPage() {
  const [items, setItems] = useState<Hiring[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('todo')
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    hiringApi
      .all()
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
      if (filter === 'todo' && !item.canDecide) return false
      if (filter !== 'todo' && filter !== 'all' && item.stage !== filter) return false
      return !term || `${item.jobTitle} ${item.folio} ${item.departmentName} ${item.requestedByName}`.toLowerCase().includes(term)
    })
  }, [items, filter, search])

  const pendingCount = (items ?? []).filter((item) => item.canDecide).length

  return (
    <Page>
      <PageHeader
        eyebrow="CONTRATACIÓN"
        title="Revisión"
        subtitle="Todas las solicitudes de vacante."
        actions={items && <PendingPill count={pendingCount} label="por atender" empty="Nada por atender" />}
      />

      <Toolbar>
        <SearchBox
          label="Buscar vacante"
          placeholder="Buscar por puesto, folio, departamento o solicitante"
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
            ...(Object.keys(STAGE_LABELS) as HiringStage[]).map((stage) => ({ value: stage, label: STAGE_LABELS[stage] })),
          ]}
        />
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {!items && !error && <ListSkeleton />}
      {items && <ResultCount count={visible.length} singular="solicitud" plural="solicitudes" />}
      {items && visible.length === 0 && <EmptyState>No hay solicitudes con este filtro.</EmptyState>}
      {visible.map((item) => (
        <HiringRow key={item.id} item={item} showRequester />
      ))}
    </Page>
  )
}
