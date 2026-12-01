import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import sql from 'mssql'
import { loadConfig, type DbConfig } from '../config/env.js'
import { AUTO_NUMBER_PREFIX } from './employees.js'
import { insertPlannedEntry, parseCsv, PROJECT_CODE, toPlannedEntry, type PlannedEntry } from './importLegacy.js'
import { closePool, getPool } from './pool.js'

// Sustituye TODAS las jornadas del Parte de Horas por las de un CSV exportado de Supabase
// (registros_tiempos). Pedido por el usuario el 2026-11-25.
//
// Por defecto SIMULA: lo hace todo en una transacción y la deshace. Con --apply guarda.
//
// Qué borra (todo junto, en la misma transacción):
// - time_entries: todas las jornadas.
// - time_entry_changes: el historial de correcciones de esas jornadas (depende de ellas).
// - Las solicitudes de aprobación de semanas del Parte de Horas (timesheet_week) y sus
//   decisiones: describen jornadas que ya no existen. No toca vacaciones, bajas ni contratación.
//
// Qué carga: cada fila del CSV con las reglas del importador (importLegacy.ts): tipo «activa»,
// zona de Ciudad de México, estado, motivo de rechazo, quién validó y corrección enviada.
// - La persona se busca por correo. Si no tiene ficha se le crea una básica (AUTO-<id>), igual
//   que al entrar al Parte de Horas o al llegar un fichaje de la app anterior.
// - Las analíticas que falten se añaden sin nombre si tienen forma de código; si no, la fila
//   queda fuera y se cuenta en el informe.

const TIMESHEET_REQUEST_TYPE = 'timesheet_week'

export interface ReloadReport {
  deletedEntries: number
  deletedChanges: number
  deletedApprovalRequests: number
  deletedApprovalActions: number
  employeesCreated: number
  projectsCreated: string[]
  entriesCreated: number
  /** Filas con una analítica que no existe ni tiene forma de código válido. */
  entriesWithBadProject: number
}

/** Borra todas las jornadas y carga las del plan, en una transacción. Sin `apply`, la deshace. */
export async function reloadTimeEntries(db: DbConfig, entries: PlannedEntry[], apply: boolean): Promise<ReloadReport> {
  const pool = await getPool(db)
  const tx = new sql.Transaction(pool)
  await tx.begin()
  const request = () => new sql.Request(tx)

  try {
    const report: ReloadReport = {
      deletedEntries: 0,
      deletedChanges: 0,
      deletedApprovalRequests: 0,
      deletedApprovalActions: 0,
      employeesCreated: 0,
      projectsCreated: [],
      entriesCreated: 0,
      entriesWithBadProject: 0,
    }

    // 1. Borrado, de las tablas que dependen a las principales.
    report.deletedChanges = (await request().query('DELETE FROM time_entry_changes')).rowsAffected[0] ?? 0
    report.deletedApprovalActions = (await request().input('type', sql.NVarChar(50), TIMESHEET_REQUEST_TYPE).query(`
      DELETE a FROM approval_actions a
      JOIN approval_requests r ON r.id = a.request_id
      WHERE r.request_type = @type`)).rowsAffected[0] ?? 0
    report.deletedApprovalRequests = (await request().input('type', sql.NVarChar(50), TIMESHEET_REQUEST_TYPE)
      .query('DELETE FROM approval_requests WHERE request_type = @type')).rowsAffected[0] ?? 0
    report.deletedEntries = (await request().query('DELETE FROM time_entries')).rowsAffected[0] ?? 0

    // 2. Empleados por correo (también los dados de baja: sus jornadas antiguas siguen siendo suyas).
    const employeeIds = new Map<string, number>()
    for (const row of (await request().query<{ id: number; email: string }>('SELECT id, email FROM employees WHERE email IS NOT NULL')).recordset) {
      employeeIds.set(row.email.toLowerCase(), row.id)
    }
    for (const email of new Set(entries.map((entry) => entry.email))) {
      if (employeeIds.has(email)) continue
      // Ficha básica como la de ensureEmployee: número temporal y enseguida AUTO-<id>.
      const created = await request()
        .input('email', sql.NVarChar(254), email)
        .query<{ id: number }>(`
          DECLARE @new TABLE (id INT);
          INSERT INTO employees (employee_number, full_name, email)
          OUTPUT INSERTED.id INTO @new
          VALUES (LEFT('TMP-' + REPLACE(CONVERT(NVARCHAR(36), NEWID()), '-', ''), 20), @email, @email);
          UPDATE employees SET employee_number = '${AUTO_NUMBER_PREFIX}' + CONVERT(NVARCHAR(12), id)
          WHERE id = (SELECT id FROM @new);
          SELECT id FROM @new;`)
      employeeIds.set(email, created.recordset[0]!.id)
      report.employeesCreated++
    }

    // 3. Analíticas: las que falten se añaden sin nombre.
    const projects = new Map<string, number>()
    for (const row of (await request().query<{ id: number; code: string }>('SELECT id, code FROM projects')).recordset) {
      projects.set(row.code, row.id)
    }
    for (const code of new Set(entries.map((entry) => entry.projectCode))) {
      if (projects.has(code) || !PROJECT_CODE.test(code)) continue
      const created = await request()
        .input('code', sql.NVarChar(20), code)
        .query<{ id: number }>('INSERT INTO projects (code) OUTPUT INSERTED.id VALUES (@code)')
      projects.set(code, created.recordset[0]!.id)
      report.projectsCreated.push(code)
    }

    // 4. Jornadas. Quien validó, si tiene ficha; si no (por ejemplo una cuenta de pruebas), queda vacío.
    for (const entry of entries) {
      const projectId = projects.get(entry.projectCode)
      if (projectId === undefined) {
        report.entriesWithBadProject++
        continue
      }
      const reviewerId = entry.reviewedByEmail ? (employeeIds.get(entry.reviewedByEmail) ?? null) : null
      await insertPlannedEntry(tx, entry, { employeeId: employeeIds.get(entry.email)!, projectId, reviewerId })
      report.entriesCreated++
    }

    if (apply) await tx.commit()
    else await tx.rollback()
    return report
  } catch (error) {
    await tx.rollback()
    throw error
  }
}

/** Lee el CSV y lo convierte en jornadas. Falla si hay dos filas de la misma persona y día. */
export function planReload(csvText: string): PlannedEntry[] {
  const entries = parseCsv(csvText).map(toPlannedEntry)
  const seen = new Set<string>()
  for (const entry of entries) {
    if (!entry.email.includes('@')) throw new Error(`Fila con correo no válido (jornada ${entry.workDate})`)
    const key = `${entry.email}|${entry.workDate}`
    if (seen.has(key)) throw new Error(`Dos jornadas de la misma persona el ${entry.workDate}`)
    seen.add(key)
  }
  return entries
}

// Ejecución directa:
//   npm run db:reload-time-entries -- --file <csv> [--apply]
//   npx tsx --env-file=.env.produccion src/db/reloadTimeEntries.ts --file <csv> [--apply]
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const apply = args.includes('--apply')
  const fileArg = args.indexOf('--file')
  if (fileArg < 0 || !args[fileArg + 1]) {
    console.error('Falta --file <ruta del CSV de registros_tiempos>')
    process.exit(1)
  }
  const file = path.resolve(args[fileArg + 1]!)

  const { db } = loadConfig()
  if (!db) {
    console.error('No hay base de datos configurada (falta DB_SERVER).')
    process.exit(1)
  }

  const entries = planReload(readFileSync(file, 'utf8'))
  // El informe solo lleva recuentos: sin nombres ni correos.
  console.log(`Destino: ${db.server} · base ${db.database}`)
  console.log(`Modo: ${apply ? 'APLICAR (se BORRAN las jornadas actuales y se cargan las del archivo)' : 'SIMULACIÓN (no se guarda nada; usa --apply para guardar)'}`)
  console.log(`Archivo: ${entries.length} jornadas de ${new Set(entries.map((entry) => entry.email)).size} personas`)
  try {
    const report = await reloadTimeEntries(db, entries, apply)
    console.log(`Borrado: ${report.deletedEntries} jornadas, ${report.deletedChanges} correcciones, ${report.deletedApprovalRequests} solicitudes de semana (${report.deletedApprovalActions} decisiones)`)
    console.log(`Fichas básicas creadas: ${report.employeesCreated}`)
    console.log(`Analíticas añadidas al catálogo: ${report.projectsCreated.join(', ') || 'ninguna'}`)
    console.log(`Jornadas cargadas: ${report.entriesCreated} · fuera por analítica no válida: ${report.entriesWithBadProject}`)
    console.log(apply ? 'Hecho.' : 'Simulación terminada: la base de datos no ha cambiado.')
  } finally {
    await closePool()
  }
}
