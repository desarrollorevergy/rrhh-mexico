import { CloudOff, MessageSquare, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ApiError, NetworkError } from '../../api/client.ts'
import { useAuth } from '../../auth/authContext.ts'
import { CommentDialog } from './CommentDialog.tsx'
import { ProjectPicker } from './ProjectPicker.tsx'
import {
  formatTime,
  offlineLabel,
  SHIFT_TYPES,
  timesheetApi,
  type Project,
  type ShiftType,
  type TodayView,
} from './api.ts'
import {
  cachedProjects,
  cacheProjects,
  cacheToday,
  discardRecord,
  enqueueClockIn,
  enqueueClockOut,
  localToday,
  queueStatus,
  setPendingComment,
  SYNC_EVENT,
  syncQueue,
  type SyncReport,
} from './offline.ts'
import { CARD, Field, PageHeader, SegmentedControl } from '../../ui/index.ts'

const CLOCK_BUTTON =
  'h-[52px] w-full cursor-pointer rounded-control text-lg font-bold text-white shadow-raised active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink disabled:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Ha ocurrido un error'
}

/** Sin red o con la sesión caducada no se llega al servidor: el fichaje se guarda en el dispositivo. */
function unreachable(cause: unknown): 'offline' | 'session' | null {
  if (cause instanceof NetworkError) return 'offline'
  if (cause instanceof ApiError && cause.status === 401) return 'session'
  return null
}

/** La última analítica con la que fichó cada persona en este dispositivo: se propone al día siguiente. */
const lastProjectKey = (email: string) => `rrhh.timesheet.lastProject.${email.toLowerCase()}`

function readLastProject(email: string): number | null {
  try {
    const value = Number(localStorage.getItem(lastProjectKey(email)))
    return Number.isInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

function saveLastProject(email: string, projectId: number) {
  try {
    localStorage.setItem(lastProjectKey(email), String(projectId))
  } catch {
    // Sin almacenamiento solo se pierde la sugerencia.
  }
}

const STORAGE_ERROR = 'No se pudo guardar el fichaje en este dispositivo. Inténtalo de nuevo cuando tengas conexión.'
const NOTICE = 'rounded-card border px-3.5 py-2.5 text-sm font-medium'

/** Reloj de pantalla. Es solo informativo: la hora del fichaje la pone el servidor. */
function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now
}

function Clock() {
  const now = useNow()
  return (
    <section className={`${CARD} px-4 py-4 text-center`} aria-label="Fecha y hora">
      <p className="text-base text-secondary first-letter:uppercase">
        {now.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })}
      </p>
      <p className="mt-1 text-display leading-none font-bold text-text tabular-nums">
        {now.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}
      </p>
    </section>
  )
}

export default function TimesheetPage() {
  const user = useAuth()
  const [projects, setProjects] = useState<Project[]>([])
  const [today, setToday] = useState<TodayView | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  // Borrador: lo que se elige antes de fichar la entrada.
  const [chosenProject, setProjectId] = useState<number | null>(() => readLastProject(user.email))
  const [shiftType, setShiftType] = useState<ShiftType | ''>('')
  const [perDiem, setPerDiem] = useState(false)
  const [draftComment, setDraftComment] = useState('')

  const [commentOpen, setCommentOpen] = useState(false)
  // Semanas con días rechazados pendientes de corregir (la más reciente primero).
  const [rejectedWeeks, setRejectedWeeks] = useState<string[]>([])

  // Sin conexión: por qué no se llega al servidor, y qué hay guardado en el dispositivo.
  const [link, setLink] = useState<'online' | 'offline' | 'session'>('online')
  const [queue, setQueue] = useState(() => queueStatus(user.email))
  const [conflictNotice, setConflictNotice] = useState(false)
  const [syncing, setSyncing] = useState(false)

  /** Muestra lo que hay en el dispositivo: el fichaje pendiente o la última respuesta del servidor. */
  const showLocal = useCallback(() => {
    setQueue(queueStatus(user.email))
    setToday(localToday(user.email))
  }, [user.email])

  /** Sube lo pendiente y trae el estado del servidor; sin red, enseña lo guardado en el dispositivo. */
  const refresh = useCallback(async () => {
    const report = await syncQueue(user.email)
    if (report.conflicts > 0) setConflictNotice(true)
    try {
      const [projectList, todayView, weekList] = await Promise.all([
        timesheetApi.projects(),
        timesheetApi.today(),
        timesheetApi.weeks(),
      ])
      cacheProjects(projectList)
      cacheToday(user.email, todayView)
      setProjects(projectList)
      setRejectedWeeks(weekList.rejectedWeeks)
      setLink(report.stopped === 'session' ? 'session' : 'online')
      setLoadError(null)
    } catch (cause) {
      const reason = unreachable(cause)
      if (!reason) {
        setLoadError(messageOf(cause))
        return
      }
      setLink(reason)
      setProjects((current) => (current.length > 0 ? current : cachedProjects()))
    }
    showLocal()
  }, [user.email, showLocal])

  useEffect(() => {
    // `refresh` espera al servidor antes de cambiar el estado.
    // oxlint-disable-next-line react/set-state-in-effect
    void refresh()
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const onOnline = () => void refresh()
    const onOffline = () => setLink('offline')
    const onSync = (event: Event) => {
      if ((event as CustomEvent<SyncReport>).detail.conflicts > 0) setConflictNotice(true)
    }
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    window.addEventListener(SYNC_EVENT, onSync)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('offline', onOffline)
      window.removeEventListener(SYNC_EVENT, onSync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh])

  /**
   * Ejecuta un fichaje. Primero sube lo pendiente, para que el servidor lo reciba en orden; si no
   * se llega al servidor, `offline` lo guarda en el dispositivo.
   */
  const run = async (online: () => Promise<TodayView>, offline?: () => boolean) => {
    setSaving(true)
    setActionError(null)
    try {
      const report = await syncQueue(user.email)
      if (report.conflicts > 0) setConflictNotice(true)
      if (report.remaining > 0 && offline) {
        // Queda algo sin subir: este fichaje se pone a la cola detrás.
        if (!offline()) throw new Error(STORAGE_ERROR)
        if (report.stopped === 'offline' || report.stopped === 'session') setLink(report.stopped)
        showLocal()
        return true
      }
      const view = await online()
      cacheToday(user.email, view)
      setLink('online')
      showLocal()
      return true
    } catch (cause) {
      const reason = unreachable(cause)
      if (reason) {
        setLink(reason)
        if (offline?.()) {
          showLocal()
          return true
        }
        setActionError(offline ? STORAGE_ERROR : messageOf(cause))
        return false
      }
      setActionError(messageOf(cause))
      // El estado real puede haber cambiado (por ejemplo, fichado desde otro dispositivo).
      void refresh()
      return false
    } finally {
      setSaving(false)
    }
  }

  const syncNow = async () => {
    setSyncing(true)
    await refresh()
    setSyncing(false)
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-dialog px-4 py-10 text-center">
        <p role="alert" className="rounded-control bg-danger-soft px-3 py-3 text-sm font-medium text-danger-ink">
          {loadError}
        </p>
      </div>
    )
  }

  const entry = today?.entry ?? null
  const state = !today ? 'loading' : !entry ? 'pending' : entry.clockOut ? 'done' : 'open'
  const locked = state !== 'pending' || saving
  const approved = entry?.status === 'approved'
  const comment = entry ? (entry.comment ?? '') : draftComment
  // La analítica recordada solo vale si sigue en el catálogo activo.
  const projectId = projects.some((project) => project.id === chosenProject) ? chosenProject : null
  const canClockIn = projectId !== null && shiftType !== '' && !saving

  const saveComment = async (text: string) => {
    if (entry?.id === 0) {
      // La entrada aún está solo en el dispositivo: el comentario se sube con ella.
      if (!setPendingComment(user.email, text)) return
      showLocal()
    } else if (entry) {
      if (!(await run(() => timesheetApi.setComment(text)))) return
    } else {
      setDraftComment(text)
    }
    setCommentOpen(false)
  }

  return (
    <div className="mx-auto flex max-w-dialog flex-col gap-3 px-3 py-4">
      <PageHeader eyebrow="PARTE DE HORAS" title="Fichar" />
      {/* Quién ficha ya lo dice la cabecera (avatar y menú de la cuenta): aquí solo el reloj y el registro. */}
      {rejectedWeeks[0] && (
        <Link
          to={`/parte-horas/semana?semana=${rejectedWeeks[0]}`}
          role="alert"
          className="rounded-card border border-danger-line bg-danger-subtle px-3.5 py-2.5 text-sm font-semibold text-danger-ink"
        >
          Tienes días rechazados por corregir ›
        </Link>
      )}

      {link === 'offline' && (
        <p role="status" className={`${NOTICE} flex items-center gap-2 border-warning-line bg-warning-subtle text-warning-ink`}>
          <CloudOff size={16} aria-hidden="true" className="shrink-0" />
          Sin conexión. El fichaje se guarda en este dispositivo y se sube al recuperar la red.
        </p>
      )}

      {link === 'session' && (
        <div role="alert" className={`${NOTICE} border-warning-line bg-warning-subtle text-warning-ink`}>
          <p>Tu sesión ha caducado. Vuelve a entrar para subir tus fichajes; mientras tanto se guardan en este dispositivo.</p>
          <button
            type="button"
            // Recargar la página completa hace que App Service pida iniciar sesión de nuevo.
            onClick={() => window.location.reload()}
            className="mt-2 h-9 cursor-pointer rounded-control bg-primary px-4 text-sm font-semibold text-on-primary"
          >
            Volver a entrar
          </button>
        </div>
      )}

      {queue.pending > 0 && (
        <div role="status" className={`${NOTICE} flex items-center justify-between gap-3 border-border bg-surface text-text`}>
          <span>
            {queue.pending === 1 ? '1 fichaje pendiente de subir' : `${queue.pending} fichajes pendientes de subir`}
          </span>
          <button
            type="button"
            disabled={syncing || saving}
            onClick={() => void syncNow()}
            className="flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-control border border-accent px-3 text-sm font-semibold text-accent disabled:opacity-60"
          >
            <RefreshCw size={14} aria-hidden="true" className={syncing ? 'animate-spin' : ''} />
            {syncing ? 'Subiendo…' : 'Subir ahora'}
          </button>
        </div>
      )}

      {queue.failed.map((record) => (
        <div key={record.id} role="alert" className={`${NOTICE} border-danger-line bg-danger-subtle text-danger-ink`}>
          <p>
            No se pudo subir el fichaje del {new Date(`${record.workDate}T00:00:00`).toLocaleDateString('es-MX')}:{' '}
            {record.error}. Avisa a tu supervisor para que lo registre.
          </p>
          <button
            type="button"
            onClick={() => {
              discardRecord(user.email, record.id)
              showLocal()
            }}
            className="mt-2 h-9 cursor-pointer rounded-control border border-danger-line px-4 text-sm font-semibold"
          >
            Descartar
          </button>
        </div>
      ))}

      {conflictNotice && (
        <div role="alert" className={`${NOTICE} border-warning-line bg-warning-subtle text-warning-ink`}>
          <p>
            Ya había un fichaje de ese día en el servidor: se conservó ese y se descartó el guardado en este
            dispositivo. Revisa «Mi semana».
          </p>
          <button
            type="button"
            onClick={() => setConflictNotice(false)}
            className="mt-2 h-9 cursor-pointer rounded-control border border-warning-line px-4 text-sm font-semibold"
          >
            Entendido
          </button>
        </div>
      )}

      <Clock />

      <section className={`${CARD} px-4 pt-4 pb-5`} aria-labelledby="registro-title">
        <h1 id="registro-title" className="mb-4 text-xl font-semibold text-text">
          Detalles del registro
        </h1>

        <Field label="Analítica / Proyecto" id="ts-project" className="mb-4">
          {entry ? (
            <p className="rounded-control border border-border bg-bg px-3 py-2.5 text-base text-text">
              {[entry.projectCode, entry.projectName].filter(Boolean).join(' · ')}
            </p>
          ) : (
            <ProjectPicker id="ts-project" projects={projects} value={projectId} onChange={setProjectId} disabled={locked} />
          )}
        </Field>

        <Field label="Tipo de jornada" id="ts-shift" className="mb-4">
          <SegmentedControl
            size="lg"
            disabled={locked}
            value={entry ? entry.shiftType : shiftType}
            onChange={setShiftType}
            options={SHIFT_TYPES.map((type) => ({ value: type.id, label: type.label }))}
          />
        </Field>

        <label className={`relative mb-4 flex items-center justify-between gap-3 ${locked ? 'opacity-60' : 'cursor-pointer'}`}>
          <span className="text-base font-semibold text-text">Aplicar dieta</span>
          <input
            id="ts-per-diem"
            type="checkbox"
            role="switch"
            disabled={locked}
            checked={entry ? entry.perDiem : perDiem}
            onChange={(event) => setPerDiem(event.target.checked)}
            className="peer sr-only"
          />
          <span className="relative h-7 w-12 rounded-full bg-border-strong transition-colors peer-checked:bg-success peer-focus-visible:outline-2 peer-focus-visible:outline-accent after:absolute after:top-0.5 after:left-0.5 after:size-6 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5" />
        </label>

        <button
          type="button"
          disabled={saving || state === 'loading' || (approved && !comment)}
          onClick={() => setCommentOpen(true)}
          className={`flex h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-control px-3 text-sm font-medium text-accent disabled:cursor-default disabled:opacity-60 ${
            comment ? 'border border-accent bg-accent-soft-strong' : 'border border-dashed border-border bg-bg'
          }`}
        >
          <MessageSquare size={15} aria-hidden="true" />
          {comment ? 'Ver comentario' : 'Comentario'}
        </button>

        {/*
          * Acción del día. En móvil se queda pegada al borde inferior mientras se desplaza el formulario,
          * así «Fichar entrada / salida» siempre está a la vista sobre la barra del módulo.
          */}
        <div className="-mx-4 -mb-5 rounded-b-card bg-surface px-4 pt-3 pb-5 text-center max-lg:sticky max-lg:bottom-0 max-lg:border-t max-lg:border-border">
          {state === 'loading' && <p className="py-3 text-muted">Cargando registro…</p>}

          {state === 'pending' && (
            <>
              <button
                id="btn-clock-in"
                type="button"
                disabled={!canClockIn}
                onClick={() => {
                  if (projectId === null || shiftType === '') return
                  const project = projects.find((item) => item.id === projectId)
                  saveLastProject(user.email, projectId)
                  void run(
                    () => timesheetApi.clockIn({ projectId, shiftType, perDiem, comment: draftComment }),
                    () =>
                      enqueueClockIn(user.email, {
                        projectId,
                        projectCode: project?.code ?? '',
                        projectName: project?.name ?? null,
                        shiftType,
                        perDiem,
                        comment: draftComment,
                      }),
                  )
                }}
                className={`${CLOCK_BUTTON} bg-success hover:bg-success-hover`}
              >
                {saving ? 'Guardando…' : 'Fichar entrada'}
              </button>
              {(projectId === null || shiftType === '') && (
                <p className="mt-1.5 text-meta text-muted">Selecciona proyecto y tipo de jornada para fichar.</p>
              )}
            </>
          )}

          {state === 'open' && entry && (
            <>
              <button
                id="btn-clock-out"
                type="button"
                disabled={saving}
                onClick={() =>
                  void run(
                    () => timesheetApi.clockOut(),
                    () => enqueueClockOut(user.email, entry),
                  )
                }
                className={`${CLOCK_BUTTON} bg-primary hover:bg-primary-hover`}
              >
                {saving ? 'Guardando…' : 'Fichar salida'}
              </button>
              <p className="mt-1.5 text-meta text-muted">
                Entrada registrada {today?.isYesterday ? 'ayer ' : ''}a las {formatTime(entry.clockIn)}
              </p>
            </>
          )}

          {state === 'done' && entry?.clockOut && (
            <>
              <p className="text-lg font-semibold text-accent">
                {today?.isYesterday ? 'Jornada de ayer completada' : 'Jornada completada por hoy'}
              </p>
              <p className="mt-1.5 text-meta text-muted">
                Entrada {formatTime(entry.clockIn)} · Salida {formatTime(entry.clockOut)}
              </p>
            </>
          )}

          {entry && offlineLabel(entry) && (
            <p className="mt-1.5 flex items-center justify-center gap-1 text-meta font-medium text-warning-ink">
              <CloudOff size={13} aria-hidden="true" />
              {offlineLabel(entry)}
              {entry.id === 0 || (entry.clockOutOffline && queue.pending > 0) ? ' · pendiente de subir' : ''}
            </p>
          )}

          {actionError && (
            <p role="alert" className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-sm font-medium text-danger-ink">
              {actionError}
            </p>
          )}
        </div>
      </section>

      {commentOpen && (
        <CommentDialog
          initialText={comment}
          readOnly={approved}
          saving={saving}
          onSave={(text) => void saveComment(text)}
          onClose={() => setCommentOpen(false)}
        />
      )}
    </div>
  )
}
