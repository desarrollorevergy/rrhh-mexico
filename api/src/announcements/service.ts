import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { findEmployeeByEmail } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import { AnnouncementError, isHr, type AnnouncementInput, type Category } from './rules.js'

// Comunicados y avisos: RRHH los publica, edita, retira y elimina; todos ven los vigentes.

export interface Announcement {
  id: number
  title: string
  category: Category
  body: string
  linkUrl: string | null
  isPinned: boolean
  visibleUntil: string | null
  isActive: boolean
  publishedAt: Date
  updatedAt: Date
}

interface Viewer {
  email: string
  roles: readonly Role[]
}

const COLUMNS = `
  id, title, category, body, link_url AS linkUrl, is_pinned AS isPinned,
  CONVERT(char(10), visible_until, 23) AS visibleUntil, is_active AS isActive,
  published_at AS publishedAt, updated_at AS updatedAt`

/** Lo que ve un colaborador: publicado y sin pasar su último día. */
const VISIBLE = '(is_active = 1 AND (visible_until IS NULL OR visible_until >= @today))'

/** Fijados primero; después, lo más reciente. */
const ORDER = 'ORDER BY is_pinned DESC, published_at DESC, id DESC'

function requireHr(roles: readonly Role[]): void {
  if (!isHr(roles)) throw new AnnouncementError(403, 'Solo RRHH publica comunicados')
}

export function createAnnouncementService(db: DbConfig) {
  async function load(id: number): Promise<Announcement> {
    const pool = await getPool(db)
    const result = await pool.request().input('id', sql.Int, id).query<Announcement>(`SELECT ${COLUMNS} FROM announcements WHERE id = @id`)
    const row = result.recordset[0]
    if (!row) throw new AnnouncementError(404, 'Comunicado no encontrado')
    return row
  }

  function write(request: sql.Request, input: AnnouncementInput): sql.Request {
    return request
      .input('title', sql.NVarChar(150), input.title)
      .input('category', sql.NVarChar(20), input.category)
      .input('body', sql.NVarChar(4000), input.body)
      .input('linkUrl', sql.NVarChar(1000), input.linkUrl)
      .input('isPinned', sql.Bit, input.isPinned)
      .input('visibleUntil', sql.Date, input.visibleUntil)
  }

  return {
    /**
     * Comunicados vigentes para cualquiera. Con `all`, RRHH ve también los retirados y los que ya
     * pasaron su último día, para gestionarlos.
     */
    async list(viewer: Viewer, options: { today: string; all: boolean }): Promise<Announcement[]> {
      const all = options.all && isHr(viewer.roles)
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('today', sql.Date, options.today)
        .query<Announcement>(`SELECT ${COLUMNS} FROM announcements ${all ? '' : `WHERE ${VISIBLE}`} ${ORDER}`)
      return result.recordset
    },

    /** Un colaborador solo abre los vigentes; RRHH, cualquiera. */
    async get(viewer: Viewer, id: number, today: string): Promise<Announcement> {
      const item = await load(id)
      const visible = item.isActive && (item.visibleUntil === null || item.visibleUntil >= today)
      if (!visible && !isHr(viewer.roles)) throw new AnnouncementError(404, 'Comunicado no encontrado')
      return item
    },

    async create(viewer: Viewer, input: AnnouncementInput): Promise<Announcement> {
      requireHr(viewer.roles)
      const actor = await findEmployeeByEmail(db, viewer.email)
      const pool = await getPool(db)
      const result = await write(pool.request(), input)
        .input('createdBy', sql.Int, actor?.id ?? null)
        .query<{ id: number }>(`
          INSERT INTO announcements (title, category, body, link_url, is_pinned, visible_until, created_by)
          OUTPUT INSERTED.id
          VALUES (@title, @category, @body, @linkUrl, @isPinned, @visibleUntil, @createdBy)`)
      return load(result.recordset[0]!.id)
    },

    async update(viewer: Viewer, id: number, input: AnnouncementInput): Promise<Announcement> {
      requireHr(viewer.roles)
      await load(id)
      const pool = await getPool(db)
      await write(pool.request(), input)
        .input('id', sql.Int, id)
        .query(`
          UPDATE announcements
          SET title = @title, category = @category, body = @body, link_url = @linkUrl,
              is_pinned = @isPinned, visible_until = @visibleUntil, updated_at = SYSUTCDATETIME()
          WHERE id = @id`)
      return load(id)
    },

    /** Retirar (deja de verse, se conserva) o volver a publicar. Publicar de nuevo no cambia la fecha. */
    async setActive(viewer: Viewer, id: number, active: boolean): Promise<Announcement> {
      requireHr(viewer.roles)
      await load(id)
      const pool = await getPool(db)
      await pool
        .request()
        .input('id', sql.Int, id)
        .input('active', sql.Bit, active)
        .query('UPDATE announcements SET is_active = @active, updated_at = SYSUTCDATETIME() WHERE id = @id')
      return load(id)
    },

    async remove(viewer: Viewer, id: number): Promise<{ outcome: 'deleted' }> {
      requireHr(viewer.roles)
      await load(id)
      const pool = await getPool(db)
      await pool.request().input('id', sql.Int, id).query('DELETE FROM announcements WHERE id = @id')
      return { outcome: 'deleted' }
    },
  }
}

export type AnnouncementService = ReturnType<typeof createAnnouncementService>
