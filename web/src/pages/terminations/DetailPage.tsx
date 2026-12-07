import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useLocation, useParams } from 'react-router-dom'
import { usePageLabel } from '../../navigation/pageLabel.ts'
import { messageOf } from '../admin/ui.ts'
import {
  AREA_LABELS,
  type DebtArea,
  type DebtTask,
  formatDate,
  formatMoment,
  type ItTask,
  projectLabel,
  STAGE_LABELS,
  STAGE_TONES,
  SURVEY_CRITERIA,
  type Termination,
  type TerminationDetail,
  terminationsApi,
  TYPE_LABELS,
} from './api.ts'
import {
  Alert,
  Avatar,
  Badge,
  Button,
  CARD,
  DetailRow,
  DetailSection,
  DetailSkeleton,
  Field,
  Page,
  PageHeader,
  ProgressTimeline,
  RequestHeader,
  SideCard,
  Textarea,
  useConfirm,
} from '../../ui/index.ts'

/** Fila de la encuesta: a diferencia de `Row`, la etiqueta larga («Cumplimiento de normas de seguridad») baja de línea y la puntuación no se mueve. */
function ScoreRow({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-border py-2.5 last:border-0">
      <dt className="min-w-0 text-sm text-muted">{label}</dt>
      <dd className="flex shrink-0 items-center gap-2 text-sm font-medium">
        <span className="flex gap-1" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`size-3 rounded-full ${n <= value ? 'bg-primary' : 'bg-border'}`} />
          ))}
        </span>
        <span className="w-8 text-right">{value}/5</span>
      </dd>
    </div>
  )
}

function Header({ name, number, subtitle, badge }: { name: string; number?: string; subtitle: string; badge: ReactNode }) {
  return <RequestHeader leading={<Avatar name={name} size="md" />} folio={number} title={name} badge={badge} subtitle={subtitle} />
}

type Run = (work: () => Promise<unknown>) => Promise<void>

/** Acciones de la vista completa: Dirección, RRHH y quien la creó. */
function FullActions({ item, run, busy }: { item: Termination; run: Run; busy: boolean }) {
  const [mode, setMode] = useState<'none' | 'reject' | 'direction_reject' | 'process'>(item.canProcess ? 'process' : 'none')
  const [text, setText] = useState('')
  const [confirm, confirmDialog] = useConfirm()
  const hasDebt = item.debts.some((check) => check.hasDebt)

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (mode === 'process') void run(() => terminationsApi.process(item.id, text.trim()))
    else if (mode === 'reject') void run(() => terminationsApi.reject(item.id, text.trim()))
    else if (mode === 'direction_reject') void run(() => terminationsApi.directionReject(item.id, text.trim()))
  }

  const cancel = async () => {
    const ok = await confirm({
      title: `¿Cancelar la solicitud de baja de ${item.employeeName}?`,
      description: 'Se detiene el trámite y nadie más tendrá que validarla. Para retomarla habría que crear una solicitud nueva.',
      confirmLabel: 'Cancelar solicitud',
      tone: 'danger',
    })
    if (ok) void run(() => terminationsApi.cancel(item.id))
  }

  const approveDismissal = async () => {
    const ok = await confirm({
      title: `¿Aprobar el despido de ${item.employeeName}?`,
      description: 'La solicitud seguirá su curso: validación de adeudos y proceso de RRHH.',
      confirmLabel: 'Aprobar despido',
    })
    if (ok) void run(() => terminationsApi.directionApprove(item.id))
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
          <Alert tone="warning" size="sm">
            Tiene {item.reportsCount === 1 ? '1 persona' : `${item.reportsCount} personas`} a su cargo: asígnales otro
            supervisor en la Ficha de Empleado.
          </Alert>
        )}
        {mode !== 'process' && <p className="text-sm text-muted">El rechazo es definitivo y quien la solicitó verá el motivo.</p>}
        <Field label={texts.label} required={texts.required}>
          <Textarea maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() => {
              setMode('none')
              setText('')
            }}
          >
            {mode === 'process' ? 'Otras acciones' : 'Volver'}
          </Button>
          <Button type="submit" variant={mode === 'process' ? 'primary' : 'danger'} loading={busy} disabled={texts.required && !text.trim()}>
            {texts.button}
          </Button>
        </div>
      </form>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {confirmDialog}
      {item.canDecideDirection && (
        <Button loading={busy} onClick={() => void approveDismissal()}>
          Aprobar despido
        </Button>
      )}
      {item.canDecideDirection && !item.canReject && (
        <Button variant="danger-outline" disabled={busy} onClick={() => setMode('direction_reject')}>
          Rechazar despido
        </Button>
      )}
      {item.canProcess && (
        <Button disabled={busy} onClick={() => setMode('process')}>
          Procesar baja
        </Button>
      )}
      {item.canReject && (
        <Button variant="danger-outline" disabled={busy} onClick={() => setMode('reject')}>
          Rechazar solicitud
        </Button>
      )}
      {item.canCancel && (
        <Button variant="ghost" disabled={busy} onClick={() => void cancel()}>
          Cancelar solicitud
        </Button>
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
        <Field label="Detalle del adeudo" required hint="Qué se debe y a quién: material, anticipos, herramientas…">
          <Textarea maxLength={1000} value={detail} onChange={(event) => setDetail(event.target.value)} />
        </Field>
      )}
      <Button type="submit" loading={busy} disabled={hasDebt === null || (hasDebt && !detail.trim())}>
        Guardar validación
      </Button>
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
        badge={<Badge tone={STAGE_TONES[item.stage]}>{STAGE_LABELS[item.stage]}</Badge>}
      />

      {item.rejectReason && (
        <Alert tone="danger">
          Rechazada{item.rejectedByName ? ` por ${item.rejectedByName}` : ''}: {item.rejectReason}
        </Alert>
      )}
      {item.cancelledAt && (
        <Alert tone="neutral">
          Cancelada por {item.cancelledByName}, {formatMoment(item.cancelledAt)}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={`${CARD} grid grid-cols-1 content-start gap-x-10 gap-y-7 p-6 min-[700px]:grid-cols-2 min-[1000px]:col-span-2`}>
          <DetailSection title="Datos de la baja">
            <DetailRow label="Tipo" value={TYPE_LABELS[item.type]} />
            <DetailRow label="Fecha propuesta" value={formatDate(item.effectiveDate)} />
            <DetailRow label="Solicitada por" value={item.requestedByName} />
            <DetailRow label="Fecha de solicitud" value={formatMoment(item.createdAt)} />
          </DetailSection>

          <DetailSection title="Encuesta de salida">
            {SURVEY_CRITERIA.map((criterion) => (
              <ScoreRow key={criterion.key} label={criterion.label} value={item.survey[criterion.key]} />
            ))}
          </DetailSection>

          <section className="min-[700px]:col-span-2">
            <h2 className="border-b border-border pb-2 text-overline text-secondary uppercase">Motivo</h2>
            <p className="mt-3 text-sm whitespace-pre-wrap">{item.reason}</p>
          </section>

          {(item.debts.length > 0 || item.debtResolution) && (
            <DetailSection title="Adeudos">
              {item.debts.map((check) => (
                <DetailRow
                  key={check.area}
                  label={AREA_LABELS[check.area]}
                  value={check.hasDebt ? <span className="text-danger-ink">Con adeudo: {check.detail}</span> : 'Sin adeudo'}
                />
              ))}
              {item.debtResolution && <DetailRow label="Resolución de RRHH" value={item.debtResolution} />}
            </DetailSection>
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
        badge={<Badge tone={STAGE_TONES[task.stage]}>{STAGE_LABELS[task.stage]}</Badge>}
      />
      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={`${CARD} flex flex-col gap-7 p-6 min-[1000px]:col-span-2`}>
          <DetailSection title="Datos de la baja">
            <DetailRow label="Colaborador" value={task.employeeName} />
            <DetailRow label="Puesto" value={task.jobTitle} />
            <DetailRow label="Departamento" value={task.departmentName} />
            <DetailRow label="Fecha propuesta" value={formatDate(task.effectiveDate)} />
          </DetailSection>
          {task.checks.length > 0 && (
            <DetailSection title="Tu validación">
              {task.checks.map((check) => (
                <DetailRow
                  key={check.area}
                  label={AREA_LABELS[check.area]}
                  value={`${check.hasDebt ? `Con adeudo: ${check.detail}` : 'Sin adeudo'} (${check.checkedByName}, ${formatMoment(check.checkedAt)})`}
                />
              ))}
            </DetailSection>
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
            <Badge tone="success">Atendida</Badge>
          ) : (
            <Badge tone="warning">Por atender</Badge>
          )
        }
      />
      <div className="grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={`${CARD} p-6 min-[1000px]:col-span-2`}>
          <DetailSection title="Datos para IT">
            <DetailRow label="Colaborador" value={task.employeeName} />
            <DetailRow label="Correo" value={task.email} />
            <DetailRow label="Puesto" value={task.jobTitle} />
            <DetailRow label="Departamento" value={task.departmentName} />
            <DetailRow label="Fecha efectiva" value={formatDate(task.effectiveDate)} />
            <DetailRow label="Procesada por RRHH" value={formatMoment(task.processedAt)} />
          </DetailSection>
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
                <Button loading={busy} onClick={() => void run(() => terminationsApi.itDone(task.id))}>
                  Cuentas y equipos atendidos
                </Button>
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
  usePageLabel(data?.item.employeeName)

  return (
    <Page width="wide">
      <PageHeader eyebrow="SOLICITUDES DE BAJA" title="Solicitud de baja" back={back} />

      {error && <Alert tone="danger">{error}</Alert>}
      {actionError && <Alert tone="danger">{actionError}</Alert>}
      {!data && !error && <DetailSkeleton />}

      {data?.access === 'full' && <FullDetail item={data.item} run={run} busy={busy} />}
      {data?.access === 'debts' && <DebtDetail task={data.item} run={run} busy={busy} />}
      {data?.access === 'it' && <ItDetail task={data.item} run={run} busy={busy} />}
    </Page>
  )
}
