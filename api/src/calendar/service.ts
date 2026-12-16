import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { findEmployeeByEmail } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import { CalendarError, isHr, type CalendarItemType, type DateRange, type EventInput } from './rules.js'

// Calendario de RRHH: fechas que registra RRHH (calendar_events) y festivos (holidays).

export interface CalendarItem {
  /** Único en la lista: «e-12» (fecha de RRHH) o «h-3» (festivo). */
  key: string
  /** Id de la fecha de RRHH, para editarla; null en los festivos (se mantienen en Configuración). */
  eventId: number | null
  date: string
  type: CalendarItemType
  title: string
  description: string | null
}

interface Viewer {
  email: string
  roles: readonly Role[]
}

function requireHr(roles: readonly Role[]): void {
  if (!isHr(roles)) throw new CalendarError(403, 'Solo RRHH mantiene el calendario')
}

const EVENT_COLUMNS = `
  CONCAT('e-', id) AS [key], id AS eventId, CONVERT(char(10), event_date, 23) AS date,
  event_type AS type, title, description`

export function createCalendarService(db: DbConfig) {
  async function loadEvent(id: number): Promise<CalendarItem> {
    const pool = await getPool(db)
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query<CalendarItem>(`SELECT ${EVENT_COLUMNS} FROM calendar_events WHERE id = @id`)
    const row = result.recordset[0]
    if (!row) throw new CalendarError(404, 'Fecha no encontrada')
    return row
  }

  return {
    /** Todo lo del rango, para cualquier empleado: fechas de RRHH y festivos, por día. */
    async list(range: DateRange): Promise<CalendarItem[]> {
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('from', sql.Date, range.from)
        .input('to', sql.Date, range.to)
        .query<CalendarItem>(`
          SELECT [key], eventId, date, type, title, description FROM (
            SELECT ${EVENT_COLUMNS}, event_date AS sortDate,
                   CASE event_type WHEN 'pago_nomina' THEN 1 WHEN 'corte_incidencias' THEN 2 ELSE 3 END AS sortType
            FROM calendar_events
            WHERE event_date BETWEEN @from AND @to
            UNION ALL
            SELECT CONCAT('h-', id), NULL, CONVERT(char(10), holiday_date, 23), 'festivo', name, NULL, holiday_date, 0
            FROM holidays
            WHERE holiday_date BETWEEN @from AND @to
          ) AS items
          ORDER BY sortDate, sortType, title`)
      return result.recordset
    },

    async create(viewer: Viewer, input: EventInput): Promise<CalendarItem> {
      requireHr(viewer.roles)
      const actor = await findEmployeeByEmail(db, viewer.email)
      const pool = await getPool(db)
      const result = await pool
        .request()
        .input('date', sql.Date, input.date)
        .input('type', sql.NVarChar(30), input.type)
        .input('title', sql.NVarChar(120), input.title)
        .input('description', sql.NVarChar(500), input.description)
        .input('createdBy', sql.Int, actor?.id ?? null)
        .query<{ id: number }>(`
          INSERT INTO calendar_events (event_date, event_type, title, description, created_by)
          OUTPUT INSERTED.id
          VALUES (@date, @type, @title, @description, @createdBy)`)
      return loadEvent(result.recordset[0]!.id)
    },

    async update(viewer: Viewer, id: number, input: EventInput): Promise<CalendarItem> {
      requireHr(viewer.roles)
      await loadEvent(id)
      const pool = await getPool(db)
      await pool
        .request()
        .input('id', sql.Int, id)
        .input('date', sql.Date, input.date)
        .input('type', sql.NVarChar(30), input.type)
        .input('title', sql.NVarChar(120), input.title)
        .input('description', sql.NVarChar(500), input.description)
        .query(`
          UPDATE calendar_events
          SET event_date = @date, event_type = @type, title = @title, description = @description,
              updated_at = SYSUTCDATETIME()
          WHERE id = @id`)
      return loadEvent(id)
    },

    async remove(viewer: Viewer, id: number): Promise<{ outcome: 'deleted' }> {
      requireHr(viewer.roles)
      await loadEvent(id)
      const pool = await getPool(db)
      await pool.request().input('id', sql.Int, id).query('DELETE FROM calendar_events WHERE id = @id')
      return { outcome: 'deleted' }
    },
  }
}

export type CalendarService = ReturnType<typeof createCalendarService>
