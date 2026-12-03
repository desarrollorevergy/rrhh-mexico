import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Avatar } from '../admin/EmployeesTab.tsx'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, LABEL, messageOf } from '../admin/ui.ts'
import {
  AREA_LABELS,
  formatDate,
  formatMoment,
  projectLabel,
  SURVEY_CRITERIA,
  terminationsApi,
  TYPE_LABELS,
  type DebtArea,
  type DebtTask,
  type ItTask,
  type Termination,
  type TerminationDetail,
} from './api.ts'
import { CARD, ProgressTimeline, Row, Section, StageBadge } from './parts.tsx'

const TEXTAREA = `${INPUT} h-auto py-2`

/** Fila de la encuesta: a diferencia de `Row`, la etiqueta larga («Cumplimiento de normas de seguridad») baja de línea y la puntuación no se mueve. */
function ScoreRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-2.5 last:border-0">
      <dt className="min-w-0 text-sm text-muted">{label}</dt>
      <dd className="flex shrink-0 items-center gap-2 text-sm font-medium">
        <span className="flex gap-1" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`size-3 rounded-full ${n <= value ? 'bg-brand-blue' : 'bg-border'}`} />
          ))}
        </span>
        <span className="w-8 text-right">{value}/5</span>
      </dd>
    </div>
  )
}

function Header({ name, number, subtitle, badge }: { name: string; number?: string; subtitle: string; badge: ReactNode }) {
  return (
    <header className={`${CARD} flex flex-wrap items-center gap-4 p-5`}>
      <Avatar name={name} size="size-14 text-lg" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {number && (
            <span className="rounded-md border border-border px-2 py-0.5 font-mono text-xs font-semibold">{number}</span>
          )}
          <span className="text-xl font-bold">{name}</span>
          {badge}
        </div>
        <p className="mt-1.5 text-sm text-muted">{subtitle}</p>
      </div>
    </header>
  )
}

/** Tarjeta lateral con título. */
function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={`${CARD} p-5`}>
      <h2 className="mb-3 text-xs font-bold tracking-wider text-secondary uppercase">{title}</h2>
      {children}
    </div>
  )
}

type Run = (work: () => Promise<unknown>) => Promise<void>

/** Acciones de la vista completa: Dirección, RRHH y quien la creó. */
function FullActions({ item, run, busy }: { item: Termination; run: Run; busy: boolean }) {
  const [mode, setMode] = useState<'none' | 'reject' | 'direction_reject' | 'process'>(item.canProcess ? 'process' : 'none')
  const [text, setText] = useState('')
  const hasDebt = item.debts.some((check) => check.hasDebt)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'process') void run(() => terminationsApi.process(item.id, text.trim()))
    else if (mode === 'reject') void run(() => terminationsApi.reject(item.id, text.trim()))
    else if (mode === 'direction_reject') void run(() => terminationsApi.directionReject(item.id, text.trim()))
  }

  const cancel = () => {
    if (window.confirm(`¿Cancelar la solicitud de baja de ${item.employeeName}?`)) void run(() => terminationsApi.cancel(item.id))
  }

  const nothing = !item.canDecideDirection && !item.canProcess && !item.canReject && !item.canCancel
  if (nothing) {
    const current = item.progress.find((step) => step.state === 'current')
    return (
      <p className="text-sm text-muted">
        No tienes acciones pendientes en esta solicitud.
        {current && item.stage.startsWith('pending') && ` Ahora le toca a ${current.label}.`}
      </p>
    )
  }

  if (mode !== 'none') {
    const texts = {
      process: { label: hasDebt ? 'Cómo se resolvieron los adeudos' : 'Nota (opcional)', button: 'Procesar baja', required: hasDebt },
      reject: { label: 'Motivo del rechazo', button: 'Rechazar solicitud', required: true },
      direction_reject: { label: 'Motivo del rechazo', button: 'Rechazar despido', required: true },
    }[mode]
    return (
      <form onSubmit={submit} className="flex flex-col gap-3">
        {mode === 'process' && (
          <p className="text-sm text-muted">
            La ficha pasará a «Baja» con fecha {formatDate(item.effectiveDate)} como Baja IMSS, y la baja llegará a IT.
          </p>
        )}
        {mode === 'process' && item.reportsCount > 0 && (
          <p className="rounded-lg bg-amber-100 px-2 py-1 text-xs font-medium text-amber-800">
            Tiene {item.reportsCount === 1 ? '1 persona' : `${item.reportsCount} personas`} a su cargo: asígnales otro
            supervisor en la Ficha de Empleado.
          </p>
        )}
        {mode !== 'process' && <p className="text-sm text-muted">El rechazo es definitivo y quien la solicitó verá el motivo.</p>}
        <div>
          <label className={LABEL} htmlFor="termination-action-text">{texts.label}</label>
          <textarea
            id="termination-action-text"
            required={texts.required}
            maxLength={1000}
            rows={3}
            className={TEXTAREA}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className={BUTTON_SECONDARY}
            disabled={busy}
            onClick={() => {
              setMode('none')
              setText('')
            }}
          >
            {mode === 'process' ? 'Otras acciones' : 'Volver'}
          </button>
          <button type="submit" className={BUTTON_PRIMARY} disabled={busy || (texts.required && !text.trim())}>
            {busy ? 'Guardando…' : texts.button}
          </button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {item.canDecideDirection && (
        <button type="button" className={BUTTON_PRIMARY} disabled={busy} onClick={() => void run(() => terminationsApi.directionApprove(item.id))}>
          {busy ? 'Guardando…' : 'Aprobar despido'}
        </button>
      )}
      {item.canDecideDirection && !item.canReject && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => setMode('direction_reject')}>
          Rechazar despido
        </button>
      )}
      {item.canProcess && (
        <button type="button" className={BUTTON_PRIMARY} disabled={busy} onClick={() => setMode('process')}>
          Procesar baja
        </button>
      )}
      {item.canReject && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={() => setMode('reject')}>
          Rechazar solicitud
        </button>
      )}
      {item.canCancel && (
        <button type="button" className={BUTTON_SECONDARY} disabled={busy} onClick={cancel}>
          Cancelar solicitud
        </button>
      )}
    </div>
  )
}

/** Validación de un área: ¿hay adeudos? Si sí, el detalle es obligatorio. */
function DebtForm({ task, area, run, busy }: { task: DebtTask; area: DebtArea; run: Run; busy: boolean }) {
  const [hasDebt, setHasDebt] = useState<boolean | null>(null)
  const [detail, setDetail] = useState('')
  const name = `debt-${task.id}-${area}`

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (hasDebt !== null) void run(() => terminationsApi.checkDebt(task.id, area, hasDebt, detail))
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3">
      <fieldset>
        <legend className="text-sm font-semibold">¿Tiene adeudos con {AREA_LABELS[area]}?</legend>
        <div className="mt-2 flex gap-5 text-sm">
          <label className="flex cursor-pointer items-center gap-2">
            <input type="radio" name={name} checked={hasDebt === false} onChange={() => setHasDebt(false)} /> No
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input type="radio" name={name} checked={hasDebt === true} onChange={() => setHasDebt(true)} /> Sí
          </label>
        </div>
      </fieldset>
      {hasDebt && (
        <div>
          <label className={LABEL} htmlFor={`${name}-detail`}>Detalle del adeudo</label>
          <textarea id={`${name}-detail`} required maxLength={1000} rows={3} className={TEXTAREA} value={detail} onChange={(event) => setDetail(event.target.value)} />
        </div>
      )}
      <button type="submit" className={BUTTON_PRIMARY} disabled={busy || hasDebt === null || (hasDebt && !detail.trim())}>
        {busy ? 'Guardando…' : 'Guardar validación'}
      </button>
    </form>
  )
}

function FullDetail({ item, run, busy }: { item: Termination; run: Run; busy: boolean }) {
  return (
    <>
      <Header
        name={item.employeeName}
        number={item.employeeNumber}
        subtitle={[item.jobTitle, item.departmentName, projectLabel(item)].filter(Boolean).join('  ·  ') || 'Sin puesto ni departamento'}
        badge={<StageBadge stage={item.stage} />}
      />

      {item.rejectReason && (
        <p className="rounded-xl bg-red-100 px-4 py-3 text-sm font-medium text-red-800">
          Rechazada{item.rejectedByName ? ` por ${item.rejectedByName}` : ''}: {item.rejectReason}
        </p>
      )}
      {item.cancelledAt && (
        <p className="rounded-xl bg-gray-200 px-4 py-3 text-sm font-medium text-gray-700">
          Cancelada por {item.cancelledByName}, {formatMoment(item.cancelledAt)}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={`${CARD} grid grid-cols-1 content-start gap-x-10 gap-y-7 p-6 min-[700px]:grid-cols-2 min-[1000px]:col-span-2`}>
          <Section title="Datos de la baja">
            <Row label="Tipo" value={TYPE_LABELS[item.type]} />
            <Row label="Fecha propuesta" value={formatDate(item.effectiveDate)} />
            <Row label="Solicitada por" value={item.requestedByName} />
            <Row label="Fecha de solicitud" value={formatMoment(item.createdAt)} />
          </Section>

          <Section title="Encuesta de salida">
            {SURVEY_CRITERIA.map((criterion) => (
              <ScoreRow key={criterion.key} label={criterion.label} value={item.survey[criterion.key]} />
            ))}
          </Section>

          <section className="min-[700px]:col-span-2">
            <h2 className="border-b border-border pb-2 text-xs font-bold tracking-wider text-secondary uppercase">Motivo</h2>
            <p className="mt-3 text-sm whitespace-pre-wrap">{item.reason}</p>
          </section>

          {(item.debts.length > 0 || item.debtResolution) && (
            <Section title="Adeudos">
              {item.debts.map((check) => (
                <Row
                  key={check.area}
                  label={AREA_LABELS[check.area]}
                  value={check.hasDebt ? <span className="text-red-700">Con adeudo: {check.detail}</span> : 'Sin adeudo'}
                />
              ))}
              {item.debtResolution && <Row label="Resolución de RRHH" value={item.debtResolution} />}
            </Section>
          )}

          <p className="text-xs text-muted min-[700px]:col-span-2">
            Los documentos de soporte (carta de renuncia, evaluación…) se podrán adjuntar más adelante.
          </p>
        </div>

        <div className="flex flex-col gap-4">
          <SideCard title="Acciones">
            <FullActions key={`${item.id}-${item.stage}`} item={item} run={run} busy={busy} />
          </SideCard>
          <SideCard title="Seguimiento">
            <ProgressTimeline progress={item.progress} />
          </SideCard>
        </div>
      </div>
    </>
  )
}

function DebtDetail({ task, run, busy }: { task: DebtTask; run: Run; busy: boolean }) {
  return (
    <>
      <Header
        name={task.employeeName}
        subtitle={[task.jobTitle, task.departmentName].filter(Boolean).join('  ·  ') || 'Sin puesto ni departamento'}
        badge={<StageBadge stage={task.stage} />}
      />
      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={`${CARD} flex flex-col gap-7 p-6 min-[1000px]:col-span-2`}>
          <Section title="Datos de la baja">
            <Row label="Colaborador" value={task.employeeName} />
            <Row label="Puesto" value={task.jobTitle} />
            <Row label="Departamento" value={task.departmentName} />
            <Row label="Fecha propuesta" value={formatDate(task.effectiveDate)} />
          </Section>
          {task.checks.length > 0 && (
            <Section title="Tu validación">
              {task.checks.map((check) => (
                <Row
                  key={check.area}
                  label={AREA_LABELS[check.area]}
                  value={`${check.hasDebt ? `Con adeudo: ${check.detail}` : 'Sin adeudo'} (${check.checkedByName}, ${formatMoment(check.checkedAt)})`}
                />
              ))}
            </Section>
          )}
        </div>
        <div className="flex flex-col gap-4">
          <SideCard title="Acciones">
            {task.pendingAreas.length === 0 ? (
              <p className="text-sm text-muted">Ya validaste esta baja.</p>
            ) : (
              <div className="flex flex-col gap-5">
                {task.pendingAreas.map((area) => (
                  <DebtForm key={area} task={task} area={area} run={run} busy={busy} />
                ))}
              </div>
            )}
          </SideCard>
          <SideCard title="Seguimiento">
            <ProgressTimeline progress={task.progress} />
          </SideCard>
        </div>
      </div>
    </>
  )
}

function ItDetail({ task, run, busy }: { task: ItTask; run: Run; busy: boolean }) {
  return (
    <>
      <Header
        name={task.employeeName}
        subtitle={[task.jobTitle, task.departmentName].filter(Boolean).join('  ·  ') || 'Sin puesto ni departamento'}
        badge={
          task.itDoneAt ? (
            <span className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">Atendida</span>
          ) : (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">Por atender</span>
          )
        }
      />
      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={`${CARD} p-6 min-[1000px]:col-span-2`}>
          <Section title="Datos para IT">
            <Row label="Colaborador" value={task.employeeName} />
            <Row label="Correo" value={task.email} />
            <Row label="Puesto" value={task.jobTitle} />
            <Row label="Departamento" value={task.departmentName} />
            <Row label="Fecha efectiva" value={formatDate(task.effectiveDate)} />
            <Row label="Procesada por RRHH" value={formatMoment(task.processedAt)} />
          </Section>
        </div>
        <SideCard title="Acciones">
          {task.itDoneAt ? (
            <p className="text-sm text-muted">
              {/* Sin punto final: la hora ya termina en «a.m.» / «p.m.». */}
              Atendida por {task.itDoneByName}, {formatMoment(task.itDoneAt)}
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-muted">Desactiva cuentas y licencias (M365, ERP, accesos) y recoge los equipos asignados.</p>
              {task.canMarkDone && (
                <button type="button" className={BUTTON_PRIMARY} disabled={busy} onClick={() => void run(() => terminationsApi.itDone(task.id))}>
                  {busy ? 'Guardando…' : 'Cuentas y equipos atendidos'}
                </button>
              )}
            </div>
          )}
        </SideCard>
      </div>
    </>
  )
}

// Detalle de una solicitud de baja: toda la información, el seguimiento y las acciones de quien
// consulta. Qué se ve lo decide la API según el rol.
export default function DetailPage() {
  const id = Number(useParams().id)
  const location = useLocation()
  const back = (location.state as { from?: string } | null)?.from ?? '/bajas'

  const [detail, setDetail] = useState<{ id: number; data: TerminationDetail } | null>(null)
  const [loadError, setLoadError] = useState<{ id: number; message: string } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      terminationsApi.get(id).then(
        (data) => setDetail({ id, data }),
        (cause: unknown) => setLoadError({ id, message: messageOf(cause) }),
      ),
    [id],
  )

  useEffect(() => {
    let cancelled = false
    terminationsApi.get(id).then(
      (data) => {
        if (!cancelled) setDetail({ id, data })
      },
      (cause: unknown) => {
        if (!cancelled) setLoadError({ id, message: messageOf(cause) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [id])

  /** Ejecuta una acción y vuelve a cargar el detalle, también si falla: así nunca queda desactualizado. */
  const run: Run = async (work) => {
    setBusy(true)
    setActionError(null)
    try {
      await work()
    } catch (cause) {
      setActionError(messageOf(cause))
    }
    await load()
    setBusy(false)
  }

  const data = detail?.id === id ? detail.data : null
  const error = loadError?.id === id ? loadError.message : null

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 px-3 py-4 text-text min-[700px]:px-6">
      <div className="flex items-center gap-3">
        <Link
          to={back}
          aria-label="Volver"
          title="Volver"
          className="rounded-lg p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={20} />
        </Link>
        <div>
          <p className="text-[13px] font-bold text-accent">SOLICITUDES DE BAJA</p>
          <h1 className="text-xl font-bold">Detalle de la solicitud</h1>
        </div>
      </div>

      {error && <p className={ERROR_BOX}>{error}</p>}
      {actionError && <p role="alert" className={ERROR_BOX}>{actionError}</p>}

      {data?.access === 'full' && <FullDetail item={data.item} run={run} busy={busy} />}
      {data?.access === 'debts' && <DebtDetail task={data.item} run={run} busy={busy} />}
      {data?.access === 'it' && <ItDetail task={data.item} run={run} busy={busy} />}
    </div>
  )
}
