import sql from 'mssql'
import type { DbConfig } from '../config/env.js'
import { AUTO_NUMBER_PREFIX } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import {
  HiringError,
  type CandidateInput,
  type CandidateSource,
  type CandidateStatus,
  type ContractType,
  type EvaluationInput,
  type HireCandidateInput,
} from './rules.js'

// Banco de Talentos y candidatos de cada vacante (etapas 2 a 4). Solo acceso a datos: los permisos
// los comprueba service.ts antes de llamar aquí.

export interface CandidateSummary {
  total: number
  pending: number
  shortlisted: number
  selected: number
  hired: number
  discarded: number
  /** Con evaluación técnica registrada. */
  evaluated: number
}

/** Candidato vinculado a una vacante, con su estado en ella. */
export interface CandidateView {
  linkId: number
  candidateId: number
  fullName: string
  email: string | null
  phone: string | null
  education: string | null
  experience: string | null
  source: CandidateSource
  notes: string | null
  status: CandidateStatus
  addedByName: string
  addedAt: Date
  decidedByName: string | null
  decidedAt: Date | null
  discardReason: string | null
  evaluationScore: number | null
  evaluationComment: string | null
  evaluatedByName: string | null
  evaluatedAt: Date | null
  selectedByName: string | null
  selectedAt: Date | null
  hiredEmployeeId: number | null
  hiredEmployeeNumber: string | null
  hiredByName: string | null
  hiredAt: Date | null
}

/** Resultado de buscar en el banco. */
export interface TalentMatch {
  id: number
  fullName: string
  email: string | null
  phone: string | null
  education: string | null
}

export interface CandidateLink {
  id: number
  hiringRequestId: number
  candidateId: number
  status: CandidateStatus
  evaluatedAt: Date | null
}

const LINK_SELECT = `
  SELECT hc.id AS linkId, t.id AS candidateId, t.full_name AS fullName, t.email, t.phone, t.education,
         t.experience, t.source, t.notes, hc.status, ab.full_name AS addedByName, hc.added_at AS addedAt,
         db.full_name AS decidedByName, hc.decided_at AS decidedAt, hc.discard_reason AS discardReason,
         CAST(hc.evaluation_score AS FLOAT) AS evaluationScore, hc.evaluation_comment AS evaluationComment,
         eb.full_name AS evaluatedByName, hc.evaluated_at AS evaluatedAt,
         sb.full_name AS selectedByName, hc.selected_at AS selectedAt,
         hc.hired_employee_id AS hiredEmployeeId, he.employee_number AS hiredEmployeeNumber,
         hb.full_name AS hiredByName, hc.hired_at AS hiredAt
  FROM hiring_candidates AS hc
  JOIN talent_candidates AS t ON t.id = hc.candidate_id
  JOIN employees AS ab ON ab.id = hc.added_by
  LEFT JOIN employees AS db ON db.id = hc.decided_by
  LEFT JOIN employees AS eb ON eb.id = hc.evaluated_by
  LEFT JOIN employees AS sb ON sb.id = hc.selected_by
  LEFT JOIN employees AS he ON he.id = hc.hired_employee_id
  LEFT JOIN employees AS hb ON hb.id = hc.hired_by`

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof sql.RequestError && (error.number === 2601 || error.number === 2627)

interface VacancyLockRow {
  jobProfileId: number | null
  jobTitle: string
  departmentId: number
  projectId: number
  positions: number
  contractType: ContractType
  requestedBy: number
  requesterActive: boolean
  filledAt: Date | null
  approvalStatus: string
}

interface LinkWithTalentRow {
  id: number
  hiringRequestId: number
  candidateId: number
  status: CandidateStatus
  evaluatedAt: Date | null
  fullName: string
  personalEmail: string | null
  personalPhone: string | null
}

export function createCandidateRepository(db: DbConfig) {
  async function hasActiveEmployee(tx: sql.Transaction, candidateId: number): Promise<boolean> {
    const result = await new sql.Request(tx).input('candidateId', sql.Int, candidateId).query<{ n: number }>(`
      SELECT COUNT(*) AS n
      FROM hiring_candidates AS hc
      JOIN employees AS e ON e.id = hc.hired_employee_id
      WHERE hc.candidate_id = @candidateId AND e.is_active = 1`)
    return (result.recordset[0]?.n ?? 0) > 0
  }

  return {
    /** Cuántos candidatos tiene cada vacante y en qué estado. */
    async summaries(hiringIds: number[]): Promise<Map<number, CandidateSummary>> {
      const map = new Map<number, CandidateSummary>()
      if (hiringIds.length === 0) return map
      const pool = await getPool(db)
      // Los ids son enteros de la propia base de datos: se pueden poner en la consulta.
      const result = await pool.request().query<CandidateSummary & { hiringId: number }>(`
        SELECT hiring_request_id AS hiringId, COUNT(*) AS total,
               SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
               SUM(CASE WHEN status = 'shortlisted' THEN 1 ELSE 0 END) AS shortlisted,
               SUM(CASE WHEN status = 'selected' THEN 1 ELSE 0 END) AS selected,
               SUM(CASE WHEN status = 'hired' THEN 1 ELSE 0 END) AS hired,
               SUM(CASE WHEN status = 'discarded' THEN 1 ELSE 0 END) AS discarded,
               SUM(CASE WHEN evaluated_at IS NOT NULL THEN 1 ELSE 0 END) AS evaluated
        FROM hiring_candidates
        WHERE hiring_request_id IN (${hiringIds.map((id) => Math.trunc(id)).join(', ')})
        GROUP BY hiring_request_id`)
      for (const { hiringId, ...summary } of result.recordset) map.set(hiringId, summary)
      return map
    },

    async listFor(hiringId: number): Promise<CandidateView[]> {
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('hiringId', sql.Int, hiringId)
        .query<CandidateView>(`${LINK_SELECT} WHERE hc.hiring_request_id = @hiringId ORDER BY hc.added_at, hc.id`)
      return result.recordset
    },

    /** Busca en el banco por nombre, correo o teléfono, sin los que ya están en la vacante. */
    async search(term: string, excludeHiringId: number | null): Promise<TalentMatch[]> {
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('term', sql.NVarChar(210), `%${term.replace(/[%_[]/g, (char) => `[${char}]`)}%`)
        .input('hiringId', sql.Int, excludeHiringId)
        .query<TalentMatch>(`
          SELECT TOP 20 t.id, t.full_name AS fullName, t.email, t.phone, t.education
          FROM talent_candidates AS t
          WHERE (t.full_name LIKE @term OR t.email LIKE @term OR t.phone LIKE @term)
            AND NOT EXISTS (SELECT 1 FROM hiring_candidates AS hc WHERE hc.candidate_id = t.id AND hc.hiring_request_id = @hiringId)
          ORDER BY t.full_name`)
      return result.recordset
    },

    /** Da de alta un candidato en el banco. Si su correo ya existe, avisa para que se vincule el existente. */
    async createCandidate(input: CandidateInput, createdBy: number): Promise<number> {
      const pool = await getPool(db)
      try {
        const result = await pool
          .request()
          .input('fullName', sql.NVarChar(200), input.fullName)
          .input('email', sql.NVarChar(254), input.email)
          .input('phone', sql.NVarChar(20), input.phone)
          .input('education', sql.NVarChar(500), input.education)
          .input('experience', sql.NVarChar(1000), input.experience)
          .input('source', sql.NVarChar(20), input.source)
          .input('notes', sql.NVarChar(1000), input.notes)
          .input('createdBy', sql.Int, createdBy)
          .query<{ id: number }>(`
            INSERT INTO talent_candidates (full_name, email, phone, education, experience, source, notes, created_by)
            OUTPUT INSERTED.id
            VALUES (@fullName, @email, @phone, @education, @experience, @source, @notes, @createdBy)`)
        return result.recordset[0]!.id
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new HiringError(409, 'Ya hay un candidato con ese correo en el Banco de Talentos: búscalo y vincúlalo')
        }
        throw error
      }
    },

    async candidateExists(candidateId: number): Promise<boolean> {
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('id', sql.Int, candidateId)
        .query<{ found: number }>('SELECT COUNT(*) AS found FROM talent_candidates WHERE id = @id')
      return (result.recordset[0]?.found ?? 0) > 0
    },

    async link(hiringId: number, candidateId: number, addedBy: number): Promise<void> {
      const pool = await getPool(db)
      try {
        await pool
          .request()
          .input('hiringId', sql.Int, hiringId)
          .input('candidateId', sql.Int, candidateId)
          .input('addedBy', sql.Int, addedBy)
          .query(`
            INSERT INTO hiring_candidates (hiring_request_id, candidate_id, added_by)
            VALUES (@hiringId, @candidateId, @addedBy)`)
      } catch (error) {
        if (isUniqueViolation(error)) throw new HiringError(409, 'El candidato ya está en esta vacante')
        throw error
      }
    },

    async getLink(linkId: number): Promise<CandidateLink | null> {
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('id', sql.Int, linkId)
        .query<CandidateLink>(
          'SELECT id, hiring_request_id AS hiringRequestId, candidate_id AS candidateId, status, evaluated_at AS evaluatedAt FROM hiring_candidates WHERE id = @id',
        )
      return result.recordset[0] ?? null
    },

    /** Cambia el estado del candidato en la vacante. Volver a «sin revisar» borra la decisión. */
    async setStatus(linkId: number, status: CandidateStatus, actorId: number, reason: string | null): Promise<void> {
      const pool = await getPool(db)
      const pending = status === 'pending'
      await pool
        .request()
        .input('id', sql.Int, linkId)
        .input('status', sql.NVarChar(20), status)
        .input('actorId', sql.Int, pending ? null : actorId)
        .input('reason', sql.NVarChar(1000), status === 'discarded' ? reason : null)
        .query(`
          UPDATE hiring_candidates
          SET status = @status, decided_by = @actorId,
              decided_at = CASE WHEN @actorId IS NULL THEN NULL ELSE SYSUTCDATETIME() END,
              discard_reason = @reason,
              selected_by = CASE WHEN @status = 'discarded' THEN NULL ELSE selected_by END,
              selected_at = CASE WHEN @status = 'discarded' THEN NULL ELSE selected_at END
          WHERE id = @id`)
    },

    /** Registra la evaluación técnica. Solo si aún no la tiene: no se corrige. */
    async evaluate(linkId: number, input: EvaluationInput, actorId: number): Promise<boolean> {
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('id', sql.Int, linkId)
        .input('score', sql.Decimal(5, 2), input.score)
        .input('comment', sql.NVarChar(1000), input.comment)
        .input('actorId', sql.Int, actorId)
        .query(`
          UPDATE hiring_candidates
          SET evaluation_score = @score, evaluation_comment = @comment, evaluated_by = @actorId, evaluated_at = SYSUTCDATETIME()
          WHERE id = @id AND evaluated_at IS NULL AND status = 'shortlisted'`)
      return result.rowsAffected[0] === 1
    },

    /** Quien pidió la vacante elige a un candidato evaluado para contratar, sin exceder las plazas. */
    async selectForHire(hiringId: number, linkId: number, actorId: number): Promise<void> {
      const pool = await getPool(db)
      const tx = new sql.Transaction(pool)
      await tx.begin()
      try {
        const vacancyResult = await new sql.Request(tx).input('id', sql.Int, hiringId).query<{
          positions: number
          filledAt: Date | null
        }>('SELECT positions, filled_at AS filledAt FROM hiring_requests WITH (UPDLOCK, HOLDLOCK) WHERE id = @id')
        const vacancy = vacancyResult.recordset[0]
        if (!vacancy) throw new HiringError(404, 'Solicitud no encontrada')
        if (vacancy.filledAt) throw new HiringError(409, 'La vacante ya está cubierta')

        const linkResult = await new sql.Request(tx).input('id', sql.Int, linkId).query<CandidateLink>(
          'SELECT id, hiring_request_id AS hiringRequestId, candidate_id AS candidateId, status, evaluated_at AS evaluatedAt FROM hiring_candidates WITH (UPDLOCK, HOLDLOCK) WHERE id = @id',
        )
        const link = linkResult.recordset[0]
        if (!link || link.hiringRequestId !== hiringId) throw new HiringError(404, 'Candidato no encontrado en esta vacante')
        if (link.status === 'selected' || link.status === 'hired') {
          throw new HiringError(409, 'Este candidato ya fue elegido para contratar')
        }
        if (link.status !== 'shortlisted' || !link.evaluatedAt) {
          throw new HiringError(409, 'Solo se puede elegir para contratar a un candidato ya evaluado')
        }
        if (await hasActiveEmployee(tx, link.candidateId)) {
          throw new HiringError(409, 'Este candidato ya tiene una ficha de empleado activa')
        }

        const countResult = await new sql.Request(tx).input('hiringId', sql.Int, hiringId).query<{ taken: number }>(
          "SELECT COUNT(*) AS taken FROM hiring_candidates WHERE hiring_request_id = @hiringId AND status IN ('selected', 'hired')",
        )
        if ((countResult.recordset[0]?.taken ?? 0) >= vacancy.positions) {
          throw new HiringError(409, 'Ya hay candidatos elegidos o contratados para todas las plazas de esta vacante')
        }

        await new sql.Request(tx)
          .input('id', sql.Int, linkId)
          .input('actorId', sql.Int, actorId)
          .query("UPDATE hiring_candidates SET status = 'selected', selected_by = @actorId, selected_at = SYSUTCDATETIME() WHERE id = @id")
        await tx.commit()
      } catch (error) {
        await tx.rollback()
        throw error
      }
    },

    /** RRHH contrata al candidato elegido: crea su ficha y cierra la vacante al cubrir todas las plazas. */
    async hire(hiringId: number, linkId: number, input: HireCandidateInput, actorId: number): Promise<void> {
      const pool = await getPool(db)
      const tx = new sql.Transaction(pool)
      await tx.begin()
      try {
        const vacancyResult = await new sql.Request(tx).input('id', sql.Int, hiringId).query<VacancyLockRow>(`
          SELECT h.job_profile_id AS jobProfileId, h.job_title AS jobTitle, h.department_id AS departmentId, h.project_id AS projectId,
                 h.positions, h.contract_type AS contractType, h.requested_by AS requestedBy,
                 rb.is_active AS requesterActive, h.filled_at AS filledAt, r.status AS approvalStatus
          FROM hiring_requests AS h WITH (UPDLOCK, HOLDLOCK)
          JOIN approval_requests AS r ON r.id = h.approval_request_id
          JOIN employees AS rb ON rb.id = h.requested_by
          WHERE h.id = @id`)
        const vacancy = vacancyResult.recordset[0]
        if (!vacancy) throw new HiringError(404, 'Solicitud no encontrada')
        if (vacancy.approvalStatus !== 'approved') throw new HiringError(409, 'La vacante aún no está autorizada por Dirección')
        if (vacancy.filledAt) throw new HiringError(409, 'La vacante ya está cubierta')

        const linkResult = await new sql.Request(tx).input('id', sql.Int, linkId).query<LinkWithTalentRow>(`
          SELECT hc.id, hc.hiring_request_id AS hiringRequestId, hc.candidate_id AS candidateId,
                 hc.status, hc.evaluated_at AS evaluatedAt,
                 t.full_name AS fullName, t.email AS personalEmail, t.phone AS personalPhone
          FROM hiring_candidates AS hc WITH (UPDLOCK, HOLDLOCK)
          JOIN talent_candidates AS t ON t.id = hc.candidate_id
          WHERE hc.id = @id`)
        const link = linkResult.recordset[0]
        if (!link || link.hiringRequestId !== hiringId) throw new HiringError(404, 'Candidato no encontrado en esta vacante')
        if (link.status === 'hired') throw new HiringError(409, 'Este candidato ya fue contratado')
        if (link.status !== 'selected') throw new HiringError(409, 'Primero debe elegirlo quien pidió la vacante')
        if (await hasActiveEmployee(tx, link.candidateId)) {
          throw new HiringError(409, 'Este candidato ya tiene una ficha de empleado activa')
        }

        const countResult = await new sql.Request(tx).input('hiringId', sql.Int, hiringId).query<{ hired: number }>(
          "SELECT COUNT(*) AS hired FROM hiring_candidates WHERE hiring_request_id = @hiringId AND status = 'hired'",
        )
        const hiredCount = countResult.recordset[0]?.hired ?? 0
        if (hiredCount >= vacancy.positions) throw new HiringError(409, 'La vacante ya está cubierta')

        let employeeId: number
        try {
          const insertReq = new sql.Request(tx)
            .input('employeeNumber', sql.NVarChar(20), input.employeeNumber)
            .input('fullName', sql.NVarChar(200), link.fullName)
            .input('email', sql.NVarChar(254), input.email)
            .input('personalEmail', sql.NVarChar(254), link.personalEmail)
            .input('personalPhone', sql.NVarChar(30), link.personalPhone)
            .input('jobProfileId', sql.Int, vacancy.jobProfileId)
            .input('jobTitle', sql.NVarChar(100), vacancy.jobTitle)
            .input('departmentId', sql.Int, vacancy.departmentId)
            .input('projectId', sql.Int, vacancy.projectId)
            .input('supervisorId', sql.Int, vacancy.requesterActive ? vacancy.requestedBy : null)
            .input('hireDate', sql.Date, input.hireDate)
            .input('contractType', sql.NVarChar(20), vacancy.contractType)
            .input('contractEnd', sql.Date, vacancy.contractType === 'indefinido' ? null : input.contractEnd)
          const created = await insertReq.query<{ id: number }>(`
            DECLARE @new TABLE (id INT);
            INSERT INTO employees (
              employee_number, full_name, email, personal_email, personal_phone,
              job_profile_id, job_title, department_id, project_id, supervisor_id,
              hire_date, contract_type, contract_start, contract_end
            )
            OUTPUT INSERTED.id INTO @new
            VALUES (
              ISNULL(@employeeNumber, LEFT('TMP-' + REPLACE(CONVERT(NVARCHAR(36), NEWID()), '-', ''), 20)),
              @fullName, @email, @personalEmail, @personalPhone,
              @jobProfileId, @jobTitle, @departmentId, @projectId, @supervisorId,
              @hireDate, @contractType, @hireDate, @contractEnd
            );
            IF @employeeNumber IS NULL
              UPDATE employees SET employee_number = '${AUTO_NUMBER_PREFIX}' + CONVERT(NVARCHAR(12), id)
              WHERE id = (SELECT id FROM @new);
            SELECT id FROM @new;`)
          employeeId = created.recordset[0]!.id
        } catch (error) {
          if (isUniqueViolation(error)) {
            throw new HiringError(409, 'Ya existe un empleado con ese número o correo de empresa')
          }
          throw error
        }

        await new sql.Request(tx)
          .input('linkId', sql.Int, linkId)
          .input('employeeId', sql.Int, employeeId)
          .input('actorId', sql.Int, actorId)
          .query(`
            UPDATE hiring_candidates
            SET status = 'hired', hired_employee_id = @employeeId, hired_by = @actorId, hired_at = SYSUTCDATETIME()
            WHERE id = @linkId`)

        if (hiredCount + 1 >= vacancy.positions) {
          await new sql.Request(tx)
            .input('id', sql.Int, hiringId)
            .query('UPDATE hiring_requests SET filled_at = SYSUTCDATETIME() WHERE id = @id')
        }

        await tx.commit()
      } catch (error) {
        await tx.rollback()
        throw error
      }
    },

    async setFormUrl(hiringId: number, url: string | null): Promise<void> {
      const pool = await getPool(db)
      await pool
        .request()
        .input('id', sql.Int, hiringId)
        .input('url', sql.NVarChar(500), url)
        .query('UPDATE hiring_requests SET evaluation_form_url = @url WHERE id = @id')
    },

    /** Desvincula de la vacante; el candidato sigue en el banco. */
    async unlink(linkId: number): Promise<void> {
      const pool = await getPool(db)
      await pool.request().input('id', sql.Int, linkId).query('DELETE FROM hiring_candidates WHERE id = @id')
    },
  }
}

export type CandidateRepository = ReturnType<typeof createCandidateRepository>
