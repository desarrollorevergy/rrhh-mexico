import sql from 'mssql'
import type { DbConfig } from '../config/env.js'
import { getPool } from '../db/pool.js'
import { HiringError, type CandidateInput, type CandidateSource, type CandidateStatus, type EvaluationInput } from './rules.js'

// Banco de Talentos y candidatos de cada vacante (etapa 2). Solo acceso a datos: los permisos los
// comprueba service.ts antes de llamar aquí.

export interface CandidateSummary {
  total: number
  pending: number
  shortlisted: number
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
  status: CandidateStatus
  evaluatedAt: Date | null
}

const LINK_SELECT = `
  SELECT hc.id AS linkId, t.id AS candidateId, t.full_name AS fullName, t.email, t.phone, t.education,
         t.experience, t.source, t.notes, hc.status, ab.full_name AS addedByName, hc.added_at AS addedAt,
         db.full_name AS decidedByName, hc.decided_at AS decidedAt, hc.discard_reason AS discardReason,
         CAST(hc.evaluation_score AS FLOAT) AS evaluationScore, hc.evaluation_comment AS evaluationComment,
         eb.full_name AS evaluatedByName, hc.evaluated_at AS evaluatedAt
  FROM hiring_candidates AS hc
  JOIN talent_candidates AS t ON t.id = hc.candidate_id
  JOIN employees AS ab ON ab.id = hc.added_by
  LEFT JOIN employees AS db ON db.id = hc.decided_by
  LEFT JOIN employees AS eb ON eb.id = hc.evaluated_by`

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof sql.RequestError && (error.number === 2601 || error.number === 2627)

export function createCandidateRepository(db: DbConfig) {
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
        .query<CandidateLink>('SELECT id, hiring_request_id AS hiringRequestId, status, evaluated_at AS evaluatedAt FROM hiring_candidates WHERE id = @id')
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
              discard_reason = @reason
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
