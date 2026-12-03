import { ExternalLink, Lock, MessageSquare, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/authContext.ts'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, messageOf } from '../admin/ui.ts'
import { formatMoment } from '../shared/format.ts'
import { CARD, ListRow } from '../shared/requests.tsx'
import { FilterSelect, PendingPill, ResultCount, SearchBox, Toolbar } from '../shared/toolbar.tsx'
import {
  canAccessComplaintsInbox,
  complaintsApi,
  STATUS_LABELS,
  STATUS_STYLES,
  TYPE_LABELS,
  TYPE_STYLES,
  type ComplaintStatus,
  type ComplaintSummary,
  type ComplaintType,
} from './api.ts'

type StatusFilter = 'open' | 'all' | ComplaintStatus
type TypeFilter = 'all' | ComplaintType

function StatusBadge({ status }: { status: ComplaintStatus }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  )
}

function TypeBadge({ type }: { type: ComplaintType }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${TYPE_STYLES[type]}`}>
      {TYPE_LABELS[type]}
    </span>
  )
}

function PrivateInbox() {
  const [items, setItems] = useState<ComplaintSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<StatusFilter>('open')
  const [type, setType] = useState<TypeFilter>('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    let cancelled = false
    complaintsApi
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

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      if (status === 'open' && item.status !== 'pendiente' && item.status !== 'en_investigacion') return false
      if (status !== 'open' && status !== 'all' && item.status !== status) return false
      if (type !== 'all' && item.reportType !== type) return false
      if (!term) return true
      return `${item.folio} ${item.departmentName ?? 'general'} ${item.preview}`.toLowerCase().includes(term)
    })
  }, [items, status, type, search])

  const openCount = (items ?? []).filter((item) => item.status === 'pendiente' || item.status === 'en_investigacion').length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[13px] font-bold text-accent">BUZÓN DE QUEJAS · BANDEJA PRIVADA</p>
          <h1 className="text-2xl font-bold">Registros Confidenciales</h1>
          <p className="mt-0.5 text-sm text-muted">Acceso exclusivo para Recursos Humanos y Comité de Ética.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {items && <PendingPill count={openCount} label="en atención" empty="Todo atendido" />}
          <Link to="/buzon-anonimo" target="_blank" rel="noreferrer" className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}>
            Formulario público <ExternalLink size={15} aria-hidden="true" />
          </Link>
        </div>
      </div>

      <Toolbar>
        <SearchBox label="Buscar registro" placeholder="Buscar por folio, departamento o texto" value={search} onChange={setSearch} />
        <FilterSelect
          label="Filtrar por estatus"
          value={status}
          onChange={setStatus}
          options={[
            { value: 'open', label: 'Pendientes y en investigación' },
            { value: 'all', label: 'Todos los estatus' },
            ...(Object.keys(STATUS_LABELS) as ComplaintStatus[]).map((key) => ({ value: key, label: STATUS_LABELS[key] })),
          ]}
        />
        <FilterSelect
          label="Filtrar por tipo"
          value={type}
          onChange={setType}
          options={[
            { value: 'all', label: 'Todos los tipos' },
            ...(Object.keys(TYPE_LABELS) as ComplaintType[]).map((key) => ({ value: key, label: TYPE_LABELS[key] })),
          ]}
        />
      </Toolbar>

      {error && <p role="alert" className={ERROR_BOX}>{error}</p>}

      {items && (
        <>
          <ResultCount count={visible.length} singular="registro" plural="registros" />
          {visible.length === 0 && (
            <p className={`${CARD} p-6 text-center text-sm text-muted`}>
              {items.length === 0 ? 'Aún no se han recibido registros en el buzón.' : 'Sin registros con este filtro.'}
            </p>
          )}
          {visible.map((item) => (
            <ListRow
              key={item.id}
              to={`/buzon/${item.id}`}
              leading={
                <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                  <MessageSquare size={18} />
                </span>
              }
              title={item.folio}
              subtitle={`${item.departmentName ?? 'General'} · recibido ${formatMoment(item.createdAt)}`}
              right={
                <span className="flex items-center gap-2">
                  <TypeBadge type={item.reportType} />
                  <StatusBadge status={item.status} />
                </span>
              }
            >
              <p className="line-clamp-2 text-xs text-secondary">{item.preview}</p>
            </ListRow>
          ))}
        </>
      )}
    </div>
  )
}

// Entrada al módulo 10 desde el portal:
// - RRHH y Comité de Ética: bandeja privada.
// - Administrador directo: aviso de confidencialidad (solo entra eligiendo «Ver como RRHH» o «Ver como Comité de Ética»).
// - Resto de colaboradores: acceso directo al canal público sin sesión (/buzon-anonimo).
export default function ComplaintsPage() {
  const { roles } = useAuth()

  if (canAccessComplaintsInbox(roles)) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-6 text-text min-[700px]:px-8">
        <PrivateInbox />
      </div>
    )
  }

  const isDirectAdmin = roles.includes('admin')

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 py-8 text-text">
      <div className={`${CARD} flex flex-col gap-4 p-6 min-[700px]:p-8`}>
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
            {isDirectAdmin ? <Lock size={24} aria-hidden="true" /> : <ShieldCheck size={24} aria-hidden="true" />}
          </span>
          <div>
            <p className="text-[13px] font-bold text-accent">BUZÓN DE QUEJAS Y SUGERENCIAS</p>
            <h1 className="text-xl font-bold">
              {isDirectAdmin ? 'Bandeja reservada a RRHH y Comité de Ética' : 'Canal confidencial y 100 % anónimo'}
            </h1>
          </div>
        </div>

        {isDirectAdmin ? (
          <p className="text-sm text-secondary">
            Por confidencialidad, el rol <strong>Administrador</strong> no tiene acceso directo a la bandeja de quejas. Si necesitas mostrar
            el panel de atención, elige <strong>«Ver como RRHH»</strong> o <strong>«Ver como Comité de Ética»</strong> en el selector de la
            cabecera.
          </p>
        ) : (
          <p className="text-sm text-secondary">
            Para proteger tu confidencialidad, el envío se realiza fuera de tu sesión: <strong>no se guarda tu nombre, correo ni dirección
            IP</strong>, y recibirás un folio aleatorio para consultar después la respuesta.
          </p>
        )}

        <div className="flex flex-wrap gap-2 pt-1">
          <Link to="/buzon-anonimo" className={`${BUTTON_PRIMARY} flex items-center gap-1.5`}>
            Ir al formulario anónimo
          </Link>
          <Link to="/buzon-anonimo?modo=consulta" className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}>
            Consultar estatus por folio
          </Link>
        </div>
      </div>
    </div>
  )
}
