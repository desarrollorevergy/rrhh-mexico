import sql from 'mssql'
import { TERMINATION_STEPS_DISMISSAL, TERMINATION_TYPE } from '../approvals/chains.js'
import type { ApprovalService } from '../approvals/service.js'
import { ApprovalError, type ApprovalStatus, type ApprovalStep } from '../approvals/types.js'
import type { Actor } from '../auth/employee.js'
import type { DbConfig } from '../config/env.js'
import { getPool } from '../db/pool.js'
import { localParts } from '../timesheet/shift.js'
import { buildProgress, type ActionEntry, type ProgressItem } from './progress.js'
import {
  canCreateFor,
  debtAreasOf,
  isHr,
  minEffectiveDate,
  stageOf,
  TerminationError,
  type DateKey,
  type DebtArea,
  type Survey,
  type TerminationInput,
  type TerminationStage,
  type TerminationType,
} from './rules.js'

// Solicitudes de baja (módulo 03). El estado y el historial viven en el motor de aprobaciones;
// aquí, los datos de la baja, la encuesta, los adeudos y lo que hacen RRHH e IT.

/** Colaborador al que se le puede iniciar una baja, con los datos de su ficha. */
export interface TerminationCandidate {
  id: number
  employeeNumber: string
  fullName: string
  jobTitle: string | null
  departmentName: string | null
  projectCode: string | null
  projectName: string | null
}

export interface DebtCheckView {
  area: DebtArea
  hasDebt: boolean
  detail: string | null
  checkedByName: string
  checkedAt: Date
}

/** Vista completa: quien la creó, RRHH y Dirección (solo despidos). */
export interface TerminationView {
  id: number
  employeeId: number
  employeeNumber: string
  employeeName: string
  jobTitle: string | null
  departmentName: string | null
  projectCode: string | null
  projectName: string | null
  type: TerminationType
  effectiveDate: DateKey
  reason: string
  survey: Survey
  requestedByName: string
  createdAt: Date
  stage: TerminationStage
  /** Motivo del rechazo y quién rechazó. */
  rejectReason: string | null
  rejectedByName: string | null
  /** Quién la canceló y cuándo, si se canceló. */
  cancelledByName: string | null
  cancelledAt: Date | null
  /** Seguimiento paso a paso. */
  progress: ProgressItem[]
  debts: DebtCheckView[]
  debtResolution: string | null
  processedAt: Date | null
  processedByName: string | null
  itDoneAt: Date | null
  /** Personas que tiene a su cargo: RRHH debe reasignarlas al procesar la baja. */
  reportsCount: number
  canCancel: boolean
  canDecideDirection: boolean
  canProcess: boolean
  canReject: boolean
}

/** Vista de Controlling y Almacén: sin motivo ni encuesta. */
export interface DebtTaskView {
  id: number
  employeeName: string
  jobTitle: string | null
  departmentName: string | null
  effectiveDate: DateKey
  stage: TerminationStage
  /** Validaciones de las áreas de quien consulta. */
  checks: DebtCheckView[]
  /** Áreas en las que le falta validar. */
  pendingAreas: DebtArea[]
  /** Seguimiento sin Dirección ni motivos: solo el detalle de sus propias áreas. */
  progress: ProgressItem[]
}

/** Vista de IT: bajas procesadas, con lo necesario para cuentas y equipos. */
export interface ItTaskView {
  id: number
  employeeName: string
  email: string | null
  jobTitle: string | null
  departmentName: string | null
  effectiveDate: DateKey
  processedAt: Date
  itDoneAt: Date | null
  itDoneByName: string | null
  canMarkDone: boolean
}

/** Detalle de una solicitud, según lo que le toca ver a quien consulta. */
export type TerminationDetail =
  | { access: 'full'; item: TerminationView }
  | { access: 'debts'; item: DebtTaskView }
  | { access: 'it'; item: ItTaskView }

interface Row {
  id: number
  employeeId: number
  employeeNumber: string
  employeeName: string
  email: string | null
  jobTitle: string | null
  departmentName: string | null
  projectCode: string | null
  projectName: string | null
  type: TerminationType
  effectiveDate: string
  reason: string
  quality: number
  proactivity: number
  attendance: number
  teamwork: number
  safety: number
  requestedBy: number
  requestedByName: string
  createdAt: Date
  debtResolution: string | null
  processedAt: Date | null
  processedByName: string | null
  itDoneAt: Date | null
  itDoneByName: string | null
  approvalId: number
  approvalStatus: ApprovalStatus
  steps: string
  currentStep: number
  rejectReason: string | null
  rejectedByName: string | null
  reportsCount: number
}

const SELECT = `
  SELECT t.id, e.id AS employeeId, e.employee_number AS employeeNumber, e.full_name AS employeeName, e.email,
         e.job_title AS jobTitle, d.name AS departmentName, p.code AS projectCode, p.name AS projectName,
         t.termination_type AS type, CONVERT(char(10), t.effective_date, 23) AS effectiveDate, t.reason,
         t.score_quality AS quality, t.score_proactivity AS proactivity, t.score_attendance AS attendance,
         t.score_teamwork AS teamwork, t.score_safety AS safety,
         t.requested_by AS requestedBy, rb.full_name AS requestedByName, t.created_at AS createdAt,
         t.debt_resolution AS debtResolution, t.processed_at AS processedAt, pb.full_name AS processedByName,
         t.it_done_at AS itDoneAt, ib.full_name AS itDoneByName,
         r.id AS approvalId, r.status AS approvalStatus, r.steps, r.current_step AS currentStep,
         rj.reason AS rejectReason, rje.full_name AS rejectedByName,
         (SELECT COUNT(*) FROM employees AS s WHERE s.supervisor_id = e.id AND s.is_active = 1) AS reportsCount
  FROM termination_requests AS t
  JOIN approval_requests AS r ON r.id = t.approval_request_id
  JOIN employees AS e ON e.id = t.employee_id
  JOIN employees AS rb ON rb.id = t.requested_by
  LEFT JOIN departments AS d ON d.id = t.department_id
  LEFT JOIN projects AS p ON p.id = t.project_id
  LEFT JOIN employees AS pb ON pb.id = t.processed_by
  LEFT JOIN employees AS ib ON ib.id = t.it_done_by
  OUTER APPLY (
    SELECT TOP 1 a.reason, a.actor_id FROM approval_actions AS a
    WHERE a.request_id = r.id AND a.action = 'rejected' ORDER BY a.id DESC
  ) AS rj
  LEFT JOIN employees AS rje ON rje.id = rj.actor_id`

const APPROVAL_ERRORS: Partial<Record<ApprovalError['code'], [number, string]>> = {
  not_allowed: [403, 'No te corresponde esta decisión'],
  invalid_slot: [403, 'No te corresponde esta decisión'],
  not_pending: [409, 'La solicitud ya no está pendiente'],
  reason_required: [400, 'El motivo es obligatorio'],
}

/** Traduce los errores del motor a respuestas para la pantalla. */
async function translating<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof ApprovalError) {
      const known = APPROVAL_ERRORS[error.code]
      if (known) throw new TerminationError(known[0], known[1])
    }
    throw error
  }
}

export interface TerminationServiceOptions {
  db: DbConfig
  approvals: ApprovalService
  /** Reloj. Solo se cambia en las pruebas. */
  now?: () => Date
}

export function createTerminationService(options: TerminationServiceOptions) {
  const { db, approvals } = options
  const now = options.now ?? (() => new Date())

  async function loadRows(where: string, bind: (request: sql.Request) => sql.Request = (r) => r): Promise<Row[]> {
    const pool = await getPool(db)
    const result = await bind(pool.request()).query<Row>(`${SELECT} WHERE ${where} ORDER BY t.created_at DESC, t.id DESC`)
    return result.recordset
  }

  async function loadDebts(ids: number[]): Promise<Map<number, DebtCheckView[]>> {
    const map = new Map<number, DebtCheckView[]>()
    if (ids.length === 0) return map
    const pool = await getPool(db)
    // Los ids son enteros de la propia base de datos: se pueden poner en la consulta.
    const result = await pool.request().query<DebtCheckView & { terminationId: number }>(`
      SELECT c.termination_id AS terminationId, c.area, c.has_debt AS hasDebt, c.detail,
             e.full_name AS checkedByName, c.checked_at AS checkedAt
      FROM termination_debt_checks AS c
      JOIN employees AS e ON e.id = c.checked_by
      WHERE c.termination_id IN (${ids.map((id) => Math.trunc(id)).join(', ')})`)
    for (const { terminationId, ...check } of result.recordset) {
      map.set(terminationId, [...(map.get(terminationId) ?? []), check])
    }
    return map
  }

  /** Historial del motor de aprobaciones de cada solicitud, por id de aprobación. */
  async function loadActions(approvalIds: number[]): Promise<Map<number, ActionEntry[]>> {
    const map = new Map<number, ActionEntry[]>()
    if (approvalIds.length === 0) return map
    const pool = await getPool(db)
    const result = await pool.request().query<ActionEntry & { requestId: number }>(`
      SELECT a.request_id AS requestId, a.action, a.step, a.slot, e.full_name AS actorName, a.reason, a.created_at AS at
      FROM approval_actions AS a
      JOIN employees AS e ON e.id = a.actor_id
      WHERE a.request_id IN (${approvalIds.map((id) => Math.trunc(id)).join(', ')})
      ORDER BY a.id`)
    for (const { requestId, ...entry } of result.recordset) {
      map.set(requestId, [...(map.get(requestId) ?? []), entry])
    }
    return map
  }

  const progressOf = (row: Row, actions: ActionEntry[], debts: DebtCheckView[]): ProgressItem[] =>
    buildProgress({
      type: row.type,
      status: row.approvalStatus,
      currentStep: row.currentStep,
      createdAt: row.createdAt,
      requestedByName: row.requestedByName,
      actions,
      debts,
      debtResolution: row.debtResolution,
      processedAt: row.processedAt,
      processedByName: row.processedByName,
      itDoneAt: row.itDoneAt,
      itDoneByName: row.itDoneByName,
    })

  const stageOfRow = (row: Row): TerminationStage =>
    stageOf(row.approvalStatus, JSON.parse(row.steps) as ApprovalStep[], row.currentStep)

  function toView(row: Row, debts: DebtCheckView[], actions: ActionEntry[], actor: Actor): TerminationView {
    const stage = stageOfRow(row)
    const cancelled = actions.find((entry) => entry.action === 'cancelled')
    const pending = stage.startsWith('pending')
    const hr = isHr(actor.roles)
    return {
      id: row.id,
      employeeId: row.employeeId,
      employeeNumber: row.employeeNumber,
      employeeName: row.employeeName,
      jobTitle: row.jobTitle,
      departmentName: row.departmentName,
      projectCode: row.projectCode,
      projectName: row.projectName,
      type: row.type,
      effectiveDate: row.effectiveDate,
      reason: row.reason,
      survey: {
        quality: row.quality,
        proactivity: row.proactivity,
        attendance: row.attendance,
        teamwork: row.teamwork,
        safety: row.safety,
      },
      requestedByName: row.requestedByName,
      createdAt: row.createdAt,
      stage,
      rejectReason: stage === 'rejected' ? row.rejectReason : null,
      rejectedByName: stage === 'rejected' ? row.rejectedByName : null,
      cancelledByName: cancelled?.actorName ?? null,
      cancelledAt: cancelled?.at ?? null,
      progress: progressOf(row, actions, debts),
      debts,
      debtResolution: row.debtResolution,
      processedAt: row.processedAt,
      processedByName: row.processedByName,
      itDoneAt: row.itDoneAt,
      reportsCount: row.reportsCount,
      canCancel: pending && row.requestedBy === actor.employeeId,
      canDecideDirection:
        stage === 'pending_direction' && (actor.roles.includes('direccion') || actor.roles.includes('admin')),
      canProcess: stage === 'pending_hr' && hr,
      canReject: pending && hr,
    }
  }

  async function views(rows: Row[], actor: Actor): Promise<TerminationView[]> {
    const debts = await loadDebts(rows.map((row) => row.id))
    const actions = await loadActions(rows.map((row) => row.approvalId))
    return rows.map((row) => toView(row, debts.get(row.id) ?? [], actions.get(row.approvalId) ?? [], actor))
  }

  /** Vista de Controlling y Almacén: sin motivo, encuesta ni paso de Dirección. */
  function toDebtTask(row: Row, all: DebtCheckView[], actions: ActionEntry[], areas: DebtArea[]): DebtTaskView {
    const stage = stageOfRow(row)
    const checks = all.filter((check) => areas.includes(check.area))
    const pendingAreas = stage === 'pending_debts' ? areas.filter((area) => !all.some((check) => check.area === area)) : []
    const progress = progressOf(row, actions, all)
      .filter((step) => step.key !== 'direction')
      .map((step) => (areas.includes(step.key as DebtArea) ? step : { ...step, note: null }))
    return {
      id: row.id,
      employeeName: row.employeeName,
      jobTitle: row.jobTitle,
      departmentName: row.departmentName,
      effectiveDate: row.effectiveDate,
      stage,
      checks,
      pendingAreas,
      progress,
    }
  }

  const canMarkIt = (actor: Actor) => isHr(actor.roles) || actor.roles.includes('it')

  function toItTask(row: Row, actor: Actor): ItTaskView {
    return {
      id: row.id,
      employeeName: row.employeeName,
      email: row.email,
      jobTitle: row.jobTitle,
      departmentName: row.departmentName,
      effectiveDate: row.effectiveDate,
      processedAt: row.processedAt!,
      itDoneAt: row.itDoneAt,
      itDoneByName: row.itDoneByName,
      canMarkDone: canMarkIt(actor) && !row.itDoneAt,
    }
  }

  /** Una solicitud por id; 404 si no existe. */
  async function rowById(id: number): Promise<Row> {
    const [row] = await loadRows('t.id = @id', (request) => request.input('id', sql.Int, id))
    if (!row) throw new TerminationError(404, 'Solicitud no encontrada')
    return row
  }

  /** La solicitud tal como la ve quien acaba de actuar sobre ella. */
  async function viewById(id: number, actor: Actor): Promise<TerminationView> {
    const [view] = await views([await rowById(id)], actor)
    return view!
  }

  async function holidaysBetween(start: DateKey, end: DateKey): Promise<Set<DateKey>> {
    const pool = await getPool(db)
    const result = await pool
      .request()
      .input('start', sql.Date, start)
      .input('end', sql.Date, end)
      .query<{ day: string }>(
        'SELECT CONVERT(char(10), holiday_date, 23) AS day FROM holidays WHERE holiday_date BETWEEN @start AND @end',
      )
    return new Set(result.recordset.map((item) => item.day))
  }

  /** Primera fecha propuesta admitida hoy, en la zona del dispositivo. */
  async function minDate(timeZone: string): Promise<DateKey> {
    const today = localParts(now(), timeZone).date
    // Tres días laborables caben de sobra en un mes, aunque haya varios festivos.
    const end = new Date(`${today}T00:00:00Z`)
    end.setUTCDate(end.getUTCDate() + 31)
    return minEffectiveDate(today, await holidaysBetween(today, end.toISOString().slice(0, 10)))
  }

  return {
    /**
     * Colaboradores a los que puede iniciar una baja (RRHH: todos los activos; el responsable: su
     * equipo directo activo), sin los que ya tienen una pendiente, y la primera fecha admitida.
     */
    async candidates(actor: Actor, timeZone: string): Promise<{ minDate: DateKey; employees: TerminationCandidate[] }> {
      const pool = await getPool(db)
      const hr = isHr(actor.roles)
      if (!hr && !actor.roles.includes('supervisor')) return { minDate: await minDate(timeZone), employees: [] }
      const result = await pool
        .request()
        .input('actorId', sql.Int, actor.employeeId)
        .query<TerminationCandidate>(`
          SELECT e.id, e.employee_number AS employeeNumber, e.full_name AS fullName, e.job_title AS jobTitle,
                 d.name AS departmentName, p.code AS projectCode, p.name AS projectName
          FROM employees AS e
          LEFT JOIN departments AS d ON d.id = e.department_id
          LEFT JOIN projects AS p ON p.id = e.project_id
          WHERE e.is_active = 1 AND e.id <> @actorId ${hr ? '' : 'AND e.supervisor_id = @actorId'}
            AND NOT EXISTS (
              SELECT 1 FROM termination_requests AS t
              JOIN approval_requests AS r ON r.id = t.approval_request_id
              WHERE t.employee_id = e.id AND r.status = 'pending')
          ORDER BY e.full_name`)
      return { minDate: await minDate(timeZone), employees: result.recordset }
    },

    async create(actor: Actor, input: TerminationInput, timeZone: string): Promise<TerminationView> {
      const pool = await getPool(db)
      const found = await pool
        .request()
        .input('id', sql.Int, input.employeeId)
        .query<{ id: number; supervisorId: number | null; isActive: boolean; departmentId: number | null; projectId: number | null }>(`
          SELECT id, supervisor_id AS supervisorId, is_active AS isActive, department_id AS departmentId,
                 project_id AS projectId
          FROM employees WHERE id = @id`)
      const employee = found.recordset[0]
      if (!employee || !employee.isActive) throw new TerminationError(400, 'El colaborador no existe o ya está dado de baja')
      if (!canCreateFor(actor.roles, actor.employeeId, employee)) {
        throw new TerminationError(403, 'Solo puedes solicitar la baja de tu equipo directo')
      }
      const first = await minDate(timeZone)
      if (input.effectiveDate < first) {
        throw new TerminationError(400, `La fecha propuesta debe ser al menos 3 días laborables después de hoy (desde el ${first})`)
      }

      const pending = await pool
        .request()
        .input('employeeId', sql.Int, employee.id)
        .query<{ n: number }>(`
          SELECT COUNT(*) AS n FROM termination_requests AS t
          LEFT JOIN approval_requests AS r ON r.id = t.approval_request_id
          WHERE t.employee_id = @employeeId AND (r.id IS NULL OR r.status = 'pending')`)
      if ((pending.recordset[0]?.n ?? 0) > 0) throw new TerminationError(409, 'Ese colaborador ya tiene una baja en curso')

      const inserted = await pool
        .request()
        .input('employeeId', sql.Int, employee.id)
        .input('requestedBy', sql.Int, actor.employeeId)
        .input('type', sql.NVarChar(20), input.type)
        .input('effectiveDate', sql.Date, input.effectiveDate)
        .input('reason', sql.NVarChar(1000), input.reason)
        .input('departmentId', sql.Int, employee.departmentId)
        .input('projectId', sql.Int, employee.projectId)
        .input('quality', sql.TinyInt, input.survey.quality)
        .input('proactivity', sql.TinyInt, input.survey.proactivity)
        .input('attendance', sql.TinyInt, input.survey.attendance)
        .input('teamwork', sql.TinyInt, input.survey.teamwork)
        .input('safety', sql.TinyInt, input.survey.safety)
        .query<{ id: number }>(`
          INSERT INTO termination_requests (employee_id, requested_by, termination_type, effective_date, reason,
            department_id, project_id, score_quality, score_proactivity, score_attendance, score_teamwork, score_safety)
          OUTPUT INSERTED.id
          VALUES (@employeeId, @requestedBy, @type, @effectiveDate, @reason,
            @departmentId, @projectId, @quality, @proactivity, @attendance, @teamwork, @safety)`)
      const id = inserted.recordset[0]?.id
      if (id === undefined) throw new Error('No se pudo crear la solicitud de baja')

      const approvalId = await approvals.create({
        type: TERMINATION_TYPE,
        entityId: String(id),
        requesterId: actor.employeeId,
        ...(input.type === 'despido' ? { steps: TERMINATION_STEPS_DISMISSAL } : {}),
      })
      await pool
        .request()
        .input('id', sql.Int, id)
        .input('approvalId', sql.Int, approvalId)
        .query('UPDATE termination_requests SET approval_request_id = @approvalId WHERE id = @id')
      return viewById(id, actor)
    },

    /** Las que creó quien consulta. */
    async listMine(actor: Actor): Promise<TerminationView[]> {
      return views(await loadRows('t.requested_by = @actorId', (r) => r.input('actorId', sql.Int, actor.employeeId)), actor)
    },

    /** RRHH: todas. Dirección: solo los despidos. */
    async listReview(actor: Actor): Promise<TerminationView[]> {
      if (isHr(actor.roles)) return views(await loadRows('1 = 1'), actor)
      if (actor.roles.includes('direccion')) return views(await loadRows("t.termination_type = 'despido'"), actor)
      throw new TerminationError(403, 'No tienes acceso a estas solicitudes')
    },

    /** Controlling y Almacén: las que les tocan o ya validaron, sin motivo ni encuesta. */
    async listDebtTasks(actor: Actor): Promise<DebtTaskView[]> {
      const areas = debtAreasOf(actor.roles)
      if (areas.length === 0) throw new TerminationError(403, 'No tienes acceso a la validación de adeudos')
      const rows = await loadRows("r.status IN ('pending', 'approved', 'rejected')")
      const debts = await loadDebts(rows.map((row) => row.id))
      const actions = await loadActions(rows.map((row) => row.approvalId))
      return rows
        .map((row) => toDebtTask(row, debts.get(row.id) ?? [], actions.get(row.approvalId) ?? [], areas))
        .filter((task) => task.pendingAreas.length > 0 || task.checks.length > 0)
    },

    /** IT: bajas procesadas. */
    async listItTasks(actor: Actor): Promise<ItTaskView[]> {
      if (!canMarkIt(actor)) throw new TerminationError(403, 'No tienes acceso a esta lista')
      const rows = await loadRows("r.status = 'approved' AND t.processed_at IS NOT NULL")
      return rows.map((row) => toItTask(row, actor))
    },

    /**
     * Detalle de una solicitud. Completo para RRHH, quien la creó y Dirección (despidos); el de
     * adeudos para Controlling y Almacén cuando les toca o ya validaron; el de IT si está procesada.
     * A quien no le corresponde verla se le responde como si no existiera.
     */
    async get(actor: Actor, id: number): Promise<TerminationDetail> {
      const row = await rowById(id)
      const debts = (await loadDebts([id])).get(id) ?? []
      const actions = (await loadActions([row.approvalId])).get(row.approvalId) ?? []
      if (isHr(actor.roles) || row.requestedBy === actor.employeeId || (actor.roles.includes('direccion') && row.type === 'despido')) {
        return { access: 'full', item: toView(row, debts, actions, actor) }
      }
      const areas = debtAreasOf(actor.roles)
      if (areas.length > 0) {
        const task = toDebtTask(row, debts, actions, areas)
        if (task.pendingAreas.length > 0 || task.checks.length > 0) return { access: 'debts', item: task }
      }
      if (actor.roles.includes('it') && row.processedAt) return { access: 'it', item: toItTask(row, actor) }
      throw new TerminationError(404, 'Solicitud no encontrada')
    },

    /** Quien la creó la cancela mientras no esté procesada. */
    async cancel(actor: Actor, id: number): Promise<TerminationView> {
      const row = await rowById(id)
      if (row.requestedBy !== actor.employeeId) throw new TerminationError(403, 'Solo quien la creó puede cancelarla')
      await translating(() => approvals.cancel(row.approvalId, actor))
      return viewById(id, actor)
    },

    /** Dirección aprueba o rechaza un despido. */
    async decideDirection(actor: Actor, id: number, decision: 'approve' | 'reject', reason?: string): Promise<TerminationView> {
      const row = await rowById(id)
      if (stageOfRow(row) !== 'pending_direction') throw new TerminationError(409, 'La solicitud no está pendiente de Dirección')
      await translating(() => approvals.decide(row.approvalId, actor, decision, reason, 'direccion'))
      return viewById(id, actor)
    },

    /** Controlling o Almacén marcan si hay adeudos. */
    async checkDebt(actor: Actor, id: number, area: DebtArea, check: { hasDebt: boolean; detail: string | null }): Promise<DebtTaskView[]> {
      if (!debtAreasOf(actor.roles).includes(area)) throw new TerminationError(403, 'No te corresponde validar esta área')
      const row = await rowById(id)
      if (stageOfRow(row) !== 'pending_debts') throw new TerminationError(409, 'La solicitud no está en validación de adeudos')
      await translating(() => approvals.decide(row.approvalId, actor, 'approve', check.detail ?? undefined, area))
      const pool = await getPool(db)
      await pool
        .request()
        .input('id', sql.Int, id)
        .input('area', sql.NVarChar(20), area)
        .input('hasDebt', sql.Bit, check.hasDebt)
        .input('detail', sql.NVarChar(1000), check.detail)
        .input('actorId', sql.Int, actor.employeeId)
        .query(`
          INSERT INTO termination_debt_checks (termination_id, area, has_debt, detail, checked_by)
          VALUES (@id, @area, @hasDebt, @detail, @actorId)`)
      return this.listDebtTasks(actor)
    },

    /**
     * RRHH procesa la baja: si hubo adeudos, exige cómo se resolvieron. La ficha pasa a Baja y la
     * fecha efectiva queda como Baja IMSS.
     */
    async process(actor: Actor, id: number, resolution: string | null): Promise<TerminationView> {
      if (!isHr(actor.roles)) throw new TerminationError(403, 'Solo RRHH procesa las bajas')
      const row = await rowById(id)
      if (stageOfRow(row) !== 'pending_hr') throw new TerminationError(409, 'La solicitud no está lista para procesarse')
      const debts = (await loadDebts([id])).get(id) ?? []
      if (debts.some((check) => check.hasDebt) && !resolution) {
        throw new TerminationError(400, 'Hay adeudos: indica cómo se resolvieron antes de procesar la baja')
      }

      await translating(() => approvals.decide(row.approvalId, actor, 'approve', resolution ?? undefined, 'rrhh'))
      const pool = await getPool(db)
      const tx = new sql.Transaction(pool)
      await tx.begin()
      try {
        await new sql.Request(tx)
          .input('id', sql.Int, id)
          .input('resolution', sql.NVarChar(1000), resolution)
          .input('actorId', sql.Int, actor.employeeId)
          .query(`
            UPDATE termination_requests
            SET debt_resolution = @resolution, processed_at = SYSUTCDATETIME(), processed_by = @actorId
            WHERE id = @id`)
        await new sql.Request(tx)
          .input('employeeId', sql.Int, row.employeeId)
          .input('effectiveDate', sql.Date, row.effectiveDate)
          .query('UPDATE employees SET is_active = 0, imss_end_date = @effectiveDate WHERE id = @employeeId')
        await tx.commit()
      } catch (error) {
        await tx.rollback()
        throw error
      }
      return viewById(id, actor)
    },

    /** RRHH rechaza en cualquier momento, con motivo. */
    async reject(actor: Actor, id: number, reason: string): Promise<TerminationView> {
      if (!isHr(actor.roles)) throw new TerminationError(403, 'Solo RRHH puede rechazar una baja')
      const row = await rowById(id)
      await translating(() => approvals.overrideReject(row.approvalId, actor, reason))
      return viewById(id, actor)
    },

    /** IT marca que atendió cuentas y equipos. */
    async markItDone(actor: Actor, id: number): Promise<ItTaskView[]> {
      if (!canMarkIt(actor)) throw new TerminationError(403, 'Solo IT marca esta tarea')
      const row = await rowById(id)
      if (!row.processedAt) throw new TerminationError(409, 'La baja aún no está procesada')
      if (row.itDoneAt) throw new TerminationError(409, 'Ya estaba marcada como atendida')
      const pool = await getPool(db)
      await pool
        .request()
        .input('id', sql.Int, id)
        .input('actorId', sql.Int, actor.employeeId)
        .query('UPDATE termination_requests SET it_done_at = SYSUTCDATETIME(), it_done_by = @actorId WHERE id = @id')
      return this.listItTasks(actor)
    },
  }
}

export type TerminationService = ReturnType<typeof createTerminationService>
