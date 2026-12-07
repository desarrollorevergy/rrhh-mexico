import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../config/env.js'
import { closePool, getPool } from './pool.js'

// Convierte la demostración de la base LOCAL (npm run db:seed-demo) en un único script SQL para
// pegarlo y ejecutarlo en el editor de consultas de Azure (decisión del usuario, 2026-12-03:
// cargar la demo en producción sin herramientas, aceptando borrar lo que haya).
//
//   npm run db:seed-demo --prefix api      (primero, para que las fechas sean de hoy)
//   npm run db:export-demo --prefix api    → db/demo/demo-produccion.sql (ignorado por git)
//
// El script BORRA en destino empleados, fichajes, solicitudes, vacantes, bajas, buzón, perfiles,
// materiales y departamentos, e inserta los de la demo con los mismos id. Las analíticas se
// enlazan por código y se dan de alta las que falten. Los festivos se añaden si faltan. Va en una transacción: si algo
// falla no cambia nada.

/** Tablas en orden de inserción (el borrado va al revés). */
const TABLES = [
  'departments',
  'employees',
  'job_profiles',
  'approval_requests',
  'approval_actions',
  'hiring_requests',
  'talent_candidates',
  'hiring_candidates',
  'absence_requests',
  'absence_days',
  'vacation_adjustments',
  'termination_requests',
  'termination_debt_checks',
  'time_entries',
  'time_entry_changes',
  'complaint_reports',
  'complaint_actions',
  'onboarding_materials',
] as const

/** Referencias circulares de employees: se insertan vacías y se rellenan al final. */
const EMPLOYEE_DEFERRED = ['supervisor_id', 'job_profile_id']

interface Column {
  name: string
  type: string
  /** La columna apunta a projects: se enlaza por código. */
  project: boolean
}

function literal(value: unknown, column: Column, projectCodes: Map<number, string>): string {
  if (value === null || value === undefined) return 'NULL'
  if (column.project) return `(SELECT id FROM projects WHERE code = N'${projectCodes.get(value as number)}')`
  if (value instanceof Date) {
    const iso = value.toISOString()
    return column.type === 'date' ? `'${iso.slice(0, 10)}'` : `'${iso.slice(0, 23)}'`
  }
  if (typeof value === 'boolean') return value ? '1' : '0'
  if (typeof value === 'number' || typeof value === 'bigint') return String(value)
  if (Buffer.isBuffer(value)) return `0x${value.toString('hex')}`
  return `N'${String(value).replace(/'/g, "''")}'`
}

async function exportDemo(): Promise<string> {
  const config = loadConfig()
  if (!config.db || !config.devAuth || /database\.windows\.net$/i.test(config.db.server)) {
    throw new Error('Se exporta desde la base local (DEV_AUTH=true), no desde Azure.')
  }
  const pool = await getPool(config.db)

  const projectCodes = new Map(
    (await pool.request().query<{ id: number; code: string }>('SELECT id, code FROM projects')).recordset.map((p) => [p.id, p.code]),
  )
  const projectColumns = new Set(
    (
      await pool.request().query<{ col: string }>(`
        SELECT OBJECT_NAME(fk.parent_object_id) + '.' + COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS col
        FROM sys.foreign_keys AS fk
        JOIN sys.foreign_key_columns AS fkc ON fkc.constraint_object_id = fk.object_id
        WHERE fk.referenced_object_id = OBJECT_ID('projects')`)
    ).recordset.map((r) => r.col),
  )

  const lines: string[] = [
    '-- DEMOSTRACIÓN de la Plataforma RRHH (datos ficticios).',
    `-- Generado el ${new Date().toISOString().slice(0, 10)} desde la base local. BORRA los datos actuales y carga la demo.`,
    '-- Pegar entero en el editor de consultas de Azure SQL (base rrhh) y ejecutar.',
    'SET XACT_ABORT ON;',
    'SET NOCOUNT ON;',
    'BEGIN TRANSACTION;',
    '',
    '-- 1. Borrado',
    ...[...TABLES]
      .reverse()
      .flatMap((table) =>
        table === 'employees'
          ? ['UPDATE employees SET supervisor_id = NULL, job_profile_id = NULL;', 'DELETE FROM employees;']
          : table === 'job_profiles'
            ? ['UPDATE employees SET job_profile_id = NULL;', 'DELETE FROM job_profiles;']
            : [`DELETE FROM ${table};`],
      ),
    '',
  ]

  // Analíticas: en destino puede faltar alguna del catálogo local; se dan de alta las que falten.
  const projects = (
    await pool.request().query<{ code: string; name: string | null; isActive: boolean }>('SELECT code, name, is_active AS isActive FROM projects ORDER BY code')
  ).recordset
  lines.push('-- Analíticas (solo las que falten)')
  for (const p of projects) {
    const name = p.name === null ? 'NULL' : `N'${p.name.replace(/'/g, "''")}'`
    lines.push(
      `IF NOT EXISTS (SELECT 1 FROM projects WHERE code = N'${p.code}') INSERT INTO projects (code, name, is_active) VALUES (N'${p.code}', ${name}, ${p.isActive ? 1 : 0});`,
    )
  }
  lines.push('')

  const deferred: string[] = []
  let rows = 0
  for (const table of TABLES) {
    const columns = (
      await pool
        .request()
        .input('table', table)
        .query<{ name: string; type: string }>(`
          SELECT c.name, ty.name AS type FROM sys.columns AS c
          JOIN sys.types AS ty ON ty.user_type_id = c.user_type_id
          WHERE c.object_id = OBJECT_ID(@table) AND c.is_computed = 0 AND ty.name NOT IN ('timestamp', 'rowversion')
          ORDER BY c.column_id`)
    ).recordset.map((c) => ({ ...c, project: projectColumns.has(`${table}.${c.name}`) }))
    const records = (await pool.request().query<Record<string, unknown>>(`SELECT * FROM ${table} ORDER BY 1`)).recordset
    lines.push(`-- ${table} (${records.length})`)
    if (records.length === 0) continue
    const insertColumns = table === 'employees' ? columns.filter((c) => !EMPLOYEE_DEFERRED.includes(c.name)) : columns
    const hasIdentity =
      (await pool.request().input('table', table).query<{ n: number }>("SELECT COUNT(*) AS n FROM sys.identity_columns WHERE object_id = OBJECT_ID(@table)"))
        .recordset[0]!.n > 0
    if (hasIdentity) lines.push(`SET IDENTITY_INSERT ${table} ON;`)
    for (const record of records) {
      // La demo no deja jornadas abiertas: en otro día quedarían colgadas.
      if (table === 'time_entries' && record.clock_out === null && record.clock_in instanceof Date) {
        record.clock_out = new Date(record.clock_in.getTime() + 8.5 * 3600_000)
        record.updated_at = record.clock_out
      }
      const values = insertColumns.map((c) => literal(record[c.name], c, projectCodes))
      lines.push(`INSERT INTO ${table} (${insertColumns.map((c) => `[${c.name}]`).join(', ')}) VALUES (${values.join(', ')});`)
      rows++
      if (table === 'employees' && (record.supervisor_id !== null || record.job_profile_id !== null)) {
        deferred.push(
          `UPDATE employees SET supervisor_id = ${literal(record.supervisor_id, columns[0]!, projectCodes)}, job_profile_id = ${literal(record.job_profile_id, columns[0]!, projectCodes)} WHERE id = ${String(record.id)};`,
        )
      }
    }
    if (hasIdentity) lines.push(`SET IDENTITY_INSERT ${table} OFF;`)
    lines.push('')
    // Los perfiles ya existen: se enlazan responsables y perfiles de los empleados.
    if (table === 'job_profiles') lines.push('-- Responsables y perfiles de los empleados', ...deferred, '')
  }

  const holidays = (
    await pool.request().query<{ d: string; name: string }>('SELECT CONVERT(char(10), holiday_date, 23) AS d, name FROM holidays ORDER BY holiday_date')
  ).recordset
  lines.push('-- Festivos (solo los que falten)')
  for (const h of holidays) {
    lines.push(
      `IF NOT EXISTS (SELECT 1 FROM holidays WHERE holiday_date = '${h.d}') INSERT INTO holidays (holiday_date, name) VALUES ('${h.d}', N'${h.name.replace(/'/g, "''")}');`,
    )
  }
  lines.push('', 'COMMIT TRANSACTION;', "SELECT 'Demostración cargada' AS resultado, (SELECT COUNT(*) FROM employees) AS empleados, (SELECT COUNT(*) FROM time_entries) AS fichajes;", '')
  console.log(`${rows} filas exportadas.`)
  return lines.join('\n')
}

try {
  const sqlText = await exportDemo()
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '../../../db/demo/demo-produccion.sql')
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(out, sqlText, 'utf8')
  console.log(`Script listo: ${out}`)
} finally {
  await closePool()
}
