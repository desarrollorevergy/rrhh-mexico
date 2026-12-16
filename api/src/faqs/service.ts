import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { findEmployeeByEmail } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import { FaqError, isHr, type FaqInput } from './rules.js'

// Preguntas frecuentes: RRHH las publica, edita y elimina; todos las consultan.

export interface Faq {
  id: number
  question: string
  answer: string
  updatedAt: Date
}

interface Viewer {
  email: string
  roles: readonly Role[]
}

const COLUMNS = 'id, question, answer, updated_at AS updatedAt'

function requireHr(roles: readonly Role[]): void {
  if (!isHr(roles)) throw new FaqError(403, 'Solo RRHH publica preguntas frecuentes')
}

export function createFaqService(db: DbConfig) {
  async function load(id: number): Promise<Faq> {
    const pool = await getPool(db)
    const result = await pool.request().input('id', sql.Int, id).query<Faq>(`SELECT ${COLUMNS} FROM faqs WHERE id = @id`)
    const row = result.recordset[0]
    if (!row) throw new FaqError(404, 'Pregunta no encontrada')
    return row
  }

  return {
    /** En el orden en que se publicaron. */
    async list(): Promise<Faq[]> {
      const pool = await getPool(db)
      const result = await pool.request().query<Faq>(`SELECT ${COLUMNS} FROM faqs ORDER BY id`)
      return result.recordset
    },

    async create(viewer: Viewer, input: FaqInput): Promise<Faq> {
      requireHr(viewer.roles)
      const actor = await findEmployeeByEmail(db, viewer.email)
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('question', sql.NVarChar(300), input.question)
        .input('answer', sql.NVarChar(4000), input.answer)
        .input('createdBy', sql.Int, actor?.id ?? null)
        .query<{ id: number }>('INSERT INTO faqs (question, answer, created_by) OUTPUT INSERTED.id VALUES (@question, @answer, @createdBy)')
      return load(result.recordset[0]!.id)
    },

    async update(viewer: Viewer, id: number, input: FaqInput): Promise<Faq> {
      requireHr(viewer.roles)
      await load(id)
      const pool = await getPool(db)
      await pool
        .request()
        .input('id', sql.Int, id)
        .input('question', sql.NVarChar(300), input.question)
        .input('answer', sql.NVarChar(4000), input.answer)
        .query('UPDATE faqs SET question = @question, answer = @answer, updated_at = SYSUTCDATETIME() WHERE id = @id')
      return load(id)
    },

    async remove(viewer: Viewer, id: number): Promise<{ outcome: 'deleted' }> {
      requireHr(viewer.roles)
      await load(id)
      const pool = await getPool(db)
      await pool.request().input('id', sql.Int, id).query('DELETE FROM faqs WHERE id = @id')
      return { outcome: 'deleted' }
    },
  }
}

export type FaqService = ReturnType<typeof createFaqService>
