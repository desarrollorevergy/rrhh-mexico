import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import { hiringApi, type Hiring } from './api.ts'
import { HiringRow } from './parts.tsx'
import {
  Alert,
  buttonClasses,
  EmptyState,
  FilterSelect,
  ListSkeleton,
  Page,
  PageHeader,
  ResultCount,
  SearchBox,
  Toolbar,
} from '../../ui/index.ts'

type Group = 'open' | 'authorized' | 'filled' | 'closed' | 'all'

const GROUPS: { id: Group; label: string; test: (item: Hiring) => boolean }[] = [
  { id: 'open', label: 'En aprobación', test: (item) => item.stage.startsWith('pending') },
  { id: 'authorized', label: 'Autorizadas', test: (item) => item.stage === 'authorized' },
  { id: 'filled', label: 'Cubiertas', test: (item) => item.stage === 'filled' },
  { id: 'closed', label: 'Rechazadas o canceladas', test: (item) => item.stage === 'rejected' || item.stage === 'cancelled' },
  { id: 'all', label: 'Todas', test: () => true },
]

// Panel de seguimiento de las vacantes que pidió quien consulta (responsable o RRHH).
export default function MinePage() {
  const [items, setItems] = useState<Hiring[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Sin elección, abre en el primer grupo que tenga algo (o en «Todas»): nunca en una lista vacía.
  const [chosenGroup, setGroup] = useState<Group | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    hiringApi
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
      (item) => test(item) && (!term || `${item.jobTitle} ${item.folio} ${item.departmentName}`.toLowerCase().includes(term)),
    )
  }, [items, group, search])

  return (
    <Page>
      <PageHeader
        eyebrow="CONTRATACIÓN"
        title="Mis solicitudes"
        subtitle="Seguimiento de las vacantes que has pedido."
        actions={
          <Link to="/contratacion/nueva" className={buttonClasses()}>
            <Plus size={16} aria-hidden="true" /> Nueva solicitud
          </Link>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {!items && !error && <ListSkeleton />}

      {items && (
        <>
          <Toolbar>
            <SearchBox label="Buscar vacante" placeholder="Buscar por puesto, folio o departamento" value={search} onChange={setSearch} />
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
              {items.length === 0 ? 'Aún no has pedido ninguna vacante.' : 'No hay solicitudes en este grupo.'}
            </EmptyState>
          )}
          {visible.map((item) => (
            <HiringRow key={item.id} item={item} />
          ))}
        </>
      )}
    </Page>
  )
}
