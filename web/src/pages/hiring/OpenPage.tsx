import { useEffect, useMemo, useState } from 'react'
import { messageOf } from '../admin/ui.ts'
import { hiringApi, type Hiring } from './api.ts'
import { HiringRow } from './parts.tsx'
import { Alert, EmptyState, ListSkeleton, Page, PageHeader, PendingPill, ResultCount, SearchBox, Toolbar } from '../../ui/index.ts'

/** Lo que espera a RRHH en una vacante abierta (0 = nada): contratar a elegidos o buscar candidatos. */
function hrWork(item: Hiring): number {
  const summary = item.candidateSummary
  if (summary.selected > 0) return 2 // elegidos pendientes de contratar
  if (summary.total - summary.discarded - summary.hired === 0) return 1 // sin candidatos en proceso
  return 0
}

// Vacantes abiertas: las autorizadas por Dirección que aún tienen plazas. Es la mesa de trabajo de
// RRHH para buscar candidatos, evaluarlos y contratar; primero las que tienen algo pendiente.
export default function OpenPage() {
  const [items, setItems] = useState<Hiring[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    hiringApi
      .all()
      .then((list) => {
        if (!cancelled) setItems(list.filter((item) => item.stage === 'authorized'))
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
    return (items ?? [])
      .filter((item) => !term || `${item.jobTitle} ${item.folio} ${item.departmentName} ${item.requestedByName}`.toLowerCase().includes(term))
      .sort((a, b) => hrWork(b) - hrWork(a) || a.startDate.localeCompare(b.startDate))
  }, [items, search])

  const withWork = (items ?? []).filter((item) => hrWork(item) > 0).length

  return (
    <Page>
      <PageHeader
        eyebrow="CONTRATACIÓN"
        title="Vacantes abiertas"
        subtitle="Autorizadas por Dirección y con plazas por cubrir. Primero las que tienen candidatos por atender."
        actions={items && <PendingPill count={withWork} label="con trabajo pendiente" empty="Nada pendiente" />}
      />

      <Toolbar>
        <SearchBox label="Buscar vacante" placeholder="Buscar por puesto, folio, departamento o solicitante" value={search} onChange={setSearch} />
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {!items && !error && <ListSkeleton />}
      {items && <ResultCount count={visible.length} singular="vacante" plural="vacantes" />}
      {items && visible.length === 0 && (
        <EmptyState>{items.length === 0 ? 'No hay vacantes abiertas en este momento.' : 'No hay vacantes con esta búsqueda.'}</EmptyState>
      )}
      {visible.map((item) => (
        <HiringRow key={item.id} item={item} showRequester hideStage />
      ))}
    </Page>
  )
}
