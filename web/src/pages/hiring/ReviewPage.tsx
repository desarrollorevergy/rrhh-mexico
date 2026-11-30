import { useEffect, useMemo, useState } from 'react'
import { ERROR_BOX, messageOf } from '../admin/ui.ts'
import { CARD } from '../shared/requests.tsx'
import { FilterSelect, PendingPill, ResultCount, SearchBox, Toolbar } from '../shared/toolbar.tsx'
import { hiringApi, STAGE_LABELS, type Hiring, type HiringStage } from './api.ts'
import { HiringRow, PAGE, PageTitle } from './parts.tsx'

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
    <div className={PAGE}>
      <PageTitle title="Revisión" subtitle="Todas las solicitudes de vacante.">
        {items && <PendingPill count={pendingCount} label="por atender" empty="Nada por atender" />}
      </PageTitle>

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

      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}
      {items && <ResultCount count={visible.length} singular="solicitud" plural="solicitudes" />}
      {items && visible.length === 0 && <p className={`${CARD} p-6 text-center text-sm text-muted`}>No hay solicitudes con este filtro.</p>}
      {visible.map((item) => (
        <HiringRow key={item.id} item={item} showRequester />
      ))}
    </div>
  )
}
