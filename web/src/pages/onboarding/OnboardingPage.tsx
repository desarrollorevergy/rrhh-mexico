import { ArrowDown, ArrowUp, ChevronRight, ExternalLink, Link2, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { messageOf } from '../admin/ui.ts'
import { ProfileStatusBadge } from '../profiles/ProfileView.tsx'
import { groupLabel, hostOf, onboardingApi, type OnboardingMaterial } from './api.ts'
import {
  Alert,
  buttonClasses,
  CARD,
  Eyebrow,
  FilterSelect,
  ListSkeleton,
  ResultCount,
  SearchBox,
  Toolbar,
} from '../../ui/index.ts'

type StatusFilter = 'all' | 'active' | 'inactive'

/** Clave del grupo: 'general' o el id del perfil de puesto. */
const groupKey = (m: OnboardingMaterial): string => (m.jobProfileId === null ? 'general' : String(m.jobProfileId))

const ICON_BUTTON =
  'flex size-8 cursor-pointer items-center justify-center rounded-control text-secondary hover:bg-accent-soft disabled:cursor-default disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-accent'

function MaterialRow({
  material,
  canMoveUp,
  canMoveDown,
  showMove,
  busy,
  onMove,
}: {
  material: OnboardingMaterial
  canMoveUp: boolean
  canMoveDown: boolean
  showMove: boolean
  busy: boolean
  onMove: (direction: 'up' | 'down') => void
}) {
  const { pathname } = useLocation()
  return (
    <div className={`${CARD} flex items-center gap-1 pr-2`}>
      <Link
        to={`/onboarding/materiales/${material.id}`}
        state={{ from: pathname }}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-l-2xl p-4 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
      >
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
          <Link2 size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <strong className="truncate text-sm">{material.title}</strong>
            {!material.isActive && <ProfileStatusBadge isActive={false} />}
          </span>
          <span className="mt-0.5 block truncate text-xs text-muted">
            {[hostOf(material.url), material.description].filter(Boolean).join(' · ')}
          </span>
        </span>
      </Link>
      <a
        href={material.url}
        target="_blank"
        rel="noopener noreferrer"
        title="Abrir el enlace"
        aria-label={`Abrir el enlace de ${material.title}`}
        className={ICON_BUTTON}
      >
        <ExternalLink size={16} />
      </a>
      {showMove && (
        <>
          <button
            type="button"
            title="Subir"
            aria-label={`Subir ${material.title}`}
            disabled={!canMoveUp || busy}
            onClick={() => onMove('up')}
            className={ICON_BUTTON}
          >
            <ArrowUp size={16} />
          </button>
          <button
            type="button"
            title="Bajar"
            aria-label={`Bajar ${material.title}`}
            disabled={!canMoveDown || busy}
            onClick={() => onMove('down')}
            className={ICON_BUTTON}
          >
            <ArrowDown size={16} />
          </button>
        </>
      )}
      {/* El chevron cierra la fila, como en el resto de listas: las acciones quedan antes. Mismo destino que el título. */}
      <Link to={`/onboarding/materiales/${material.id}`} state={{ from: pathname }} tabIndex={-1} aria-hidden="true" className="flex self-stretch items-center pl-1 text-muted hover:text-text">
        <ChevronRight size={18} />
      </Link>
    </div>
  )
}

function MaterialsTab() {
  const [items, setItems] = useState<OnboardingMaterial[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [group, setGroup] = useState('all')
  const [status, setStatus] = useState<StatusFilter>('all')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    onboardingApi
      .materials()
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

  const groups = useMemo(() => {
    const seen = new Map<string, string>()
    for (const item of items ?? []) if (!seen.has(groupKey(item))) seen.set(groupKey(item), groupLabel(item))
    return [...seen.entries()].map(([value, label]) => ({ value, label }))
  }, [items])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      if (status === 'active' && !item.isActive) return false
      if (status === 'inactive' && item.isActive) return false
      if (group !== 'all' && groupKey(item) !== group) return false
      if (!term) return true
      return `${item.title} ${item.description ?? ''} ${item.jobProfileTitle ?? ''} ${item.url}`.toLowerCase().includes(term)
    })
  }, [items, status, group, search])

  // El orden se cambia viendo el grupo completo: sin búsqueda ni filtro de estatus.
  const showMove = !search.trim() && status === 'all'

  const move = async (id: number, direction: 'up' | 'down') => {
    setBusy(true)
    setError(null)
    try {
      setItems(await onboardingApi.moveMaterial(id, direction))
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  // Lista agrupada en el orden en que llega (generales primero y luego por perfil).
  const sections = useMemo(() => {
    const result: { key: string; label: string; items: OnboardingMaterial[] }[] = []
    for (const item of visible) {
      const key = groupKey(item)
      const last = result[result.length - 1]
      if (last?.key === key) last.items.push(item)
      else result.push({ key, label: groupLabel(item), items: [item] })
    }
    return result
  }, [visible])

  return (
    <div className="flex flex-col gap-4">
      <Toolbar>
        <SearchBox label="Buscar material" placeholder="Buscar por título, descripción, puesto o enlace" value={search} onChange={setSearch} />
        <FilterSelect
          label="Filtrar por grupo"
          value={group}
          onChange={setGroup}
          options={[{ value: 'all', label: 'Todos los grupos' }, ...groups]}
        />
        <FilterSelect
          label="Filtrar por estatus"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: `Todos (${items?.length ?? 0})` },
            { value: 'active', label: `Activos (${(items ?? []).filter((i) => i.isActive).length})` },
            { value: 'inactive', label: `Inactivos (${(items ?? []).filter((i) => !i.isActive).length})` },
          ]}
        />
        <Link to="/onboarding/materiales/nuevo" className={`${buttonClasses()} shrink-0`}>
          <Plus size={16} aria-hidden="true" /> Nuevo material
        </Link>
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {!items && !error && <ListSkeleton />}

      {items && (
        <>
          <ResultCount count={visible.length} singular="material" plural="materiales" />
          {visible.length === 0 && (
            <p className={`${CARD} p-6 text-center text-sm text-muted`}>
              {items.length === 0
                ? 'Aún no hay materiales. Agrega los generales (reglamento, código de ética…) y los de cada perfil de puesto.'
                : 'Sin materiales con este filtro.'}
            </p>
          )}
          {sections.map((section) => (
            <section key={section.key} className="flex flex-col gap-2">
              <h2 className="mt-2 text-overline text-secondary uppercase">{section.label}</h2>
              {section.items.map((item, index) => (
                <MaterialRow
                  key={item.id}
                  material={item}
                  showMove={showMove}
                  canMoveUp={index > 0}
                  canMoveDown={index < section.items.length - 1}
                  busy={busy}
                  onMove={(direction) => void move(item.id, direction)}
                />
              ))}
            </section>
          ))}
        </>
      )}
    </div>
  )
}

// Onboarding (módulo 05). Etapa 1: catálogo de materiales para RRHH.
export default function OnboardingPage() {
  const { roles } = useAuth()
  const isHr = hasRole(roles, 'rrhh')

  return (
    <div className="mx-auto max-w-wide px-4 py-6 text-text min-[700px]:px-8">
      <Eyebrow>ONBOARDING</Eyebrow>
      <h1 className="text-page-title">Materiales de inducción</h1>
      <p className="mt-1 text-sm text-muted">
        Los generales se asignan a todos los colaboradores nuevos; los de un perfil, solo a quien ocupe ese puesto.
      </p>
      <div className="mt-4">
        {isHr ? (
          <MaterialsTab />
        ) : (
          <p className={`${CARD} p-6 text-sm text-muted`}>Tu onboarding estará disponible aquí próximamente.</p>
        )}
      </div>
    </div>
  )
}
