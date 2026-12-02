import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BUTTON_PRIMARY, ERROR_BOX, messageOf } from '../admin/ui.ts'
import { CARD } from '../shared/requests.tsx'
import { FilterSelect, ResultCount, SearchBox, Toolbar } from '../shared/toolbar.tsx'
import { hiringApi, type Hiring } from './api.ts'
import { HiringRow, PAGE, PageTitle } from './parts.tsx'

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
  const [group, setGroup] = useState<Group>('open')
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

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    const test = GROUPS.find((item) => item.id === group)!.test
    return (items ?? []).filter(
      (item) => test(item) && (!term || `${item.jobTitle} ${item.folio} ${item.departmentName}`.toLowerCase().includes(term)),
    )
  }, [items, group, search])

  return (
    <div className={PAGE}>
      <PageTitle title="Mis solicitudes" subtitle="Seguimiento de las vacantes que has pedido.">
        <Link to="/contratacion/nueva" className={`${BUTTON_PRIMARY} flex items-center gap-1.5`}>
          <Plus size={16} aria-hidden="true" /> Nueva solicitud
        </Link>
      </PageTitle>

      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}

      {items && (
        <>
          <Toolbar>
            <SearchBox label="Buscar vacante" placeholder="Buscar por puesto, folio o departamento" value={search} onChange={setSearch} />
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
              {items.length === 0 ? 'Aún no has pedido ninguna vacante.' : 'No hay solicitudes en este grupo.'}
            </p>
          )}
          {visible.map((item) => (
            <HiringRow key={item.id} item={item} />
          ))}
        </>
      )}
    </div>
  )
}
