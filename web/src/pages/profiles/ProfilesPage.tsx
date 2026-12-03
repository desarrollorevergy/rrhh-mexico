import { Briefcase, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { BUTTON_PRIMARY, ERROR_BOX, messageOf } from '../admin/ui.ts'
import { CARD, ListRow } from '../shared/requests.tsx'
import { FilterSelect, ResultCount, SearchBox, Toolbar } from '../shared/toolbar.tsx'
import { profilesApi, type JobProfileSummary, type MyJobProfile } from './api.ts'
import { ProfileStatusBadge, ProfileView } from './ProfileView.tsx'

type TabId = 'catalog' | 'mine'
type StatusFilter = 'active' | 'inactive' | 'all'

function CatalogTab({ isHr }: { isHr: boolean }) {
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
            width="sm:w-44"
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
          <Link to="/perfiles/nuevo" className={`${BUTTON_PRIMARY} flex items-center gap-1.5`}>
            <Plus size={16} aria-hidden="true" /> Nuevo perfil
          </Link>
        )}
      </Toolbar>

      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}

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
                <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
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
              right={isHr ? <ProfileStatusBadge isActive={item.isActive} /> : null}
            />
          ))}
        </>
      )}
    </div>
  )
}

function MyProfileTab() {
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

  if (error) return <p role="alert" className={ERROR_BOX}>{error}</p>
  if (!data) return null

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

// Perfiles de Puesto (módulo 09): catálogo para RRHH, responsables y Dirección; «Mi perfil» para todos.
export default function ProfilesPage() {
  const { roles } = useAuth()
  const [params, setParams] = useSearchParams()
  const isHr = hasRole(roles, 'rrhh')
  const canBrowse = isHr || hasRole(roles, 'supervisor', 'direccion')

  const tabs: { id: TabId; label: string }[] = [
    ...(canBrowse ? [{ id: 'catalog' as const, label: 'Catálogo' }] : []),
    { id: 'mine', label: 'Mi perfil' },
  ]

  const tab = tabs.find((item) => item.id === params.get('vista'))?.id ?? tabs[0]!.id
  const select = (id: TabId) => setParams(id === tabs[0]!.id ? {} : { vista: id }, { replace: true })

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 text-text min-[700px]:px-8">
      <p className="text-[13px] font-bold text-accent">PERFILES DE PUESTO</p>
      <h1 className="text-2xl font-bold">{canBrowse ? 'Catálogo de Perfiles' : 'Mi Perfil de Puesto'}</h1>

      {tabs.length > 1 && (
        <div role="tablist" className="mt-4 flex gap-1 border-b border-border">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              onClick={() => select(item.id)}
              className={`-mb-px cursor-pointer border-b-2 px-4 py-2 text-sm font-semibold ${
                tab === item.id ? 'border-accent text-accent' : 'border-transparent text-muted hover:text-text'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      <div className="mt-4">
        {tab === 'catalog' && <CatalogTab isHr={isHr} />}
        {tab === 'mine' && <MyProfileTab />}
      </div>
    </div>
  )
}
