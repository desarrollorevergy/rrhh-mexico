import { ArrowRight, Stethoscope, TreePalm } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { messageOf } from '../admin/ui.ts'
import {
  absencesApi,
  daysLabel,
  formatDate,
  STATUS_LABELS,
  STATUS_TONES,
  TYPE_LABELS,
  type AbsenceStatus,
  type ReviewItem,
} from './api.ts'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  CARD,
  Dialog,
  EmptyState,
  Field,
  FilterSelect,
  Page,
  PageHeader,
  PageSkeleton,
  PendingPill,
  ResultCount,
  SearchBox,
  Textarea,
  Toolbar,
} from '../../ui/index.ts'

const TYPE_ICONS = { vacation: TreePalm, sick_leave: Stethoscope }

type Filter = 'mine' | 'all' | AbsenceStatus

/** Acción que pide motivo: rechazar, o cancelar una solicitud ya aprobada (solo RRHH). */
interface ReasonDialog {
  item: ReviewItem
  action: 'reject' | 'cancel'
}

const DIALOG_TEXT = {
  reject: { title: 'Rechazar solicitud', label: 'Motivo del rechazo', button: 'Rechazar solicitud', note: 'El rechazo es definitivo: el colaborador tendrá que hacer una solicitud nueva.' },
  cancel: { title: 'Cancelar solicitud aprobada', label: 'Motivo de la cancelación', button: 'Cancelar solicitud', note: 'La ausencia deja de contar y, si eran vacaciones, los días vuelven al saldo.' },
}

/** Lo que ayuda a decidir: saldo que le quedará y quién más del equipo falta esos días. */
function DecisionContext({ item }: { item: ReviewItem }) {
  return (
    <div className="mt-3 flex flex-col gap-1.5 border-t border-border pt-3 text-xs">
      {item.type === 'vacation' && (
        <p className={item.balance && item.balance.available < 0 ? 'font-semibold text-danger-ink' : 'text-secondary'}>
          <span className="font-semibold">Saldo:</span>{' '}
          {item.balance
            ? `le quedarán ${daysLabel(item.balance.available)} de ${daysLabel(item.balance.entitlement)} de su año de servicio${item.balance.available < 0 ? ' (saldo negativo)' : ''}.`
            : 'sin fecha de ingreso en su ficha, no hay saldo calculado.'}
        </p>
      )}
      {item.overlaps.length === 0 ? (
        <p className="text-muted">Nadie más de su equipo falta esos días.</p>
      ) : (
        <div className="text-secondary">
          <span className="font-semibold">También faltan de su equipo:</span>
          <ul className="mt-1 flex flex-col gap-0.5">
            {item.overlaps.map((overlap) => (
              <li key={`${overlap.employeeName}-${overlap.startDate}`}>
                {overlap.employeeName} · {TYPE_LABELS[overlap.type].toLowerCase()} {formatDate(overlap.startDate)}
                {overlap.startDate !== overlap.endDate && ` – ${formatDate(overlap.endDate)}`}
                {overlap.status === 'pending' && <span className="text-muted"> (pendiente)</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

// Solicitudes por revisar: las de su equipo para el supervisor, todas para RRHH.
export default function ReviewPage() {
  const { roles } = useAuth()
  const isHr = hasRole(roles, 'rrhh')

  const [items, setItems] = useState<ReviewItem[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('mine')
  const [search, setSearch] = useState('')
  const [busyId, setBusyId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [dialog, setDialog] = useState<ReasonDialog | null>(null)
  const [reason, setReason] = useState('')
  const [dialogError, setDialogError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    absencesApi
      .review()
      .then((result) => {
        if (!cancelled) setItems(result)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (items ?? []).filter((item) => {
      if (filter === 'mine' && !item.canDecide) return false
      if (filter !== 'mine' && filter !== 'all' && item.status !== filter) return false
      return !term || `${item.employeeName} ${item.departmentName ?? ''}`.toLowerCase().includes(term)
    })
  }, [items, filter, search])

  const pendingCount = (items ?? []).filter((item) => item.canDecide).length

  const replace = (updated: ReviewItem) =>
    setItems((list) => (list ? list.map((item) => (item.id === updated.id ? updated : item)) : list))

  const approve = async (item: ReviewItem) => {
    setBusyId(item.id)
    setActionError(null)
    try {
      replace(await absencesApi.approve(item.id))
    } catch (cause) {
      setActionError(messageOf(cause))
    } finally {
      setBusyId(null)
    }
  }

  const openDialog = (item: ReviewItem, action: ReasonDialog['action']) => {
    setReason('')
    setDialogError(null)
    setDialog({ item, action })
  }

  const submitDialog = async () => {
    if (!dialog) return
    setBusyId(dialog.item.id)
    setDialogError(null)
    try {
      const updated =
        dialog.action === 'reject'
          ? await absencesApi.reject(dialog.item.id, reason)
          : await absencesApi.cancelApproved(dialog.item.id, reason)
      replace(updated)
      setDialog(null)
    } catch (cause) {
      setDialogError(messageOf(cause))
    } finally {
      setBusyId(null)
    }
  }

  if (loadError) {
    return (
      <Page>
        <Alert tone="danger">{loadError}</Alert>
      </Page>
    )
  }
  if (!items) return <PageSkeleton />

  return (
    <Page>
      <PageHeader
        eyebrow="VACACIONES / AUSENTISMOS"
        title="Solicitudes"
        subtitle={isHr ? 'Todas las solicitudes de la empresa.' : 'Solicitudes de tu equipo.'}
        // Contador destacado: lo primero que busca quien aprueba.
        actions={<PendingPill count={pendingCount} label="por decidir" empty="Nada por decidir" />}
      />

      <Toolbar>
        <SearchBox label="Buscar persona" placeholder="Buscar por nombre o departamento" value={search} onChange={setSearch} />
        <FilterSelect
          label="Filtrar por estado"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'mine', label: 'Por decidir' },
            { value: 'all', label: 'Todas' },
            ...(Object.keys(STATUS_LABELS) as AbsenceStatus[]).map((status) => ({ value: status, label: STATUS_LABELS[status] })),
          ]}
        />
      </Toolbar>

      {actionError && <Alert tone="danger">{actionError}</Alert>}

      <ResultCount count={visible.length} singular="solicitud" plural="solicitudes" />

      {visible.length === 0 && <EmptyState>No hay solicitudes con este filtro.</EmptyState>}

      {visible.map((item) => {
        const TypeIcon = TYPE_ICONS[item.type]
        return (
          <article key={item.id} className={`${CARD} p-4`}>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-6">
              {/* Persona */}
              <div className="flex min-w-0 items-center gap-3 md:w-60 md:shrink-0">
                <Avatar name={item.employeeName} />
                <div className="min-w-0">
                  <strong className="block truncate text-sm">{item.employeeName}</strong>
                  <span className="block truncate text-xs text-muted">{item.departmentName ?? 'Sin departamento'}</span>
                </div>
              </div>

              {/* Qué pide y cuándo */}
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span
                  aria-hidden="true"
                  className={`flex size-9 shrink-0 items-center justify-center rounded-control ${
                    item.type === 'vacation' ? 'bg-accent-soft text-accent' : 'bg-danger-soft text-danger-ink'
                  }`}
                >
                  <TypeIcon size={18} />
                </span>
                <div className="min-w-0 text-sm">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <strong>{TYPE_LABELS[item.type]}</strong>
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent">
                      {daysLabel(item.days)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-muted">
                    {formatDate(item.startDate)}
                    {item.startDate !== item.endDate && (
                      <>
                        <ArrowRight size={14} aria-label="al" />
                        {formatDate(item.endDate)}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Estado y acciones */}
              <div className="flex flex-wrap items-center justify-between gap-2 md:justify-end">
                <Badge tone={STATUS_TONES[item.status]}>
                  {STATUS_LABELS[item.status]}
                </Badge>
                {(item.canDecide || item.canCancelApproved) && (
                  <div className="flex flex-wrap justify-end gap-2">
                    {item.canDecide && (
                      <>
                        <Button variant="danger-outline" disabled={busyId === item.id} onClick={() => openDialog(item, 'reject')}>
                          Rechazar
                        </Button>
                        <Button loading={busyId === item.id} onClick={() => void approve(item)}>
                          Aprobar
                        </Button>
                      </>
                    )}
                    {item.canCancelApproved && (
                      <Button variant="ghost" disabled={busyId === item.id} onClick={() => openDialog(item, 'cancel')}>
                        Cancelar solicitud
                      </Button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {item.canDecide && <DecisionContext item={item} />}

            {(item.comment || item.reason) && (
              <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3 text-xs">
                {item.comment && (
                  <p className="text-muted">
                    <span className="font-semibold text-secondary">Comentario:</span> {item.comment}
                  </p>
                )}
                {item.reason && (
                  <p className="rounded-control bg-danger-soft px-2 py-1 font-medium text-danger-ink">Motivo: {item.reason}</p>
                )}
              </div>
            )}
          </article>
        )
      })}

      {dialog && (
        <Dialog
          title={DIALOG_TEXT[dialog.action].title}
          description={`${dialog.item.employeeName}: ${TYPE_LABELS[dialog.item.type].toLowerCase()} del ${formatDate(dialog.item.startDate)} al ${formatDate(dialog.item.endDate)} (${daysLabel(dialog.item.days)}). ${DIALOG_TEXT[dialog.action].note}`}
          tone="danger"
          confirmLabel={DIALOG_TEXT[dialog.action].button}
          busy={busyId !== null}
          confirmDisabled={!reason.trim()}
          error={dialogError}
          onConfirm={() => void submitDialog()}
          onClose={() => setDialog(null)}
        >
          <Field label={DIALOG_TEXT[dialog.action].label} required hint="El colaborador verá este motivo.">
            <Textarea maxLength={1000} value={reason} onChange={(event) => setReason(event.target.value)} />
          </Field>
        </Dialog>
      )}
    </Page>
  )
}
