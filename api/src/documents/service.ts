import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { findEmployeeByEmail } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import { DocumentError, isHr, type DocumentInput, type DocumentType } from './rules.js'

// Formatos y políticas: RRHH los publica, edita y elimina; todos los consultan.

export interface HrDocument {
  id: number
  type: DocumentType
  title: string
  description: string | null
  url: string
  updatedAt: Date
}

interface Viewer {
  email: string
  roles: readonly Role[]
}

const COLUMNS = 'id, doc_type AS type, title, description, url, updated_at AS updatedAt'

function requireHr(roles: readonly Role[]): void {
  if (!isHr(roles)) throw new DocumentError(403, 'Solo RRHH publica formatos y políticas')
}

export function createDocumentService(db: DbConfig) {
  async function load(id: number): Promise<HrDocument> {
    const pool = await getPool(db)
    const result = await pool.request().input('id', sql.Int, id).query<HrDocument>(`SELECT ${COLUMNS} FROM hr_documents WHERE id = @id`)
    const row = result.recordset[0]
    if (!row) throw new DocumentError(404, 'Documento no encontrado')
    return row
  }

  function write(request: sql.Request, input: DocumentInput): sql.Request {
    return request
      .input('type', sql.NVarChar(20), input.type)
      .input('title', sql.NVarChar(150), input.title)
      .input('description', sql.NVarChar(500), input.description)
      .input('url', sql.NVarChar(1000), input.url)
  }

  return {
    /** Todos los documentos, por tipo y título. */
    async list(): Promise<HrDocument[]> {
      const pool = await getPool(db)
      const result = await pool.request().query<HrDocument>(`SELECT ${COLUMNS} FROM hr_documents ORDER BY doc_type, title, id`)
      return result.recordset
    },

    async create(viewer: Viewer, input: DocumentInput): Promise<HrDocument> {
      requireHr(viewer.roles)
      const actor = await findEmployeeByEmail(db, viewer.email)
      const pool = await getPool(db)
      const result = await write(pool.request(), input)
        .input('createdBy', sql.Int, actor?.id ?? null)
        .query<{ id: number }>(`
          INSERT INTO hr_documents (doc_type, title, description, url, created_by)
          OUTPUT INSERTED.id
          VALUES (@type, @title, @description, @url, @createdBy)`)
      return load(result.recordset[0]!.id)
    },

    async update(viewer: Viewer, id: number, input: DocumentInput): Promise<HrDocument> {
      requireHr(viewer.roles)
      await load(id)
      const pool = await getPool(db)
      await write(pool.request(), input)
        .input('id', sql.Int, id)
        .query(`
          UPDATE hr_documents
          SET doc_type = @type, title = @title, description = @description, url = @url, updated_at = SYSUTCDATETIME()
          WHERE id = @id`)
      return load(id)
    },

    async remove(viewer: Viewer, id: number): Promise<{ outcome: 'deleted' }> {
      requireHr(viewer.roles)
      await load(id)
      const pool = await getPool(db)
      await pool.request().input('id', sql.Int, id).query('DELETE FROM hr_documents WHERE id = @id')
      return { outcome: 'deleted' }
    },
  }
}

export type DocumentService = ReturnType<typeof createDocumentService>
