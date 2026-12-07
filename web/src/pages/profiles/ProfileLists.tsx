import { Briefcase, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { messageOf } from '../admin/ui.ts'
import { profilesApi, type JobProfileSummary, type MyJobProfile } from './api.ts'
import { ProfileStatusBadge, ProfileView } from './ProfileView.tsx'
import {
  Alert,
  buttonClasses,
  CARD,
  DetailSkeleton,
  FilterSelect,
  ListRow,
  ListSkeleton,
  ResultCount,
  SearchBox,
  Toolbar,
} from '../../ui/index.ts'

type StatusFilter = 'active' | 'inactive' | 'all'

export function CatalogTab({ isHr }: { isHr: boolean }) {
  const [items, setItems] = useState<JobProfileSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [department, setDepartment] = useState('all')
  const [status, setStatus] = useState<StatusFilter>('active')

  useEffect(() => {
    let cancelled = false
    profilesApi
      .list()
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

  const departments = useMemo(() => {
    const names = new Set<string>()
    for (const item of items ?? []) names.add(item.departmentName)
    return [...names].sort((a, b) => a.localeCompare(b))
  }, [items])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      if (isHr && status === 'active' && !item.isActive) return false
      if (isHr && status === 'inactive' && item.isActive) return false
      if (department !== 'all' && item.departmentName !== department) return false
      if (!term) return true
      return `${item.title} ${item.departmentName} ${item.area ?? ''} ${item.hierarchyLevel ?? ''}`.toLowerCase().includes(term)
    })
  }, [items, isHr, status, department, search])

  return (
    <div className="flex flex-col gap-4">
      <Toolbar>
        <SearchBox
          label="Buscar perfil"
          placeholder="Buscar por puesto, departamento, área o nivel"
          value={search}
          onChange={setSearch}
        />
        <FilterSelect
          label="Filtrar por departamento"
          value={department}
          onChange={setDepartment}
          options={[{ value: 'all', label: 'Todos los departamentos' }, ...departments.map((name) => ({ value: name, label: name }))]}
        />
        {isHr && (
          <FilterSelect
            label="Filtrar por estatus"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'active', label: `Activos (${(items ?? []).filter((i) => i.isActive).length})` },
              { value: 'inactive', label: `Inactivos (${(items ?? []).filter((i) => !i.isActive).length})` },
              { value: 'all', label: `Todos (${items?.length ?? 0})` },
            ]}
          />
        )}
        {isHr && (
          <Link to="/perfiles/nuevo" className={buttonClasses()}>
            <Plus size={16} aria-hidden="true" /> Nuevo perfil
          </Link>
        )}
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {!items && !error && <ListSkeleton />}

      {items && (
        <>
          <ResultCount count={visible.length} singular="perfil" plural="perfiles" />
          {visible.length === 0 && (
            <p className={`${CARD} p-6 text-center text-sm text-muted`}>
              {items.length === 0 ? 'Aún no hay perfiles de puesto registrados.' : 'Sin perfiles con este filtro.'}
            </p>
          )}
          {visible.map((item) => (
            <ListRow
              key={item.id}
              to={`/perfiles/${item.id}`}
              leading={
                <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                  <Briefcase size={18} />
                </span>
              }
              title={item.title}
              subtitle={[
                item.departmentName,
                item.area,
                item.hierarchyLevel,
                isHr && item.employeesCount > 0
                  ? item.employeesCount === 1
                    ? '1 colaborador'
                    : `${item.employeesCount} colaboradores`
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              right={isHr && status === 'all' ? <ProfileStatusBadge isActive={item.isActive} /> : null}
            />
          ))}
        </>
      )}
    </div>
  )
}

export function MyProfileTab() {
  const [data, setData] = useState<MyJobProfile | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    profilesApi
      .mine()
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (error) return <Alert tone="danger">{error}</Alert>
  if (!data) return <DetailSkeleton />

  if (!data.profile) {
    return (
      <div className={`${CARD} p-6 text-sm text-muted`}>
        {data.jobTitle
          ? `Aún no hay una ficha descriptiva publicada en el catálogo para tu puesto (${data.jobTitle}). Consulta con Recursos Humanos.`
          : 'Tu ficha aún no tiene un puesto o perfil asignado. Consulta con Recursos Humanos.'}
      </div>
    )
  }

  return <ProfileView profile={data.profile} />
}
