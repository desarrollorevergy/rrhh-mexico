import sql from 'mssql'
import type { ApprovalService } from '../approvals/service.js'
import { ApprovalError, type ApprovalStatus } from '../approvals/types.js'
import type { Actor } from '../auth/employee.js'
import type { DbConfig } from '../config/env.js'
import { getPool } from '../db/pool.js'
import { localParts } from '../timesheet/shift.js'
import { createCandidateRepository, type CandidateSummary, type CandidateView, type TalentMatch } from './candidates.js'
import {
  canCreate,
  canSeeCandidates,
  folioOf,
  HiringError,
  isHr,
  minStartDate,
  parseHireCandidate,
  seesAll,
  stageOf,
  type AddCandidateInput,
  type EvaluationInput,
  type ContractType,
  type DateKey,
  type HiringInput,
  type HiringReason,
  type HiringStage,
} from './rules.js'

// Solicitudes de contratación (módulo 02): la vacante, su aprobación (RRHH → Dirección) y sus
// candidatos. El estado y el historial de la aprobación viven en el motor de aprobaciones.

export const HIRING_TYPE = 'hiring_request'

export type ProgressState = 'done' | 'current' | 'pending' | 'rejected' | 'skipped'

export interface ProgressItem {
  key: 'created' | 'rrhh' | 'direction' | 'open' | 'filled'
  label: string
  state: ProgressState
  byName: string | null
  at: Date | null
  /** Comentario al aprobar o motivo del rechazo. */
  note: string | null
}

export interface HiringView {
  id: number
  folio: string
  jobProfileId: number | null
  jobProfileTitle: string | null
  jobTitle: string
  departmentId: number
  departmentName: string
  projectCode: string
  projectName: string | null
  positions: number
  reason: HiringReason
  contractType: ContractType
  startDate: DateKey
  education: string
  experience: string
  technicalKnowledge: string
  requestedByName: string
  createdAt: Date
  filledAt: Date | null
  stage: HiringStage
  progress: ProgressItem[]
  canDecide: boolean
  canCancel: boolean
  /** Cuántos candidatos hay y en qué estado. Lo ve también Dirección: no lleva datos personales. */
  candidateSummary: CandidateSummary
  /** Solo en el detalle, y solo para RRHH y quien la pidió; si no, null. */
  candidates: CandidateView[] | null
  /** RRHH vincula candidatos a una vacante autorizada. */
  canAddCandidates: boolean
  /** Quien la pidió elige quién pasa a evaluación y a quién se contrata. */
  canChooseCandidates: boolean
  /** Enlace de Microsoft Forms de la evaluación técnica (uno por vacante). Solo con `candidates`. */
  evaluationFormUrl: string | null
  /** RRHH pone el enlace y registra los resultados. */
  canEvaluate: boolean
  /** RRHH formaliza la contratación de un candidato elegido y crea su ficha. */
  canHire: boolean
}

const EMPTY_SUMMARY: CandidateSummary = {
  total: 0,
  pending: 0,
  shortlisted: 0,
  selected: 0,
  hired: 0,
  discarded: 0,
  evaluated: 0,
}

export interface HiringProfileOption {
  id: number
  title: string
  departmentId: number
  departmentName: string
  education: string
  experience: string
  technicalKnowledge: string
}

export interface HiringOptions {
  minDate: DateKey
  /** Departamento de quien pide: se propone por defecto. */
  defaultDepartmentId: number | null
  departments: { id: number; name: string }[]
  projects: { id: number; code: string; name: string | null }[]
  /** Perfiles de puesto activos para importar requisitos al pedir la vacante. */
  jobProfiles: HiringProfileOption[]
}

interface Row {
  id: number
  jobProfileId: number | null
  jobProfileTitle: string | null
  jobTitle: string
  departmentId: number
  departmentName: string
  projectCode: string
  projectName: string | null
  positions: number
  reason: HiringReason
  contractType: ContractType
  startDate: string
  education: string
  experience: string
  technicalKnowledge: string
  requestedBy: number
  requestedByName: string
  createdAt: Date
  filledAt: Date | null
  approvalId: number
  approvalStatus: ApprovalStatus
  currentStep: number
  evaluationFormUrl: string | null
}

interface ActionEntry {
  action: string
  step: number | null
  actorName: string
  reason: string | null
  at: Date
}

const SELECT = `
  SELECT h.id, h.job_profile_id AS jobProfileId, jp.title AS jobProfileTitle,
         h.job_title AS jobTitle, h.department_id AS departmentId, d.name AS departmentName,
         p.code AS projectCode, p.name AS projectName, h.positions, h.reason, h.contract_type AS contractType,
         CONVERT(char(10), h.start_date, 23) AS startDate, h.education, h.experience,
         h.technical_knowledge AS technicalKnowledge, h.requested_by AS requestedBy, rb.full_name AS requestedByName,
         h.created_at AS createdAt, h.filled_at AS filledAt, h.evaluation_form_url AS evaluationFormUrl, r.id AS approvalId, r.status AS approvalStatus, r.current_step AS currentStep
  FROM hiring_requests AS h
  JOIN approval_requests AS r ON r.id = h.approval_request_id
  JOIN departments AS d ON d.id = h.department_id
  JOIN projects AS p ON p.id = h.project_id
  JOIN employees AS rb ON rb.id = h.requested_by
  LEFT JOIN job_profiles AS jp ON jp.id = h.job_profile_id`

const APPROVAL_ERRORS: Partial<Record<ApprovalError['code'], [number, string]>> = {
  not_allowed: [403, 'No te corresponde esta decisión'],
  invalid_slot: [403, 'No te corresponde esta decisión'],
  not_pending: [409, 'La solicitud ya no está pendiente'],
  reason_required: [400, 'El motivo del rechazo es obligatorio'],
}

async function translating<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (error instanceof ApprovalError) {
      const known = APPROVAL_ERRORS[error.code]
      if (known) throw new HiringError(known[0], known[1])
    }
    throw error
  }
}

/** Seguimiento: Solicitud → RRHH → Dirección → Vacante abierta → Vacante cubierta. */
export function buildProgress(
  row: Pick<Row, 'approvalStatus' | 'currentStep' | 'requestedByName' | 'createdAt' | 'filledAt'>,
  actions: ActionEntry[],
): ProgressItem[] {
  const status = row.approvalStatus
  const item = (key: ProgressItem['key'], label: string, state: ProgressState, extra: Partial<ProgressItem> = {}): ProgressItem => ({
    key,
    label,
    state,
    byName: null,
    at: null,
    note: null,
    ...extra,
  })
  const decision = (step: number) => actions.find((entry) => entry.step === step && (entry.action === 'approved' || entry.action === 'rejected'))
  const stepItem = (key: 'rrhh' | 'direction', label: string, step: number) => {
    const entry = decision(step)
    if (entry) {
      return item(key, label, entry.action === 'rejected' ? 'rejected' : 'done', { byName: entry.actorName, at: entry.at, note: entry.reason })
    }
    if (status !== 'pending') return item(key, label, 'skipped')
    return item(key, label, row.currentStep === step ? 'current' : 'pending')
  }
  const authorized = decision(1)
  return [
    item('created', 'Solicitud', 'done', { byName: row.requestedByName, at: row.createdAt }),
    stepItem('rrhh', 'RRHH', 0),
    stepItem('direction', 'Dirección', 1),
    item('open', 'Vacante abierta', status === 'approved' ? 'done' : status === 'pending' ? 'pending' : 'skipped', {
      at: status === 'approved' ? (authorized?.at ?? null) : null,
    }),
    item(
      'filled',
      'Vacante cubierta',
      status === 'approved' ? (row.filledAt ? 'done' : 'pending') : status === 'pending' ? 'pending' : 'skipped',
      { at: row.filledAt },
    ),
  ]
}

export interface HiringServiceOptions {
  db: DbConfig
  approvals: ApprovalService
  /** Reloj. Solo se cambia en las pruebas. */
  now?: () => Date
}

export function createHiringService(options: HiringServiceOptions) {
  const { db, approvals } = options
  const now = options.now ?? (() => new Date())
  const candidatesRepo = createCandidateRepository(db)

  async function loadRows(where: string, bind: (request: sql.Request) => sql.Request = (r) => r): Promise<Row[]> {
    const pool = await getPool(db)
    const result = await bind(pool.request()).query<Row>(`${SELECT} WHERE ${where} ORDER BY h.created_at DESC, h.id DESC`)
    return result.recordset
  }

  async function loadActions(approvalIds: number[]): Promise<Map<number, ActionEntry[]>> {
    const map = new Map<number, ActionEntry[]>()
    if (approvalIds.length === 0) return map
    const pool = await getPool(db)
    // Los ids son enteros de la propia base de datos: se pueden poner en la consulta.
    const result = await pool.request().query<ActionEntry & { requestId: number }>(`
      SELECT a.request_id AS requestId, a.action, a.step, e.full_name AS actorName, a.reason, a.created_at AS at
      FROM approval_actions AS a
      JOIN employees AS e ON e.id = a.actor_id
      WHERE a.request_id IN (${approvalIds.map((id) => Math.trunc(id)).join(', ')})
      ORDER BY a.id`)
    for (const { requestId, ...entry } of result.recordset) {
      map.set(requestId, [...(map.get(requestId) ?? []), entry])
    }
    return map
  }

  function toView(
    row: Row,
    actions: ActionEntry[],
    actor: Actor,
    summary: CandidateSummary,
    candidates: CandidateView[] | null,
  ): HiringView {
    const stage = stageOf(row.approvalStatus, row.currentStep, row.filledAt !== null)
    const decided = actions.some((entry) => entry.action === 'approved' || entry.action === 'rejected')
    const hr = isHr(actor.roles)
    const own = row.requestedBy === actor.employeeId
    // El motor vuelve a comprobarlo; aquí solo se decide qué botones ofrecer.
    const canDecide =
      (stage === 'pending_hr' && hr && (!own || actor.roles.includes('rrhh'))) ||
      (stage === 'pending_direction' && (actor.roles.includes('direccion') || (actor.roles.includes('admin') && !own)))
    return {
      id: row.id,
      folio: folioOf(row.id),
      jobProfileId: row.jobProfileId,
      jobProfileTitle: row.jobProfileTitle,
      jobTitle: row.jobTitle,
      departmentId: row.departmentId,
      departmentName: row.departmentName,
      projectCode: row.projectCode,
      projectName: row.projectName,
      positions: row.positions,
      reason: row.reason,
      contractType: row.contractType,
      startDate: row.startDate,
      education: row.education,
      experience: row.experience,
      technicalKnowledge: row.technicalKnowledge,
      requestedByName: row.requestedByName,
      createdAt: row.createdAt,
      filledAt: row.filledAt,
      stage,
      progress: buildProgress(row, actions),
      canDecide,
      canCancel: own && stage === 'pending_hr' && !decided,
      candidateSummary: summary,
      candidates,
      canAddCandidates: stage === 'authorized' && hr,
      canChooseCandidates: stage === 'authorized' && own,
      evaluationFormUrl: candidates === null ? null : row.evaluationFormUrl,
      canEvaluate: stage === 'authorized' && hr,
      canHire: stage === 'authorized' && hr,
    }
  }

  async function views(rows: Row[], actor: Actor): Promise<HiringView[]> {
    const actions = await loadActions(rows.map((row) => row.approvalId))
    const summaries = await candidatesRepo.summaries(rows.map((row) => row.id))
    return rows.map((row) => toView(row, actions.get(row.approvalId) ?? [], actor, summaries.get(row.id) ?? EMPTY_SUMMARY, null))
  }

  async function rowById(id: number): Promise<Row> {
    const [row] = await loadRows('h.id = @id', (request) => request.input('id', sql.Int, id))
    if (!row) throw new HiringError(404, 'Solicitud no encontrada')
    return row
  }

  /** Detalle: con la lista de candidatos si a quien consulta le toca verlos. */
  async function viewById(id: number, actor: Actor): Promise<HiringView> {
    const row = await rowById(id)
    const actions = await loadActions([row.approvalId])
    const summaries = await candidatesRepo.summaries([id])
    const candidates = canSeeCandidates(actor.roles, row.requestedBy === actor.employeeId) ? await candidatesRepo.listFor(id) : null
    return toView(row, actions.get(row.approvalId) ?? [], actor, summaries.get(id) ?? EMPTY_SUMMARY, candidates)
  }

  /** Vacante abierta (autorizada y con plazas por cubrir) o error. */
  async function openRow(id: number): Promise<Row> {
    const row = await rowById(id)
    if (row.approvalStatus !== 'approved') throw new HiringError(409, 'La vacante aún no está autorizada por Dirección')
    if (row.filledAt) throw new HiringError(409, 'La vacante ya está cubierta')
    return row
  }

  /** El vínculo candidato–vacante, comprobando que sea de esta vacante. */
  async function linkOf(hiringId: number, linkId: number) {
    const link = await candidatesRepo.getLink(linkId)
    if (!link || link.hiringRequestId !== hiringId) throw new HiringError(404, 'Candidato no encontrado en esta vacante')
    return link
  }

  /** Solo quien pidió la vacante elige. */
  async function chooserRow(actor: Actor, id: number): Promise<Row> {
    const row = await openRow(id)
    if (row.requestedBy !== actor.employeeId) throw new HiringError(403, 'Solo quien pidió la vacante elige a los candidatos')
    return row
  }

  function requireHr(actor: Actor) {
    if (!isHr(actor.roles)) throw new HiringError(403, 'Solo RRHH gestiona el Banco de Talentos')
  }

  const minDate = (timeZone: string): DateKey => minStartDate(localParts(now(), timeZone).date)

  return {
    /** Catálogos del formulario y la primera fecha de ingreso admitida. */
    async options(actor: Actor, timeZone: string): Promise<HiringOptions> {
      const pool = await getPool(db)
      const departments = await pool
        .request()
        .query<{ id: number; name: string }>('SELECT id, name FROM departments WHERE is_active = 1 ORDER BY name')
      const projects = await pool
        .request()
        .query<{ id: number; code: string; name: string | null }>('SELECT id, code, name FROM projects WHERE is_active = 1 ORDER BY code')
      const jobProfiles = await pool.request().query<HiringProfileOption>(`
        SELECT jp.id, jp.title, jp.department_id AS departmentId, d.name AS departmentName,
               jp.education, jp.experience, jp.technical_knowledge AS technicalKnowledge
        FROM job_profiles AS jp
        JOIN departments AS d ON d.id = jp.department_id
        WHERE jp.is_active = 1
        ORDER BY d.name, jp.title`)
      const mine = await pool
        .request()
        .input('id', sql.Int, actor.employeeId)
        .query<{ departmentId: number | null }>('SELECT department_id AS departmentId FROM employees WHERE id = @id')
      return {
        minDate: minDate(timeZone),
        defaultDepartmentId: mine.recordset[0]?.departmentId ?? null,
        departments: departments.recordset,
        projects: projects.recordset,
        jobProfiles: jobProfiles.recordset,
      }
    },

    async create(actor: Actor, input: HiringInput, timeZone: string): Promise<HiringView> {
      if (!canCreate(actor.roles)) throw new HiringError(403, 'Solo los responsables y RRHH piden vacantes')
      const first = minDate(timeZone)
      if (input.startDate < first) {
        throw new HiringError(400, `La fecha de ingreso debe ser al menos 2 semanas después de hoy (desde el ${first})`)
      }
      const pool = await getPool(db)
      const valid = await pool
        .request()
        .input('departmentId', sql.Int, input.departmentId)
        .input('projectId', sql.Int, input.projectId)
        .input('jobProfileId', sql.Int, input.jobProfileId)
        .query<{ departments: number; projects: number; profiles: number }>(`
          SELECT (SELECT COUNT(*) FROM departments WHERE id = @departmentId AND is_active = 1) AS departments,
                 (SELECT COUNT(*) FROM projects WHERE id = @projectId AND is_active = 1) AS projects,
                 (SELECT COUNT(*) FROM job_profiles WHERE id = @jobProfileId AND is_active = 1) AS profiles`)
      if (!valid.recordset[0]?.departments) throw new HiringError(400, 'El departamento no existe')
      if (!valid.recordset[0]?.projects) throw new HiringError(400, 'La analítica no existe o está inactiva')
      if (input.jobProfileId !== null && !valid.recordset[0]?.profiles) {
        throw new HiringError(400, 'El perfil de puesto no existe o está inactivo')
      }

      const inserted = await pool
        .request()
        .input('requestedBy', sql.Int, actor.employeeId)
        .input('jobProfileId', sql.Int, input.jobProfileId)
        .input('jobTitle', sql.NVarChar(100), input.jobTitle)
        .input('departmentId', sql.Int, input.departmentId)
        .input('projectId', sql.Int, input.projectId)
        .input('positions', sql.Int, input.positions)
        .input('reason', sql.NVarChar(30), input.reason)
        .input('contractType', sql.NVarChar(20), input.contractType)
        .input('startDate', sql.Date, input.startDate)
        .input('education', sql.NVarChar(500), input.education)
        .input('experience', sql.NVarChar(500), input.experience)
        .input('technicalKnowledge', sql.NVarChar(1000), input.technicalKnowledge)
        .query<{ id: number }>(`
          INSERT INTO hiring_requests (requested_by, job_profile_id, job_title, department_id, project_id, positions, reason,
            contract_type, start_date, education, experience, technical_knowledge)
          OUTPUT INSERTED.id
          VALUES (@requestedBy, @jobProfileId, @jobTitle, @departmentId, @projectId, @positions, @reason,
            @contractType, @startDate, @education, @experience, @technicalKnowledge)`)
      const id = inserted.recordset[0]?.id
      if (id === undefined) throw new Error('No se pudo crear la solicitud de contratación')

      const approvalId = await approvals.create({ type: HIRING_TYPE, entityId: String(id), requesterId: actor.employeeId })
      await pool
        .request()
        .input('id', sql.Int, id)
        .input('approvalId', sql.Int, approvalId)
        .query('UPDATE hiring_requests SET approval_request_id = @approvalId WHERE id = @id')
      return viewById(id, actor)
    },

    /** Las que pidió quien consulta. */
    async listMine(actor: Actor): Promise<HiringView[]> {
      return views(await loadRows('h.requested_by = @actorId', (r) => r.input('actorId', sql.Int, actor.employeeId)), actor)
    },

    /** RRHH y Dirección: todas. */
    async listAll(actor: Actor): Promise<HiringView[]> {
      if (!seesAll(actor.roles)) throw new HiringError(403, 'No tienes acceso a todas las solicitudes')
      return views(await loadRows('1 = 1'), actor)
    },

    /** Detalle: quien la pidió, RRHH y Dirección. A los demás se les responde como si no existiera. */
    async get(actor: Actor, id: number): Promise<HiringView> {
      const row = await rowById(id)
      if (!seesAll(actor.roles) && row.requestedBy !== actor.employeeId) throw new HiringError(404, 'Solicitud no encontrada')
      return viewById(id, actor)
    },

    /** RRHH da el visto bueno o Dirección autoriza; el comentario es opcional. */
    async approve(actor: Actor, id: number, comment: string | null): Promise<HiringView> {
      const row = await rowById(id)
      await translating(() => approvals.decide(row.approvalId, actor, 'approve', comment ?? undefined))
      return viewById(id, actor)
    },

    /** RRHH o Dirección rechazan, con motivo. Es definitivo. */
    async reject(actor: Actor, id: number, reason: string): Promise<HiringView> {
      const row = await rowById(id)
      await translating(() => approvals.decide(row.approvalId, actor, 'reject', reason))
      return viewById(id, actor)
    },

    /** Quien la pidió la cancela mientras nadie la haya tratado. */
    async cancel(actor: Actor, id: number): Promise<HiringView> {
      const row = await rowById(id)
      if (row.requestedBy !== actor.employeeId) throw new HiringError(403, 'Solo quien la pidió puede cancelarla')
      const view = await viewById(id, actor)
      if (!view.canCancel) throw new HiringError(409, 'Ya no se puede cancelar: RRHH ya la trató')
      await translating(() => approvals.cancel(row.approvalId, actor))
      return viewById(id, actor)
    },

    /** RRHH busca en el Banco de Talentos candidatos para la vacante. */
    async searchTalent(actor: Actor, id: number, term: string): Promise<TalentMatch[]> {
      requireHr(actor)
      const clean = term.trim()
      if (clean.length < 2) return []
      return candidatesRepo.search(clean.slice(0, 100), id)
    },

    /** RRHH vincula a la vacante un candidato del banco o uno nuevo, que entra al banco. */
    async addCandidate(actor: Actor, id: number, input: AddCandidateInput): Promise<HiringView> {
      requireHr(actor)
      await openRow(id)
      let candidateId: number
      if ('candidateId' in input) {
        if (!(await candidatesRepo.candidateExists(input.candidateId))) throw new HiringError(404, 'El candidato no existe')
        candidateId = input.candidateId
      } else {
        candidateId = await candidatesRepo.createCandidate(input.candidate, actor.employeeId)
      }
      await candidatesRepo.link(id, candidateId, actor.employeeId)
      return viewById(id, actor)
    },

    /** RRHH desvincula un candidato que aún no se ha revisado. Sigue en el banco. */
    async removeCandidate(actor: Actor, id: number, linkId: number): Promise<HiringView> {
      requireHr(actor)
      await openRow(id)
      const link = await linkOf(id, linkId)
      if (link.status !== 'pending') throw new HiringError(409, 'Ya se revisó: no se puede quitar de la vacante')
      await candidatesRepo.unlink(linkId)
      return viewById(id, actor)
    },

    /** Quien pidió la vacante: pasa a evaluación. Solo desde «sin revisar». */
    async shortlist(actor: Actor, id: number, linkId: number): Promise<HiringView> {
      await chooserRow(actor, id)
      const link = await linkOf(id, linkId)
      if (link.status !== 'pending') throw new HiringError(409, 'Ya revisaste a este candidato')
      await candidatesRepo.setStatus(linkId, 'shortlisted', actor.employeeId, null)
      return viewById(id, actor)
    },

    /** Quien pidió la vacante: descarta, con motivo. Sin revisar, en evaluación o elegido para contratar. */
    async discard(actor: Actor, id: number, linkId: number, reason: string): Promise<HiringView> {
      await chooserRow(actor, id)
      const link = await linkOf(id, linkId)
      if (link.status === 'discarded') throw new HiringError(409, 'Este candidato ya está descartado')
      if (link.status === 'hired') throw new HiringError(409, 'Este candidato ya fue contratado')
      await candidatesRepo.setStatus(linkId, 'discarded', actor.employeeId, reason)
      return viewById(id, actor)
    },

    /** Quien pidió la vacante deshace su decisión: el candidato vuelve a «sin revisar». No si ya se evaluó. */
    async undoChoice(actor: Actor, id: number, linkId: number): Promise<HiringView> {
      await chooserRow(actor, id)
      const link = await linkOf(id, linkId)
      if (link.status === 'pending') throw new HiringError(409, 'Este candidato aún no se ha revisado')
      if (link.evaluatedAt) throw new HiringError(409, 'Ya tiene evaluación técnica: no puede volver a «Sin revisar»')
      await candidatesRepo.setStatus(linkId, 'pending', actor.employeeId, null)
      return viewById(id, actor)
    },

    /** RRHH pone o cambia el enlace del formulario de evaluación de la vacante. */
    async setFormUrl(actor: Actor, id: number, url: string | null): Promise<HiringView> {
      requireHr(actor)
      await openRow(id)
      await candidatesRepo.setFormUrl(id, url)
      return viewById(id, actor)
    },

    /** RRHH registra la evaluación técnica de un candidato que pasa a evaluación. No se corrige. */
    async evaluate(actor: Actor, id: number, linkId: number, input: EvaluationInput): Promise<HiringView> {
      requireHr(actor)
      await openRow(id)
      const link = await linkOf(id, linkId)
      if (link.evaluatedAt) throw new HiringError(409, 'La evaluación ya está registrada y no se puede corregir')
      if (link.status !== 'shortlisted') throw new HiringError(409, 'Solo se evalúa a los candidatos que pasan a evaluación')
      if (!(await candidatesRepo.evaluate(linkId, input, actor.employeeId))) {
        throw new HiringError(409, 'La evaluación ya está registrada y no se puede corregir')
      }
      return viewById(id, actor)
    },

    /** Quien pidió la vacante elige para contratar a un candidato ya evaluado. */
    async selectCandidate(actor: Actor, id: number, linkId: number): Promise<HiringView> {
      await chooserRow(actor, id)
      await candidatesRepo.selectForHire(id, linkId, actor.employeeId)
      return viewById(id, actor)
    },

    /** RRHH formaliza la contratación del candidato elegido, crea su ficha y cierra la vacante si se cubren todas las plazas. */
    async hireCandidate(actor: Actor, id: number, linkId: number, rawBody: unknown): Promise<HiringView> {
      requireHr(actor)
      const row = await openRow(id)
      const input = parseHireCandidate(rawBody, row.contractType)
      await candidatesRepo.hire(id, linkId, input, actor.employeeId)
      return viewById(id, actor)
    },
  }
}

export type HiringService = ReturnType<typeof createHiringService>
