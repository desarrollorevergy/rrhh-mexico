import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { findEmployeeByEmail } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import {
  canAccessComplaintsInbox,
  ComplaintError,
  generateFolio,
  normalizeFolio,
  type ComplaintStatus,
  type ComplaintSubmissionInput,
  type ComplaintType,
  type ComplaintUpdateInput,
  type DecisionStatus,
} from './rules.js'

// Buzón de Quejas y Sugerencias (módulo 10).
// Cumplimiento LFPDPPP: el envío y la consulta por folio nunca reciben ni guardan identidad, correo ni IP.

/** Lo único que devuelve la consulta pública por folio: sin descripción original ni nombres internos. */
export interface PublicComplaintView {
  folio: string
  reportType: ComplaintType
  departmentName: string | null
  status: ComplaintStatus
  resolution: string | null
  createdAt: Date
  updatedAt: Date
}

export interface ComplaintSummary {
  id: number
  folio: string
  reportType: ComplaintType
  departmentName: string | null
  preview: string
  status: ComplaintStatus
  createdAt: Date
  updatedAt: Date
}

export interface ComplaintActionView {
  id: number
  actorName: string
  status: DecisionStatus
  note: string | null
  createdAt: Date
}

export interface ComplaintDetail {
  id: number
  folio: string
  reportType: ComplaintType
  departmentId: number | null
  departmentName: string | null
  description: string
  status: ComplaintStatus
  resolution: string | null
  createdAt: Date
  updatedAt: Date
  actions: ComplaintActionView[]
}

export interface ComplaintEvent {
  folio: string
  reportType: ComplaintType
}

export type ComplaintNotifier = (event: ComplaintEvent) => void | Promise<void>

/** Punto de enganche para avisar a RRHH y Comité de Ética. Nunca registra contenido ni remitente. */
export const logComplaintNotifier: ComplaintNotifier = (event) => {
  console.log(`[buzon] nuevo registro recibido: ${event.folio} (${event.reportType})`)
}

export interface ComplaintViewer {
  name: string
  email: string
  roles: readonly Role[]
}

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof sql.RequestError && (error.number === 2601 || error.number === 2627)

function previewOf(description: string): string {
  const singleLine = description.replace(/\s+/g, ' ').trim()
  return singleLine.length <= 140 ? singleLine : `${singleLine.slice(0, 140)}…`
}

export interface ComplaintServiceOptions {
  db: DbConfig
  notifier?: ComplaintNotifier
}

export function createComplaintService(options: ComplaintServiceOptions) {
  const { db } = options
  const notifier = options.notifier ?? logComplaintNotifier

  function requireInboxAccess(roles: readonly Role[]): void {
    if (!canAccessComplaintsInbox(roles)) {
      throw new ComplaintError(403, 'Solo Recursos Humanos y el Comité de Ética tienen acceso a la bandeja privada del buzón')
    }
  }

  async function loadDetail(id: number): Promise<ComplaintDetail> {
    const pool = await getPool(db)
    const reportResult = await pool.request().input('id', sql.Int, id).query<Omit<ComplaintDetail, 'actions'>>(`
      SELECT c.id, c.folio, c.report_type AS reportType, c.department_id AS departmentId,
             d.name AS departmentName, c.description, c.status, c.resolution,
             c.created_at AS createdAt, c.updated_at AS updatedAt
      FROM complaint_reports AS c
      LEFT JOIN departments AS d ON d.id = c.department_id
      WHERE c.id = @id`)
    const report = reportResult.recordset[0]
    if (!report) throw new ComplaintError(404, 'Registro no encontrado')

    const actionsResult = await pool.request().input('id', sql.Int, id).query<ComplaintActionView>(`
      SELECT id, actor_name AS actorName, status, note, created_at AS createdAt
      FROM complaint_actions
      WHERE complaint_id = @id
      ORDER BY id`)
    return { ...report, actions: actionsResult.recordset }
  }

  return {
    /** Catálogo de departamentos activos para el formulario público anónimo. */
    async publicOptions(): Promise<{ departments: { id: number; name: string }[] }> {
      const pool = await getPool(db)
      const result = await pool
        .request()
        .query<{ id: number; name: string }>('SELECT id, name FROM departments WHERE is_active = 1 ORDER BY name')
      return { departments: result.recordset }
    },

    /** Registra un envío anónimo: no recibe usuario ni IP, genera folio aleatorio y notifica sin datos personales. */
    async submitAnonymous(input: ComplaintSubmissionInput): Promise<PublicComplaintView> {
      const pool = await getPool(db)
      let departmentName: string | null = null
      if (input.departmentId !== null) {
        const dept = await pool
          .request()
          .input('id', sql.Int, input.departmentId)
          .query<{ name: string }>('SELECT name FROM departments WHERE id = @id AND is_active = 1')
        if (!dept.recordset[0]) throw new ComplaintError(400, 'El departamento no existe')
        departmentName = dept.recordset[0].name
      }

      for (let attempt = 0; attempt < 5; attempt++) {
        const folio = generateFolio()
        try {
          const inserted = await pool
            .request()
            .input('folio', sql.NVarChar(20), folio)
            .input('reportType', sql.NVarChar(25), input.reportType)
            .input('departmentId', sql.Int, input.departmentId)
            .input('description', sql.NVarChar(4000), input.description)
            .query<{ createdAt: Date; updatedAt: Date }>(`
              INSERT INTO complaint_reports (folio, report_type, department_id, description)
              OUTPUT INSERTED.created_at AS createdAt, INSERTED.updated_at AS updatedAt
              VALUES (@folio, @reportType, @departmentId, @description)`)
          const dates = inserted.recordset[0]!
          await notifier({ folio, reportType: input.reportType })
          return {
            folio,
            reportType: input.reportType,
            departmentName,
            status: 'pendiente',
            resolution: null,
            createdAt: dates.createdAt,
            updatedAt: dates.updatedAt,
          }
        } catch (error) {
          if (isUniqueViolation(error) && attempt < 4) continue
          throw error
        }
      }
      throw new Error('No se pudo generar un folio único')
    },

    /** Consulta anónima por folio: devuelve estatus y respuesta oficial, nunca la descripción ni nombres internos. */
    async lookupByFolio(rawFolio: unknown): Promise<PublicComplaintView> {
      const folio = normalizeFolio(rawFolio)
      if (!folio) throw new ComplaintError(404, 'No se encontró ningún registro con ese folio')
      const pool = await getPool(db)
      const result = await pool.request().input('folio', sql.NVarChar(20), folio).query<PublicComplaintView>(`
        SELECT c.folio, c.report_type AS reportType, d.name AS departmentName,
               c.status, c.resolution, c.created_at AS createdAt, c.updated_at AS updatedAt
        FROM complaint_reports AS c
        LEFT JOIN departments AS d ON d.id = c.department_id
        WHERE c.folio = @folio`)
      const found = result.recordset[0]
      if (!found) throw new ComplaintError(404, 'No se encontró ningún registro con ese folio')
      return found
    },

    /** Bandeja privada: solo RRHH y Comité de Ética. */
    async list(viewer: ComplaintViewer): Promise<ComplaintSummary[]> {
      requireInboxAccess(viewer.roles)
      const pool = await getPool(db)
      const result = await pool.request().query<Omit<ComplaintSummary, 'preview'> & { description: string }>(`
        SELECT c.id, c.folio, c.report_type AS reportType, d.name AS departmentName,
               c.description, c.status, c.created_at AS createdAt, c.updated_at AS updatedAt
        FROM complaint_reports AS c
        LEFT JOIN departments AS d ON d.id = c.department_id
        ORDER BY c.created_at DESC, c.id DESC`)
      return result.recordset.map(({ description, ...rest }) => ({ ...rest, preview: previewOf(description) }))
    },

    /** Detalle completo y seguimiento interno: solo RRHH y Comité de Ética. */
    async get(viewer: ComplaintViewer, id: number): Promise<ComplaintDetail> {
      requireInboxAccess(viewer.roles)
      return loadDetail(id)
    },

    /** Cambia el estatus y documenta la solución / nota en el historial interno. */
    async updateStatus(viewer: ComplaintViewer, id: number, input: ComplaintUpdateInput): Promise<ComplaintDetail> {
      requireInboxAccess(viewer.roles)
      const actor = await findEmployeeByEmail(db, viewer.email)
      const actorName = (actor?.fullName ?? viewer.name).trim() || 'RRHH / Comité de Ética'
      const pool = await getPool(db)
      const tx = new sql.Transaction(pool)
      await tx.begin()
      try {
        const exists = await new sql.Request(tx)
          .input('id', sql.Int, id)
          .query<{ n: number }>('SELECT COUNT(*) AS n FROM complaint_reports WITH (UPDLOCK, HOLDLOCK) WHERE id = @id')
        if (!exists.recordset[0]?.n) throw new ComplaintError(404, 'Registro no encontrado')

        await new sql.Request(tx)
          .input('id', sql.Int, id)
          .input('status', sql.NVarChar(20), input.status)
          .input('resolution', sql.NVarChar(4000), input.resolution)
          .query(`
            UPDATE complaint_reports
            SET status = @status,
                resolution = CASE WHEN @resolution IS NOT NULL THEN @resolution ELSE resolution END,
                updated_at = SYSUTCDATETIME()
            WHERE id = @id`)

        await new sql.Request(tx)
          .input('complaintId', sql.Int, id)
          .input('actorId', sql.Int, actor?.id ?? null)
          .input('actorName', sql.NVarChar(200), actorName)
          .input('status', sql.NVarChar(20), input.status)
          .input('note', sql.NVarChar(4000), input.resolution)
          .query(`
            INSERT INTO complaint_actions (complaint_id, actor_id, actor_name, status, note)
            VALUES (@complaintId, @actorId, @actorName, @status, @note)`)

        await tx.commit()
      } catch (error) {
        await tx.rollback()
        throw error
      }
      return loadDetail(id)
    },
  }
}

export type ComplaintService = ReturnType<typeof createComplaintService>
