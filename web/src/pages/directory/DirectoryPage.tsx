import { Mail, Phone, UserRound } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { apiGet } from '../../api/client.ts'
import { Alert, Avatar, CARD, cx, EmptyState, FilterSelect, ListSkeleton, Page, PageHeader, SearchBox, Toolbar } from '../../ui/index.ts'

// Directorio de empleados activos con sus datos laborales (decisión del usuario, 2026-12-15).
// Nada personal: correo y teléfono son los de empresa.

interface DirectoryEntry {
  id: number
  fullName: string
  jobTitle: string | null
  department: string | null
  email: string | null
  workPhone: string | null
  supervisorName: string | null
}

/** Quita acentos y mayúsculas para buscar «garcia» y encontrar «García». */
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export default function DirectoryPage() {
  const [items, setItems] = useState<DirectoryEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [department, setDepartment] = useState('todos')

  useEffect(() => {
    let cancelled = false
    apiGet<DirectoryEntry[]>('/api/directory')
      .then((list) => {
        if (!cancelled) setItems(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el directorio')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const departments = useMemo(
    () => [...new Set((items ?? []).map((item) => item.department).filter((name): name is string => !!name))].sort((a, b) => a.localeCompare(b, 'es')),
    [items],
  )

  const filtered = useMemo(() => {
    const needle = normalize(query.trim())
    return (items ?? []).filter(
      (item) =>
        (department === 'todos' || item.department === department) &&
        (!needle || normalize([item.fullName, item.jobTitle, item.department, item.email].filter(Boolean).join(' ')).includes(needle)),
    )
  }, [items, query, department])

  return (
    <Page>
      <PageHeader eyebrow="DIRECTORIO" title="Directorio" subtitle="Datos de contacto de empresa de los colaboradores de Revergy." />

      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar por nombre, puesto, departamento o correo…" label="Buscar en el directorio" />
        <FilterSelect
          label="Departamento"
          value={department}
          onChange={setDepartment}
          options={[{ value: 'todos', label: 'Todos los departamentos' }, ...departments.map((name) => ({ value: name, label: name }))]}
        />
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {items === null && !error && <ListSkeleton />}

      {items !== null && (
        <>
          <p className="-mb-2 text-xs text-muted">{filtered.length === 1 ? '1 persona' : `${filtered.length} personas`}</p>
          {filtered.length === 0 ? (
            <EmptyState>{items.length === 0 ? 'Aún no hay colaboradores en el directorio.' : 'Nadie coincide con la búsqueda.'}</EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filtered.map((item) => (
                <li key={item.id}>
                  <PersonCard item={item} showDepartment={department === 'todos'} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Page>
  )
}

const CONTACT = 'flex min-w-0 items-center gap-2 rounded-control text-sm text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent'

/** Tarjeta de una persona: iniciales, nombre, puesto, departamento, contacto de empresa y responsable. */
function PersonCard({ item, showDepartment }: { item: DirectoryEntry; showDepartment: boolean }) {
  const subtitle = [item.jobTitle, showDepartment ? item.department : null].filter(Boolean).join(' · ')
  return (
    <article className={cx(CARD, 'flex h-full gap-3 p-4')}>
      <Avatar name={item.fullName} />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold" title={item.fullName}>
            {item.fullName}
          </h3>
          {subtitle && (
            <p className="truncate text-xs text-muted" title={subtitle}>
              {subtitle}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1">
          {item.email ? (
            <a href={`mailto:${item.email}`} className={CONTACT} title={item.email}>
              <Mail size={14} aria-hidden="true" className="shrink-0" />
              <span className="truncate">{item.email}</span>
            </a>
          ) : (
            <span className="flex items-center gap-2 text-sm text-faint">
              <Mail size={14} aria-hidden="true" className="shrink-0" />
              Sin correo de empresa
            </span>
          )}
          {item.workPhone && (
            <a href={`tel:${item.workPhone.replace(/[^\d+]/g, '')}`} className={CONTACT}>
              <Phone size={14} aria-hidden="true" className="shrink-0" />
              {item.workPhone}
            </a>
          )}
        </div>
        {item.supervisorName && (
          <p className="mt-auto flex items-center gap-2 border-t border-border pt-2 text-xs text-muted">
            <UserRound size={13} aria-hidden="true" className="shrink-0" />
            <span className="truncate">Responsable: {item.supervisorName}</span>
          </p>
        )}
      </div>
    </article>
  )
}
