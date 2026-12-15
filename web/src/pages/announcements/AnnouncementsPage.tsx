import { Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Alert, buttonClasses, EmptyState, FilterSelect, ListSkeleton, Page, PageHeader, ResultCount, SearchBox, Toolbar } from '../../ui/index.ts'
import { announcementsApi, visibilityOf, type Announcement, type Category } from './api.ts'
import { AnnouncementCard } from './parts.tsx'

type CategoryFilter = 'todos' | Category
type StatusFilter = 'vigentes' | 'no-vigentes' | 'todos'

/** Quita acentos y mayúsculas para buscar «nomina» y encontrar «Nómina». */
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Comunicados y avisos de RRHH. Todos ven los vigentes (fijados primero, luego lo más reciente);
 * RRHH publica y ve también los retirados y vencidos para gestionarlos.
 */
export default function AnnouncementsPage() {
  const { roles } = useAuth()
  const canManage = hasRole(roles, 'rrhh')
  const [items, setItems] = useState<Announcement[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<CategoryFilter>('todos')
  const [status, setStatus] = useState<StatusFilter>('vigentes')

  useEffect(() => {
    let cancelled = false
    announcementsApi
      .list(canManage)
      .then((list) => {
        if (!cancelled) setItems(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los comunicados')
      })
    return () => {
      cancelled = true
    }
  }, [canManage])

  const filtered = useMemo(() => {
    const needle = normalize(query.trim())
    return (items ?? []).filter((item) => {
      if (category !== 'todos' && item.category !== category) return false
      const live = visibilityOf(item) === 'vigente'
      if (status === 'vigentes' && !live) return false
      if (status === 'no-vigentes' && live) return false
      return !needle || normalize(`${item.title} ${item.body}`).includes(needle)
    })
  }, [items, query, category, status])

  return (
    <Page>
      <PageHeader
        eyebrow="COMUNICADOS"
        title="Comunicados"
        subtitle="Avisos y noticias de Recursos Humanos."
        actions={
          canManage && (
            <Link to="/comunicados/nuevo" className={buttonClasses()}>
              <Plus size={18} aria-hidden="true" />
              Nuevo comunicado
            </Link>
          )
        }
      />

      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar en los comunicados…" label="Buscar comunicados" />
        <FilterSelect
          label="Tipo"
          value={category}
          onChange={setCategory}
          options={[
            { value: 'todos', label: 'Avisos y noticias' },
            { value: 'aviso', label: 'Solo avisos' },
            { value: 'noticia', label: 'Solo noticias' },
          ]}
        />
        {canManage && (
          <FilterSelect
            label="Estado"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'vigentes', label: 'Publicados' },
              { value: 'no-vigentes', label: 'Retirados y vencidos' },
              { value: 'todos', label: 'Todos' },
            ]}
          />
        )}
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {items === null && !error && <ListSkeleton />}

      {items !== null && (
        <>
          <ResultCount count={filtered.length} singular="comunicado" plural="comunicados" />
          {filtered.length === 0 ? (
            <EmptyState
              action={
                canManage && items.length === 0 ? (
                  <Link to="/comunicados/nuevo" className={buttonClasses({ variant: 'secondary' })}>
                    Publicar el primero
                  </Link>
                ) : undefined
              }
            >
              {items.length === 0 ? 'Recursos Humanos aún no ha publicado comunicados.' : 'Ningún comunicado coincide con la búsqueda.'}
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((item) => (
                <li key={item.id}>
                  <AnnouncementCard item={item} showVisibility={canManage} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Page>
  )
}
