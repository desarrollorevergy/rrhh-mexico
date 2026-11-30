import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { AUTO_NUMBER_PREFIX } from './employees.js'
import { PROJECT_CODE, TIME_ZONE, type PlannedEntry } from './importLegacy.js'
import { planReload } from './reloadTimeEntries.js'

// Versión en un solo archivo .sql de reloadTimeEntries.ts, para ejecutarla en el Editor de
// consultas del portal de Azure sin conectarse desde este equipo. Mismas reglas y mismo borrado.
//
// El archivo generado lleva los datos del CSV (correos, comentarios): se guarda en data/,
// que está en .gitignore. Termina en ROLLBACK (simulación); para guardar se cambia por COMMIT.
//
//   npm run db:reload-time-entries-sql -- --file <csv> [--out <archivo.sql>]

const TIMESHEET_REQUEST_TYPE = 'timesheet_week'
/** Filas por INSERT ... VALUES (SQL Server admite hasta 1000). */
const CHUNK = 500

// Los saltos de línea van como NCHAR(10) y no dentro del literal: al copiar y pegar el archivo
// en Windows cada salto se convierte en dos caracteres (\r\n) y el texto ya no cabe en su columna.
const text = (value: string | null) =>
  value === null
    ? 'NULL'
    : `N'${value.replace(/\r\n?/g, '\n').replace(/'/g, "''").replace(/\n/g, "' + NCHAR(10) + N'")}'`
const instant = (value: Date | null) => (value === null ? 'NULL' : `'${value.toISOString().slice(0, 19)}'`)
const bit = (value: boolean) => (value ? '1' : '0')

function valuesRow(entry: PlannedEntry): string {
  return `(${[
    text(entry.email),
    `'${entry.workDate}'`,
    text(entry.projectCode),
    bit(entry.perDiem),
    text(entry.comment),
    instant(entry.clockIn),
    instant(entry.clockOut),
    text(entry.status),
    text(entry.status === 'rejected' ? entry.rejectReason : null),
    text(entry.reviewedByEmail),
    instant(entry.reviewedAt),
    bit(entry.hoursEdited),
    instant(entry.correctionSentAt),
    text(entry.correctionNote),
    instant(entry.createdAt ?? entry.clockIn),
  ].join(', ')})`
}

/** Script T-SQL que borra todas las jornadas y carga las del plan, en una transacción. */
export function buildReloadSql(entries: PlannedEntry[], source: string): string {
  const people = new Set(entries.map((entry) => entry.email)).size
  const validCodes = [...new Set(entries.map((entry) => entry.projectCode))].filter((code) => PROJECT_CODE.test(code))

  const inserts: string[] = []
  for (let i = 0; i < entries.length; i += CHUNK) {
    inserts.push(`INSERT INTO @data VALUES\n${entries.slice(i, i + CHUNK).map(valuesRow).join(',\n')};`)
  }

  return `-- Sustituye TODAS las jornadas del Parte de Horas por las del archivo ${source}
-- (${entries.length} jornadas de ${people} personas). Generado con api/src/db/reloadTimeEntriesSql.ts.
--
-- Borra: time_entries, time_entry_changes y las solicitudes de aprobación de semanas
-- (timesheet_week) con sus decisiones. No toca vacaciones, bajas ni contratación.
-- Carga: cada jornada con tipo «activa» y zona ${TIME_ZONE}. Una persona sin ficha recibe una
-- ficha básica (${AUTO_NUMBER_PREFIX}<id>). Las analíticas que falten se añaden sin nombre.
--
-- CÓMO USARLO: ejecútalo entero. Termina en ROLLBACK, así que la primera vez solo SIMULA y
-- muestra el informe. Si los números cuadran, cambia la última línea por COMMIT TRANSACTION
-- y vuelve a ejecutarlo entero.

SET NOCOUNT ON;
SET XACT_ABORT ON; -- cualquier error deshace todo

DECLARE @data TABLE (
    email              NVARCHAR(254)  NOT NULL,
    work_date          DATE           NOT NULL,
    project_code       NVARCHAR(20)   NOT NULL,
    per_diem           BIT            NOT NULL,
    -- Textos sin límite aquí; al insertar en time_entries se recortan a 1000 caracteres
    comment            NVARCHAR(MAX)  NULL,
    clock_in           DATETIME2(0)   NOT NULL,
    clock_out          DATETIME2(0)   NULL,
    status             NVARCHAR(10)   NOT NULL,
    reject_reason      NVARCHAR(MAX)  NULL,
    reviewed_by_email  NVARCHAR(254)  NULL,
    reviewed_at        DATETIME2(0)   NULL,
    hours_edited       BIT            NOT NULL,
    correction_sent_at DATETIME2(0)   NULL,
    correction_note    NVARCHAR(MAX)  NULL,
    created_at         DATETIME2(0)   NOT NULL
);

${inserts.join('\n\n')}

DECLARE @report TABLE (paso NVARCHAR(100), filas INT);

BEGIN TRANSACTION;

-- 1. Borrado, de las tablas que dependen a las principales
DELETE FROM time_entry_changes;
INSERT INTO @report VALUES (N'Correcciones borradas', @@ROWCOUNT);

DELETE a FROM approval_actions a
JOIN approval_requests r ON r.id = a.request_id
WHERE r.request_type = N'${TIMESHEET_REQUEST_TYPE}';
INSERT INTO @report VALUES (N'Decisiones de semana borradas', @@ROWCOUNT);

DELETE FROM approval_requests WHERE request_type = N'${TIMESHEET_REQUEST_TYPE}';
INSERT INTO @report VALUES (N'Solicitudes de semana borradas', @@ROWCOUNT);

DELETE FROM time_entries;
INSERT INTO @report VALUES (N'Jornadas borradas', @@ROWCOUNT);

-- 2. Fichas básicas para quien no tenga (número temporal y enseguida ${AUTO_NUMBER_PREFIX}<id>)
DECLARE @new TABLE (id INT);
INSERT INTO employees (employee_number, full_name, email)
OUTPUT INSERTED.id INTO @new
SELECT LEFT('TMP-' + REPLACE(CONVERT(NVARCHAR(36), NEWID()), '-', ''), 20), d.email, d.email
FROM (SELECT DISTINCT email FROM @data) AS d
WHERE NOT EXISTS (SELECT 1 FROM employees e WHERE e.email = d.email);
INSERT INTO @report VALUES (N'Fichas básicas creadas', @@ROWCOUNT);
UPDATE employees SET employee_number = N'${AUTO_NUMBER_PREFIX}' + CONVERT(NVARCHAR(12), id)
WHERE id IN (SELECT id FROM @new);

-- 3. Analíticas que falten (solo las que tienen forma de código)
${validCodes.length === 0 ? 'INSERT INTO @report VALUES (N\'Analíticas añadidas\', 0);' : `INSERT INTO projects (code)
SELECT v.code FROM (VALUES ${validCodes.map((code) => `(${text(code)})`).join(', ')}) AS v(code)
WHERE NOT EXISTS (SELECT 1 FROM projects p WHERE p.code = v.code);
INSERT INTO @report VALUES (N'Analíticas añadidas', @@ROWCOUNT);`}

-- 4. Jornadas
INSERT INTO time_entries
    (employee_id, work_date, project_id, shift_type, per_diem, comment, clock_in, clock_out, time_zone,
     status, reject_reason, reviewed_by, reviewed_at, hours_edited, correction_sent_at, correction_note,
     created_at, updated_at)
SELECT e.id, d.work_date, p.id, 'activa', d.per_diem, LEFT(d.comment, 1000), d.clock_in, d.clock_out, N'${TIME_ZONE}',
       d.status, LEFT(d.reject_reason, 1000), r.id, d.reviewed_at, d.hours_edited, d.correction_sent_at,
       LEFT(d.correction_note, 1000),
       d.created_at, SYSUTCDATETIME()
FROM @data d
JOIN employees e ON e.email = d.email
JOIN projects p ON p.code = d.project_code
LEFT JOIN employees r ON r.email = d.reviewed_by_email;
INSERT INTO @report VALUES (N'Jornadas cargadas', @@ROWCOUNT);

INSERT INTO @report
SELECT N'Jornadas fuera por analítica no válida', COUNT(*)
FROM @data d WHERE NOT EXISTS (SELECT 1 FROM projects p WHERE p.code = d.project_code);

SELECT paso, filas FROM @report;

-- Simulación: deshace todo. Para GUARDAR, cambia la línea de abajo por: COMMIT TRANSACTION;
ROLLBACK TRANSACTION;
`
}

// Ejecución directa
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const fileArg = args.indexOf('--file')
  if (fileArg < 0 || !args[fileArg + 1]) {
    console.error('Falta --file <ruta del CSV de registros_tiempos>')
    process.exit(1)
  }
  const file = path.resolve(args[fileArg + 1]!)
  const outArg = args.indexOf('--out')
  const out = outArg >= 0 && args[outArg + 1]
    ? path.resolve(args[outArg + 1]!)
    : path.resolve(import.meta.dirname, '../../../data/recarga_jornadas.sql')

  const entries = planReload(readFileSync(file, 'utf8'))
  writeFileSync(out, buildReloadSql(entries, path.basename(file)), 'utf8')
  console.log(`Script generado: ${out}`)
  console.log(`${entries.length} jornadas de ${new Set(entries.map((entry) => entry.email)).size} personas`)
}
