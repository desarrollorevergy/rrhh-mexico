import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BUTTON_PRIMARY, ERROR_BOX, messageOf } from '../admin/ui.ts'
import { FilterSelect, ResultCount, SearchBox, Toolbar } from '../shared/toolbar.tsx'
import { formatDate, terminationsApi, TYPE_LABELS, type Termination } from './api.ts'
import { CARD, ListRow, PAGE, PageTitle, ProgressSteps, StageBadge } from './parts.tsx'

type Group = 'open' | 'processed' | 'closed' | 'all'

const GROUPS: { id: Group; label: string; test: (item: Termination) => boolean }[] = [
  { id: 'open', label: 'En curso', test: (item) => item.stage.startsWith('pending') },
  { id: 'processed', label: 'Procesadas', test: (item) => item.stage === 'processed' },
  { id: 'closed', label: 'Rechazadas o canceladas', test: (item) => item.stage === 'rejected' || item.stage === 'cancelled' },
  { id: 'all', label: 'Todas', test: () => true },
]

// Panel de seguimiento de las bajas que solicitó quien consulta (responsable o RRHH).
// Cada fila abre el detalle, donde están el seguimiento completo y las acciones.
export default function MinePage() {
  const [items, setItems] = useState<Termination[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [group, setGroup] = useState<Group>('open')
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    terminationsApi
      .mine()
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
    const test = GROUPS.find((item) => item.id === group)!.test
    return (items ?? []).filter(
      (item) => test(item) && (!term || `${item.employeeName} ${item.employeeNumber}`.toLowerCase().includes(term)),
    )
  }, [items, group, search])

  return (
    <div className={PAGE}>
      <PageTitle title="Mis solicitudes" subtitle="Seguimiento de las bajas que has solicitado.">
        <Link to="/bajas/nueva" className={`${BUTTON_PRIMARY} flex items-center gap-1.5`}>
          <Plus size={16} aria-hidden="true" /> Nueva solicitud
        </Link>
      </PageTitle>

      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}

      {items && (
        <>
          <Toolbar>
            <SearchBox label="Buscar colaborador" placeholder="Buscar por nombre o número" value={search} onChange={setSearch} />
            {/* Cada opción lleva su número: hace de resumen del panel. */}
            <FilterSelect
              label="Filtrar solicitudes"
              width="sm:w-64"
              value={group}
              onChange={setGroup}
              options={GROUPS.map((item) => ({ value: item.id, label: `${item.label} (${items.filter(item.test).length})` }))}
            />
          </Toolbar>

          <ResultCount count={visible.length} singular="solicitud" plural="solicitudes" />

          {visible.length === 0 && (
            <p className={`${CARD} p-6 text-center text-sm text-muted`}>
              {items.length === 0 ? 'Aún no has solicitado ninguna baja.' : 'No hay solicitudes en este grupo.'}
            </p>
          )}

          {visible.map((item) => (
            <ListRow
              key={item.id}
              id={item.id}
              title={item.employeeName}
              subtitle={`${TYPE_LABELS[item.type]} · fecha propuesta ${formatDate(item.effectiveDate)} · ${item.employeeNumber}`}
              right={<StageBadge stage={item.stage} />}
            >
              <ProgressSteps progress={item.progress} />
            </ListRow>
          ))}
        </>
      )}
    </div>
  )
}
