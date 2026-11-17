import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BUTTON_PRIMARY, ERROR_BOX, INPUT, messageOf } from '../admin/ui.ts'
import { CARD } from '../shared/requests.tsx'
import { hiringApi, type Hiring } from './api.ts'
import { HiringRow, PAGE, PageTitle } from './parts.tsx'

type Group = 'open' | 'authorized' | 'closed' | 'all'

const GROUPS: { id: Group; label: string; test: (item: Hiring) => boolean }[] = [
  { id: 'open', label: 'En aprobación', test: (item) => item.stage.startsWith('pending') },
  { id: 'authorized', label: 'Autorizadas', test: (item) => item.stage === 'authorized' },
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
          <div role="tablist" aria-label="Filtrar solicitudes" className="grid grid-cols-2 gap-2 min-[700px]:grid-cols-4">
            {GROUPS.map((item) => {
              const selected = group === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setGroup(item.id)}
                  className={`${CARD} cursor-pointer px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-accent ${
                    selected ? 'border-accent ring-2 ring-accent/30' : 'hover:bg-accent-soft'
                  }`}
                >
                  <span className="block text-2xl font-bold">{items.filter(item.test).length}</span>
                  <span className="text-xs font-semibold text-muted">{item.label}</span>
                </button>
              )
            })}
          </div>

          <input
            type="search"
            aria-label="Buscar vacante"
            placeholder="Buscar por puesto, folio o departamento"
            className={INPUT}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          {visible.length === 0 && (
            <p className={`${CARD} p-4 text-sm text-muted`}>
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
