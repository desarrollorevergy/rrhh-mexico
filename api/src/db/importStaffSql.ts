import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { loadConfig } from '../config/env.js'
import { deleteAllDataSql } from './dataTables.js'
import { closePool, getPool } from './pool.js'
import { planStaff, readExcelCsv, type StaffMember, type StaffPlan } from './staffImport.js'

// Genera el script SQL que deja la base con el personal real (decisión del usuario, 2026-12-08):
//
//   npm run db:import-staff-sql                  → data/carga_personal.sql y data/carga_personal_informe.txt
//   npm run db:import-staff-sql -- --probar      → además lo ejecuta contra la base LOCAL (termina en ROLLBACK)
//
// El script BORRA todos los datos (empleados, fichajes, solicitudes, vacantes, bajas, buzón, perfiles,
// materiales y departamentos; se conservan analíticas y festivos) y carga el personal activo con su
// supervisor. Va en una transacción y termina en ROLLBACK: se ejecuta una vez en el editor de consultas
// de Azure para ver el informe y, para guardar, se cambia la última línea por COMMIT TRANSACTION;.
// Los dos archivos llevan datos personales: se quedan en data/ (ignorado por git).

const COLUMNS: [string, (member: StaffMember) => string][] = [
  ['employee_number', (m) => text(m.employeeNumber)],
  ['full_name', (m) => text(m.fullName)],
  ['email', (m) => text(m.email)],
  ['department_id', (m) => (m.department ? `(SELECT id FROM departments WHERE name = ${text(m.department)})` : 'NULL')],
  ['project_id', (m) => (m.projectCode ? `(SELECT id FROM projects WHERE code = ${text(m.projectCode)})` : 'NULL')],
  ['job_title', (m) => text(m.jobTitle)],
  ['is_active', () => '1'],
  ['hire_date', (m) => text(m.hireDate)],
  ['rfc', (m) => text(m.rfc)],
  ['nss', (m) => text(m.nss)],
  ['curp', (m) => text(m.curp)],
  ['personal_email', (m) => text(m.personalEmail)],
  ['personal_phone', (m) => text(m.personalPhone)],
  ['work_phone', (m) => text(m.workPhone)],
  ['marital_status', (m) => text(m.maritalStatus)],
  ['emergency_contact_name', (m) => text(m.emergencyContactName)],
  ['emergency_contact_phone', (m) => text(m.emergencyContactPhone)],
  ['blood_type', (m) => text(m.bloodType)],
  ['home_address', (m) => text(m.homeAddress)],
  ['size_pants', (m) => text(m.sizePants)],
  ['size_tshirt', (m) => text(m.sizeTshirt)],
  ['size_shoes', (m) => text(m.sizeShoes)],
  ['size_jacket', (m) => text(m.sizeJacket)],
  ['size_shirt', (m) => text(m.sizeShirt)],
  ['contract_type', (m) => text(m.contractType)],
  ['contract_start', (m) => text(m.contractStart)],
  ['contract_end', (m) => text(m.contractEnd)],
  ['criminal_record_letter', (m) => (m.criminalRecordLetter ? '1' : '0')],
]

function text(value: string | null): string {
  return value === null ? 'NULL' : `N'${value.replace(/'/g, "''")}'`
}

/** Número con el que se cruza cada persona dentro del script (los que no traen número llevan uno provisional). */
const keyOf = (plan: StaffPlan, index: number): string => plan.members[index]!.employeeNumber ?? `TMP-${index + 1}`

export function buildStaffSql(plan: StaffPlan, generatedOn: string): string {
  const lines = [
    '-- CARGA DEL PERSONAL REAL de Revergy México (datos personales: no compartir este archivo).',
    `-- Generado el ${generatedOn} desde el CSV de RRHH y el listado de autorizaciones.`,
    '-- BORRA todos los datos (empleados, fichajes, solicitudes, vacantes, bajas, buzón, perfiles,',
    '-- materiales y departamentos; se conservan analíticas y festivos) y carga el personal activo.',
    '-- Termina en ROLLBACK: ejecútalo una vez para ver el informe y, para guardar, cambia la última',
    '-- línea por COMMIT TRANSACTION;',
    'SET XACT_ABORT ON;',
    'SET NOCOUNT ON;',
    'BEGIN TRANSACTION;',
    '',
    '-- 1. Borrado',
    ...deleteAllDataSql(),
    '',
    '-- 2. Departamentos',
    ...plan.departments.map((name) => `INSERT INTO departments (name) VALUES (${text(name)});`),
    '',
    '-- 3. Analíticas (solo las que falten)',
    ...plan.projects.map(
      (p) => `IF NOT EXISTS (SELECT 1 FROM projects WHERE code = ${text(p.code)}) INSERT INTO projects (code, name) VALUES (${text(p.code)}, ${text(p.name)});`,
    ),
    '',
    '-- 4. Empleados',
  ]
  const names = COLUMNS.map(([name]) => name).join(', ')
  plan.members.forEach((member, index) => {
    const values = COLUMNS.map(([name, value]) => (name === 'employee_number' ? text(keyOf(plan, index)) : value(member)))
    lines.push(`INSERT INTO employees (${names}) VALUES (${values.join(', ')});`)
  })
  lines.push('', '-- 5. Supervisores (Autorizador 1 del listado)')
  plan.members.forEach((member, index) => {
    if (member.supervisorIndex === null) return
    lines.push(
      `UPDATE employees SET supervisor_id = (SELECT id FROM employees WHERE employee_number = ${text(keyOf(plan, member.supervisorIndex))}) WHERE employee_number = ${text(keyOf(plan, index))};`,
    )
  })
  lines.push(
    '',
    '-- 6. Número provisional para quien no lo trae',
    "UPDATE employees SET employee_number = CONCAT('AUTO-', id) WHERE employee_number LIKE 'TMP-%';",
    '',
    '-- Informe',
    `SELECT
    (SELECT COUNT(*) FROM employees) AS empleados,
    (SELECT COUNT(*) FROM employees WHERE supervisor_id IS NOT NULL) AS con_supervisor,
    (SELECT COUNT(DISTINCT supervisor_id) FROM employees) AS supervisores,
    (SELECT COUNT(*) FROM employees WHERE email IS NULL) AS sin_correo,
    (SELECT COUNT(*) FROM employees WHERE hire_date IS NULL) AS sin_alta_imss,
    (SELECT COUNT(*) FROM departments) AS departamentos,
    (SELECT COUNT(*) FROM projects) AS analiticas,
    (SELECT COUNT(*) FROM time_entries) AS fichajes;`,
    '',
    '-- Para guardar: cambia la línea siguiente por  COMMIT TRANSACTION;',
    'ROLLBACK TRANSACTION;',
    '',
  )
  return lines.join('\n')
}

export function buildStaffReport(plan: StaffPlan): string {
  const lines = [
    `Personal activo cargado: ${plan.members.length} (inactivos fuera: ${plan.inactiveRows})`,
    `Con supervisor: ${plan.members.filter((m) => m.supervisorIndex !== null).length}`,
    `Departamentos: ${plan.departments.join(', ')}`,
    `Analíticas citadas: ${plan.projects.map((p) => p.code).join(', ')}`,
    '',
    `Nombres del listado emparejados sin coincidir exactamente (${plan.fuzzyMatches.length}): REVISAR`,
    ...plan.fuzzyMatches.map(
      (m) => `  «${m.listed}» → ${m.employeeNumber ?? 'sin número'} «${m.matched}»${m.missingWords ? ` (falta ${m.missingWords} palabra)` : ''}`,
    ),
    '',
    `Avisos para RRHH (${plan.issues.length}):`,
    ...plan.issues.map((issue) => `  ${issue.who} · ${issue.field}: ${issue.problem}`),
    '',
  ]
  return lines.join('\n')
}

// Ejecución directa
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dataDir = path.resolve(import.meta.dirname, '../../../data')
  const plan = planStaff(readExcelCsv(path.join(dataDir, 'personal.csv')), readExcelCsv(path.join(dataDir, 'autorizaciones.csv')))
  const sqlText = buildStaffSql(plan, new Date().toISOString().slice(0, 10))
  const report = buildStaffReport(plan)
  writeFileSync(path.join(dataDir, 'carga_personal.sql'), sqlText, 'utf8')
  writeFileSync(path.join(dataDir, 'carga_personal_informe.txt'), report, 'utf8')
  console.log(report)
  console.log(`Script: ${path.join(dataDir, 'carga_personal.sql')}`)

  if (process.argv.includes('--probar')) {
    const { db, devAuth } = loadConfig()
    if (!db || !devAuth || /database\.windows\.net$/i.test(db.server)) {
      console.error('--probar solo se ejecuta contra la base local (DEV_AUTH=true), no contra Azure.')
      process.exit(1)
    }
    try {
      const pool = await getPool(db)
      const result = await pool.request().batch(sqlText)
      console.log('Prueba en la base local (deshecha con ROLLBACK):', result.recordset)
    } finally {
      await closePool()
    }
  }
}
