import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import {
  formatDate,
  STAGE_LABELS,
  STAGE_TONES,
  type Termination,
  terminationsApi,
  TYPE_LABELS,
} from './api.ts'
import { ListRow } from './parts.tsx'
import {
  Alert,
  Badge,
  buttonClasses,
  EmptyState,
  FilterSelect,
  ListSkeleton,
  Page,
  PageHeader,
  ProgressSteps,
  ResultCount,
  SearchBox,
  Toolbar,
} from '../../ui/index.ts'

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
  // Sin elección, abre en el primer grupo que tenga algo (o en «Todas»): nunca en una lista vacía.
  const [chosenGroup, setGroup] = useState<Group | null>(null)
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

  const group: Group = chosenGroup ?? GROUPS.find((item) => item.id !== 'all' && (items ?? []).some(item.test))?.id ?? 'all'

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    const test = GROUPS.find((item) => item.id === group)!.test
    return (items ?? []).filter(
      (item) => test(item) && (!term || `${item.employeeName} ${item.employeeNumber}`.toLowerCase().includes(term)),
    )
  }, [items, group, search])

  return (
    <Page>
      <PageHeader
        eyebrow="SOLICITUDES DE BAJA"
        title="Mis solicitudes"
        subtitle="Seguimiento de las bajas que has solicitado."
        actions={
          <Link to="/bajas/nueva" className={buttonClasses()}>
            <Plus size={16} aria-hidden="true" /> Nueva solicitud
          </Link>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {!items && !error && <ListSkeleton />}

      {items && (
        <>
          <Toolbar>
            <SearchBox label="Buscar colaborador" placeholder="Buscar por nombre o número" value={search} onChange={setSearch} />
            {/* Cada opción lleva su número: hace de resumen del panel. */}
            <FilterSelect
              label="Filtrar solicitudes"
              value={group}
              onChange={setGroup}
              options={GROUPS.map((item) => ({ value: item.id, label: `${item.label} (${items.filter(item.test).length})` }))}
            />
          </Toolbar>

          <ResultCount count={visible.length} singular="solicitud" plural="solicitudes" />

          {visible.length === 0 && (
            <EmptyState>
              {items.length === 0 ? 'Aún no has solicitado ninguna baja.' : 'No hay solicitudes en este grupo.'}
            </EmptyState>
          )}

          {visible.map((item) => (
            <ListRow
              key={item.id}
              id={item.id}
              title={item.employeeName}
              subtitle={`${TYPE_LABELS[item.type]} · fecha propuesta ${formatDate(item.effectiveDate)} · ${item.employeeNumber}`}
              right={<Badge tone={STAGE_TONES[item.stage]}>{STAGE_LABELS[item.stage]}</Badge>}
            >
              <ProgressSteps progress={item.progress} />
            </ListRow>
          ))}
        </>
      )}
    </Page>
  )
}
