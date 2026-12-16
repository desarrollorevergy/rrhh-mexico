import { Download, Eye, FileText, Pencil, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Alert, Button, CARD, cx, EmptyState, ListSkeleton, Page, PageHeader, SearchBox, Toolbar } from '../../ui/index.ts'
import { documentsApi, downloadUrl, TYPE_META, updatedLabel, type DocumentType, type HrDocument } from './api.ts'
import { DocumentDialog } from './DocumentDialog.tsx'

type TypeFilter = 'todos' | DocumentType

const FILTERS: readonly { value: TypeFilter; label: string }[] = [
  { value: 'todos', label: 'Todos los documentos' },
  { value: 'formato', label: 'Formatos' },
  { value: 'politica', label: 'Políticas' },
]

/** Quita acentos y mayúsculas para buscar «politica» y encontrar «Política». */
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/**
 * Formatos y políticas de RRHH en tarjetas, con buscador y filtro por tipo. Cada tarjeta se puede ver
 * (abre el documento en otra pestaña) y, si está en SharePoint u OneDrive, descargar. RRHH publica,
 * edita y elimina desde la misma pantalla.
 */
export default function DocumentsPage() {
  const { roles } = useAuth()
  const canManage = hasRole(roles, 'rrhh')
  const [items, setItems] = useState<HrDocument[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  const [type, setType] = useState<TypeFilter>('todos')
  // undefined: cerrada · null: nuevo · documento: editar.
  const [editing, setEditing] = useState<HrDocument | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    documentsApi
      .list()
      .then((list) => {
        if (!cancelled) setItems(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar los documentos')
      })
    return () => {
      cancelled = true
    }
  }, [reload])

  const filtered = useMemo(() => {
    const needle = normalize(query.trim())
    return (items ?? []).filter(
      (item) => (type === 'todos' || item.type === type) && (!needle || normalize(`${item.title} ${item.description ?? ''}`).includes(needle)),
    )
  }, [items, query, type])

  const countOf = (filter: TypeFilter) => (items ?? []).filter((item) => filter === 'todos' || item.type === filter).length

  return (
    <Page>
      <PageHeader
        eyebrow="FORMATOS Y POLÍTICAS"
        title="Formatos y políticas"
        subtitle="Consulta y descarga los reglamentos vigentes, las plantillas y las solicitudes de Recursos Humanos."
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden="true" />
              Nuevo documento
            </Button>
          )
        }
      />

      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder="Buscar un formato o una política…" label="Buscar documentos" />
        {items !== null && (
          <p className="shrink-0 text-sm text-muted sm:ml-auto">
            {filtered.length === 1 ? '1 documento' : `${filtered.length} documentos`}
          </p>
        )}
      </Toolbar>

      <div role="group" aria-label="Tipo de documento" className="flex flex-wrap gap-2">
        {FILTERS.map((filter) => {
          const active = type === filter.value
          return (
            <button
              key={filter.value}
              type="button"
              aria-pressed={active}
              onClick={() => setType(filter.value)}
              className={cx(
                'flex cursor-pointer items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                active ? 'border-primary bg-primary text-on-primary' : 'border-border bg-surface text-secondary hover:border-accent hover:text-accent',
              )}
            >
              {filter.label}
              {items !== null && (
                <span className={cx('rounded-full px-1.5 text-xs tabular-nums', active ? 'bg-white/20' : 'bg-bg text-muted')}>{countOf(filter.value)}</span>
              )}
            </button>
          )
        })}
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {items === null && !error && <ListSkeleton />}

      {items !== null &&
        (filtered.length === 0 ? (
          <EmptyState
            action={
              canManage && items.length === 0 ? (
                <Button variant="secondary" onClick={() => setEditing(null)}>
                  Publicar el primero
                </Button>
              ) : undefined
            }
          >
            {items.length === 0 ? 'Recursos Humanos aún no ha publicado formatos ni políticas.' : 'Ningún documento coincide con la búsqueda.'}
          </EmptyState>
        ) : (
          <ul className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((item) => (
              <li key={item.id}>
                <DocumentCard item={item} onEdit={canManage ? () => setEditing(item) : undefined} />
              </li>
            ))}
          </ul>
        ))}

      {editing !== undefined && (
        <DocumentDialog
          item={editing ?? undefined}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined)
            setReload((value) => value + 1)
          }}
        />
      )}
    </Page>
  )
}

const ACTION = 'flex items-center gap-1.5 rounded-control text-sm font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/** Tarjeta de un documento: icono, título, fecha, tipo, descripción y las acciones Ver / Descargar (y Editar, para RRHH). */
function DocumentCard({ item, onEdit }: { item: HrDocument; onEdit?: () => void }) {
  const download = downloadUrl(item.url)
  return (
    <article className={cx(CARD, 'flex h-full flex-col p-5')}>
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-control bg-danger-soft text-danger">
          <FileText size={22} />
        </span>
        <div className="min-w-0">
          <h3 className="text-base leading-snug font-bold text-text">{item.title}</h3>
          <p className="mt-0.5 text-xs text-muted">Actualizado el {updatedLabel(item.updatedAt)}</p>
        </div>
      </div>
      <span className="mt-4 self-start rounded-md bg-bg px-2 py-0.5 text-[0.6875rem] font-bold tracking-wide text-secondary uppercase">
        {TYPE_META[item.type].label}
      </span>
      {item.description && <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-secondary">{item.description}</p>}
      <div className="mt-auto pt-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border pt-3">
          <a href={item.url} target="_blank" rel="noopener noreferrer" className={ACTION}>
            <Eye size={16} aria-hidden="true" />
            Ver
            <span className="sr-only"> «{item.title}» (se abre en otra pestaña)</span>
          </a>
          {download && (
            <a href={download} target="_blank" rel="noopener noreferrer" className={ACTION}>
              <Download size={16} aria-hidden="true" />
              Descargar
              <span className="sr-only"> «{item.title}»</span>
            </a>
          )}
          {onEdit && (
            <button type="button" onClick={onEdit} className={cx(ACTION, 'ml-auto cursor-pointer text-muted hover:text-accent')}>
              <Pencil size={15} aria-hidden="true" />
              Editar
              <span className="sr-only"> «{item.title}»</span>
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
