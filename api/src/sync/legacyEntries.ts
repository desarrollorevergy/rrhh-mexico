import sql from 'mssql'
import type { DbConfig } from '../config/env.js'
import { ensureEmployee } from '../db/employees.js'
import { PROJECT_CODE, TIME_ZONE } from '../db/importLegacy.js'
import { getPool } from '../db/pool.js'

// Sincronización en vivo desde la app anterior de parte de horas (Supabase). Cada vez que
// alguien ficha entrada o salida allí, una Edge Function de Supabase envía la fila de
// registros_tiempos y aquí se copia a time_entries (decisión del usuario, 2026-11-25).
//
// Reglas: las del importador (importLegacy.ts) para lo que coinciden.
// - La persona se identifica por el correo. Sin ficha se le crea una básica (ensureEmployee),
//   igual que al entrar al Parte de Horas; una ficha dada de baja no se reactiva.
// - Todo tipo de jornada pasa a «activa»; zona horaria de Ciudad de México.
// - Las analíticas que falten se añaden sin nombre si tienen forma de código real.
// - Solo se copian la entrada y la salida. Como en la app anterior, la jornada se fusiona:
//   se conserva la entrada más temprana y nunca se borra ni cambia una salida ya guardada.
// - Una jornada aprobada o con horas corregidas a mano aquí no se toca.

export interface LegacyEntry {
  email: string
  workDate: string
  projectCode: string
  perDiem: boolean
  comment: string | null
  clockIn: Date
  clockOut: Date | null
}

export type ParseResult = { ok: true; entry: LegacyEntry } | { ok: false; error: string }

const DATE = /^\d{4}-\d{2}-\d{2}$/

/** time_entries guarda segundos completos: se recorta igual aquí para comparar sin sorpresas. */
const toSeconds = (date: Date) => new Date(Math.floor(date.getTime() / 1000) * 1000)

function instant(value: unknown): Date | null | undefined {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string') return undefined
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? undefined : toSeconds(date)
}

/** Valida la fila de registros_tiempos que envía Supabase (los nombres de columna de allí). */
export function parseLegacyRecord(body: unknown): ParseResult {
  if (!body || typeof body !== 'object') return { ok: false, error: 'Cuerpo no válido' }
  const record = body as Record<string, unknown>

  const email = typeof record.titulo === 'string' ? record.titulo.trim().toLowerCase() : ''
  if (!email.includes('@') || email.length > 254) return { ok: false, error: 'Correo no válido' }

  const workDate = typeof record.fecha === 'string' ? record.fecha : ''
  if (!DATE.test(workDate) || Number.isNaN(new Date(`${workDate}T00:00:00Z`).getTime())) {
    return { ok: false, error: 'Fecha no válida' }
  }

  const clockIn = instant(record.hora_entrada)
  if (!clockIn) return { ok: false, error: 'Hora de entrada no válida' }
  const clockOut = instant(record.hora_salida)
  if (clockOut === undefined) return { ok: false, error: 'Hora de salida no válida' }
  if (clockOut && clockOut < clockIn) return { ok: false, error: 'La salida es anterior a la entrada' }

  const projectCode = typeof record.analitica === 'string' ? record.analitica.trim() : ''
  if (!projectCode || projectCode.length > 20) return { ok: false, error: 'Analítica no válida' }

  const comment = typeof record.comentario === 'string' && record.comentario.trim()
    ? record.comentario.trim().slice(0, 1000)
    : null

  return {
    ok: true,
    entry: { email, workDate, projectCode, perDiem: record.dieta === true, comment, clockIn, clockOut },
  }
}

export type SyncResult =
  /** Jornada nueva en time_entries. */
  | 'created'
  /** Se completó la salida o se adelantó la entrada. */
  | 'updated'
  /** Ya estaba igual. */
  | 'unchanged'
  /** Aprobada o con horas corregidas aquí: no se toca. */
  | 'locked'
  /** La ficha de esa persona está dada de baja. */
  | 'no_employee'
  /** La analítica no existe ni tiene forma de código válido. */
  | 'bad_project'

async function findOrCreateProject(db: DbConfig, code: string): Promise<number | undefined> {
  const pool = await getPool(db)
  const find = async () =>
    (await pool.request().input('code', sql.NVarChar(20), code)
      .query<{ id: number }>('SELECT id FROM projects WHERE code = @code')).recordset[0]?.id
  const existing = await find()
  if (existing !== undefined || !PROJECT_CODE.test(code)) return existing
  try {
    const created = await pool.request().input('code', sql.NVarChar(20), code)
      .query<{ id: number }>('INSERT INTO projects (code) OUTPUT INSERTED.id VALUES (@code)')
    return created.recordset[0]?.id
  } catch (error) {
    // 2601/2627: otra petición la creó a la vez.
    const number = (error as { number?: number }).number
    if (number !== 2601 && number !== 2627) throw error
    return find()
  }
}

/** Copia una jornada de la app anterior a time_entries, fusionándola con la que ya exista. */
export async function syncLegacyEntry(db: DbConfig, entry: LegacyEntry): Promise<SyncResult> {
  const employee = await ensureEmployee(db, { name: entry.email, email: entry.email })
  if (!employee) return 'no_employee'
  const projectId = await findOrCreateProject(db, entry.projectCode)
  if (projectId === undefined) return 'bad_project'

  const pool = await getPool(db)
  const tx = new sql.Transaction(pool)
  await tx.begin()
  try {
    // UPDLOCK + HOLDLOCK: dos envíos a la vez del mismo día no crean dos jornadas.
    const current = (await new sql.Request(tx)
      .input('employeeId', sql.Int, employee.id)
      .input('date', sql.Date, entry.workDate)
      .query<{ id: number; clock_in: Date; clock_out: Date | null; status: string; hours_edited: boolean }>(`
        SELECT id, clock_in, clock_out, status, hours_edited
        FROM time_entries WITH (UPDLOCK, HOLDLOCK)
        WHERE employee_id = @employeeId AND work_date = @date`)).recordset[0]

    let result: SyncResult
    if (!current) {
      await new sql.Request(tx)
        .input('employeeId', sql.Int, employee.id)
        .input('date', sql.Date, entry.workDate)
        .input('projectId', sql.Int, projectId)
        .input('perDiem', sql.Bit, entry.perDiem)
        .input('comment', sql.NVarChar(1000), entry.comment)
        .input('clockIn', sql.DateTime2(0), entry.clockIn)
        .input('clockOut', sql.DateTime2(0), entry.clockOut)
        .input('timeZone', sql.NVarChar(64), TIME_ZONE)
        .query(`
          INSERT INTO time_entries
            (employee_id, work_date, project_id, shift_type, per_diem, comment, clock_in, clock_out, time_zone)
          VALUES
            (@employeeId, @date, @projectId, 'activa', @perDiem, @comment, @clockIn, @clockOut, @timeZone)`)
      result = 'created'
    } else if (current.status === 'approved' || current.hours_edited) {
      result = 'locked'
    } else {
      const clockIn = entry.clockIn < current.clock_in ? entry.clockIn : current.clock_in
      // Nunca se cambia una salida ya guardada; una salida que quedaría antes de la entrada se descarta.
      let clockOut = current.clock_out ?? entry.clockOut
      if (clockOut && clockOut < clockIn) clockOut = current.clock_out
      const same = clockIn.getTime() === current.clock_in.getTime()
        && (clockOut?.getTime() ?? null) === (current.clock_out?.getTime() ?? null)
      if (same) {
        result = 'unchanged'
      } else {
        await new sql.Request(tx)
          .input('id', sql.Int, current.id)
          .input('clockIn', sql.DateTime2(0), clockIn)
          .input('clockOut', sql.DateTime2(0), clockOut)
          .query('UPDATE time_entries SET clock_in = @clockIn, clock_out = @clockOut, updated_at = SYSUTCDATETIME() WHERE id = @id')
        result = 'updated'
      }
    }
    await tx.commit()
    return result
  } catch (error) {
    await tx.rollback()
    throw error
  }
}
