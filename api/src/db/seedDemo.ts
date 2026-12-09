import { pathToFileURL } from 'node:url'
import sql from 'mssql'
import { createAbsenceReviewService } from '../absences/review.js'
import { createAbsenceService, parseAbsence } from '../absences/service.js'
import { createApprovalService } from '../approvals/service.js'
import type { Actor } from '../auth/employee.js'
import { DEV_USERS } from '../auth/devUsers.js'
import type { Role } from '../auth/types.js'
import { createComplaintService } from '../complaints/service.js'
import { parseComplaintSubmission, parseComplaintUpdate } from '../complaints/rules.js'
import { loadConfig, type DbConfig } from '../config/env.js'
import { parseAddCandidate, parseEvaluation, parseHiring } from '../hiring/rules.js'
import { createHiringService } from '../hiring/service.js'
import { parseMaterial } from '../onboarding/rules.js'
import { createOnboardingService } from '../onboarding/service.js'
import { parseJobProfile } from '../profiles/rules.js'
import { createJobProfileService } from '../profiles/service.js'
import { parseTermination } from '../terminations/rules.js'
import { createTerminationService } from '../terminations/service.js'
import { parseClockIn } from '../timesheet/service.js'
import { createTimesheetService } from '../timesheet/service.js'
import { createTeamService } from '../timesheet/team.js'
import { closePool, getPool } from './pool.js'
import { seed } from './seed.js'

// DATOS DE DEMOSTRACIÓN para enseñar la app en LOCAL. Todo es ficticio: personas, RFC, CURP,
// NSS, teléfonos, direcciones y enlaces. Solo las analíticas salen del catálogo real.
//
// Vacía los datos de movimiento de la base local (fichajes, solicitudes, vacantes, bajas, buzón,
// perfiles, materiales y empleados que no sean los usuarios de prueba) y vuelve a crear una
// demostración completa. Los flujos pasan por los mismos servicios que la app, con un reloj
// simulado: así el historial (quién, cuándo, qué decidió) es coherente. Las fechas son
// relativas al día en que se ejecuta.
//
//   npm run db:seed-demo --prefix api
//
// En local exige DEV_AUTH=true y se niega a tocar Azure SQL.
//
// Producción (decisión del usuario, 2026-12-03: demostración para que la prueben todos; se
// acepta perder lo que haya). BORRA los datos reales de la base de Azure. Solo con la marca
// --produccion y --confirmar=<nombre de la base>; la conexión se toma de las variables DB_* de
// la terminal (no lee api/.env). Antes hay que pausar la copia en vivo (quitar SYNC_SECRET).
//
//   npm run db:seed-demo:prod --prefix api -- --confirmar=rrhh

const TZ = 'America/Mexico_City'
/** Ciudad de México no tiene horario de verano desde 2022: UTC−6 todo el año. */
const TZ_OFFSET = '-06:00'
const DEMO_DOMAIN = 'demo.example.test'

type DateKey = string

// --- Fechas -------------------------------------------------------------------------------

function todayKey(): DateKey {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}

function addDays(date: DateKey, days: number): DateKey {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

/** 0 = domingo … 6 = sábado. */
const weekdayOf = (date: DateKey): number => new Date(`${date}T00:00:00Z`).getUTCDay()

const mondayOf = (date: DateKey): DateKey => addDays(date, -((weekdayOf(date) + 6) % 7))

/** Instante de una hora local (HH:MM) de un día, en la zona de la demostración. */
const localAt = (date: DateKey, time: string): Date => new Date(`${date}T${time}:00${TZ_OFFSET}`)

const TODAY = todayKey()
/** Día relativo a hoy: T(-3) es hace tres días. */
const T = (offset: number): DateKey => addDays(TODAY, offset)

// Quien pide vacaciones en la demo cumple años de servicio hace 60 días: así sus solicitudes
// (de T-24 a T+37) caen dentro de los 6 meses en que se usan los días de ley (regla del 2026-12-09),
// sea cual sea el día en que se genere la demo. Conserva el año de ingreso.
const VACATIONERS = new Set(['oym-4', 'dev-colaborador', 'oym-2', 'oym-1', 'ing-2', 'ing-1', 'alm-1', 'alm-3'])
const anniversaryLike = (hireDate: DateKey): DateKey => {
  const pivot = T(-60)
  const day = pivot.slice(5) === '02-29' ? '02-28' : pivot.slice(5)
  const year = Math.min(Number(hireDate.slice(0, 4)), Number(pivot.slice(0, 4)) - 1)
  return `${year}-${day}`
}

/** Siguiente día laborable (lunes a viernes) a partir de una fecha, incluida. */
function weekdayFrom(date: DateKey): DateKey {
  let day = date
  while (weekdayOf(day) === 0 || weekdayOf(day) === 6) day = addDays(day, 1)
  return day
}

// Números pseudoaleatorios con semilla fija: la demostración sale igual cada vez.
let rngState = 20261203
function random(): number {
  rngState = (rngState + 0x6d2b79f5) | 0
  let t = rngState
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1))
const chance = (p: number): boolean => random() < p
const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!

function hhmm(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60)
  const m = totalMinutes % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

// --- Plantilla ------------------------------------------------------------------------------

const DEPARTMENTS = [
  'Dirección General',
  'Operación y Mantenimiento',
  'Ingeniería',
  'Administración y Finanzas',
  'Recursos Humanos',
  'Almacén y Logística',
  'Sistemas',
] as const
type Department = (typeof DEPARTMENTS)[number]

type ProfileKey = 'tecnico' | 'jefeOym' | 'ingeniero' | 'almacenista' | 'contable' | 'scada'

interface Person {
  key: string
  name: string
  department: Department
  jobTitle: string
  profile?: ProfileKey
  /** Clave del responsable (otra persona o un usuario de prueba). */
  supervisor?: string | undefined
  hireDate: DateKey
  birthDate: DateKey
  sex: 'H' | 'M'
  /** ¿Ficha en el Parte de Horas? */
  clocks: boolean
  contract: 'indefinido' | 'proyecto'
  /** Rol de la persona en la app (solo para los responsables de la demostración). */
  roles?: Role[]
}

/** Usuarios de prueba del selector: conservan su nombre por rol; se les da puesto y área. */
const DEV_PLACEMENT: Record<string, Omit<Person, 'key' | 'name' | 'hireDate' | 'supervisor'>> = {
  'dev-colaborador': { department: 'Operación y Mantenimiento', jobTitle: 'Técnico de Mantenimiento Fotovoltaico', profile: 'tecnico', birthDate: '1996-04-12', sex: 'H', clocks: true, contract: 'proyecto' },
  'dev-supervisor': { department: 'Operación y Mantenimiento', jobTitle: 'Jefe de Operación y Mantenimiento', profile: 'jefeOym', birthDate: '1984-09-23', sex: 'H', clocks: false, contract: 'indefinido' },
  'dev-rrhh': { department: 'Recursos Humanos', jobTitle: 'Coordinadora de Recursos Humanos', birthDate: '1990-02-17', sex: 'M', clocks: false, contract: 'indefinido' },
  'dev-direccion': { department: 'Dirección General', jobTitle: 'Director General', birthDate: '1975-06-30', sex: 'H', clocks: false, contract: 'indefinido' },
  'dev-controlling': { department: 'Administración y Finanzas', jobTitle: 'Analista de Controlling', birthDate: '1992-11-05', sex: 'M', clocks: false, contract: 'indefinido' },
  'dev-almacen': { department: 'Almacén y Logística', jobTitle: 'Encargado de Almacén', birthDate: '1988-01-19', sex: 'H', clocks: false, contract: 'indefinido' },
  'dev-it': { department: 'Sistemas', jobTitle: 'Administrador de Sistemas', birthDate: '1993-07-08', sex: 'H', clocks: false, contract: 'indefinido' },
  'dev-etica': { department: 'Recursos Humanos', jobTitle: 'Responsable de Cumplimiento', birthDate: '1986-03-27', sex: 'M', clocks: false, contract: 'indefinido' },
  'dev-admin': { department: 'Operación y Mantenimiento', jobTitle: 'Coordinador de Proyectos', birthDate: '1989-12-02', sex: 'H', clocks: true, contract: 'indefinido' },
  'dev-colaborador-completo': { department: 'Operación y Mantenimiento', jobTitle: 'Técnico de Mantenimiento Fotovoltaico', profile: 'tecnico', birthDate: '1994-05-15', sex: 'H', clocks: true, contract: 'proyecto' },
}

/** Personas ficticias de la demostración. */
const PEOPLE: Person[] = [
  // Ingeniería
  { key: 'sup-ing', name: 'Mariana Ortega Salazar', department: 'Ingeniería', jobTitle: 'Gerente de Ingeniería', hireDate: '2017-08-14', birthDate: '1983-10-04', sex: 'M', clocks: false, contract: 'indefinido', roles: ['colaborador', 'supervisor'] },
  { key: 'ing-1', name: 'Diego Ramírez Fuentes', department: 'Ingeniería', jobTitle: 'Ingeniero de Proyectos', profile: 'ingeniero', supervisor: 'sup-ing', hireDate: '2020-02-03', birthDate: '1991-05-21', sex: 'H', clocks: true, contract: 'indefinido' },
  { key: 'ing-2', name: 'Sofía Herrera Campos', department: 'Ingeniería', jobTitle: 'Ingeniera de Proyectos', profile: 'ingeniero', supervisor: 'sup-ing', hireDate: '2022-06-20', birthDate: '1995-08-09', sex: 'M', clocks: true, contract: 'indefinido' },
  { key: 'ing-3', name: 'Andrés Vázquez Molina', department: 'Ingeniería', jobTitle: 'Ingeniero Eléctrico', profile: 'ingeniero', supervisor: 'sup-ing', hireDate: '2024-01-15', birthDate: '1997-12-11', sex: 'H', clocks: true, contract: 'proyecto' },
  { key: 'ing-4', name: 'Valeria Núñez Ríos', department: 'Ingeniería', jobTitle: 'Dibujante Técnico', supervisor: 'sup-ing', hireDate: '2023-03-06', birthDate: '1998-02-25', sex: 'M', clocks: true, contract: 'proyecto' },
  // Almacén y Logística
  { key: 'sup-alm', name: 'Ricardo Mendoza Lara', department: 'Almacén y Logística', jobTitle: 'Jefe de Logística', hireDate: '2018-04-09', birthDate: '1982-07-16', sex: 'H', clocks: false, contract: 'indefinido', roles: ['colaborador', 'supervisor'] },
  { key: 'alm-1', name: 'Fernanda Castillo Peña', department: 'Almacén y Logística', jobTitle: 'Almacenista', profile: 'almacenista', supervisor: 'sup-alm', hireDate: '2021-09-13', birthDate: '1993-04-03', sex: 'M', clocks: true, contract: 'indefinido' },
  { key: 'alm-2', name: 'Jorge Aguilar Domínguez', department: 'Almacén y Logística', jobTitle: 'Almacenista', profile: 'almacenista', supervisor: 'sup-alm', hireDate: '2023-07-03', birthDate: '1990-10-28', sex: 'H', clocks: true, contract: 'indefinido' },
  { key: 'alm-3', name: 'Luis Ángel Romero Cruz', department: 'Almacén y Logística', jobTitle: 'Chofer de Reparto', supervisor: 'sup-alm', hireDate: '2019-11-25', birthDate: '1987-06-14', sex: 'H', clocks: true, contract: 'indefinido' },
  // Operación y Mantenimiento (equipo del «Supervisor de Prueba»)
  { key: 'oym-1', name: 'Carlos Hernández Ruiz', department: 'Operación y Mantenimiento', jobTitle: 'Técnico de Mantenimiento Fotovoltaico', profile: 'tecnico', supervisor: 'dev-supervisor', hireDate: '2018-05-07', birthDate: '1988-03-30', sex: 'H', clocks: true, contract: 'indefinido' },
  { key: 'oym-2', name: 'José Luis Martínez Soto', department: 'Operación y Mantenimiento', jobTitle: 'Técnico de Mantenimiento Fotovoltaico', profile: 'tecnico', supervisor: 'dev-supervisor', hireDate: '2021-03-15', birthDate: '1992-09-18', sex: 'H', clocks: true, contract: 'proyecto' },
  { key: 'oym-3', name: 'Ana Karen López Ibarra', department: 'Operación y Mantenimiento', jobTitle: 'Técnica de Mantenimiento Fotovoltaico', profile: 'tecnico', supervisor: 'dev-supervisor', hireDate: '2022-10-03', birthDate: '1996-01-07', sex: 'M', clocks: true, contract: 'proyecto' },
  { key: 'oym-4', name: 'Miguel Ángel Torres Vega', department: 'Operación y Mantenimiento', jobTitle: 'Técnico Electricista', profile: 'tecnico', supervisor: 'dev-supervisor', hireDate: '2016-07-18', birthDate: '1985-11-22', sex: 'H', clocks: true, contract: 'indefinido' },
  { key: 'oym-5', name: 'Daniela Flores Navarro', department: 'Operación y Mantenimiento', jobTitle: 'Operadora de Monitoreo SCADA', profile: 'scada', supervisor: 'dev-supervisor', hireDate: '2024-08-12', birthDate: '1999-03-13', sex: 'M', clocks: true, contract: 'proyecto' },
  { key: 'oym-6', name: 'Roberto Sánchez Guerrero', department: 'Operación y Mantenimiento', jobTitle: 'Técnico de Mantenimiento Fotovoltaico', profile: 'tecnico', supervisor: 'dev-supervisor', hireDate: '2025-04-21', birthDate: '2000-08-01', sex: 'H', clocks: true, contract: 'proyecto' },
  // Personal de oficina (no ficha)
  { key: 'adm-1', name: 'Gabriela Morales Reyes', department: 'Administración y Finanzas', jobTitle: 'Auxiliar Contable', profile: 'contable', hireDate: '2021-01-11', birthDate: '1994-12-19', sex: 'M', clocks: false, contract: 'indefinido' },
  { key: 'adm-2', name: 'Héctor Jiménez Paredes', department: 'Administración y Finanzas', jobTitle: 'Contador General', hireDate: '2017-02-20', birthDate: '1980-05-02', sex: 'H', clocks: false, contract: 'indefinido' },
  { key: 'rh-1', name: 'Paola Gutiérrez Ávila', department: 'Recursos Humanos', jobTitle: 'Auxiliar de Recursos Humanos', hireDate: '2023-10-02', birthDate: '1997-07-24', sex: 'M', clocks: false, contract: 'indefinido' },
  // Saldrán de la empresa en la demostración de Bajas (no fichan para no dejar huecos raros).
  { key: 'baja-it', name: 'Eduardo Silva Cárdenas', department: 'Administración y Finanzas', jobTitle: 'Auxiliar Administrativo', supervisor: 'dev-supervisor', hireDate: '2022-01-17', birthDate: '1995-09-09', sex: 'H', clocks: false, contract: 'indefinido' },
  { key: 'baja-cerrada', name: 'Alejandra Ponce Medina', department: 'Almacén y Logística', jobTitle: 'Auxiliar de Almacén', supervisor: 'sup-alm', hireDate: '2020-06-08', birthDate: '1992-02-14', sex: 'M', clocks: false, contract: 'indefinido' },
]

const STREETS = [
  'Av. Insurgentes Sur 1458, Col. Actipan, Benito Juárez, CDMX, C.P. 03230',
  'Calle Durango 215, Col. Roma Norte, Cuauhtémoc, CDMX, C.P. 06700',
  'Av. Revolución 902, Col. Mixcoac, Benito Juárez, CDMX, C.P. 03910',
  'Calle Morelos 77, Col. Centro, Hermosillo, Sonora, C.P. 83000',
  'Blvd. Kino 1200, Col. Pitic, Hermosillo, Sonora, C.P. 83150',
  'Calle Pino 34, Col. Santa María la Ribera, Cuauhtémoc, CDMX, C.P. 06400',
  'Av. Universidad 1330, Col. Del Carmen, Coyoacán, CDMX, C.P. 04100',
  'Calle Zaragoza 18, Col. Centro, Navojoa, Sonora, C.P. 85800',
  'Av. Tlalpan 3210, Col. Santa Úrsula Coapa, Coyoacán, CDMX, C.P. 04650',
  'Calle Hidalgo 560, Col. Centro, Ciudad Obregón, Sonora, C.P. 85000',
]
const EMERGENCY_NAMES = ['María Elena', 'Rosa', 'Juan Carlos', 'Patricia', 'Fernando', 'Lucía', 'Alberto', 'Teresa', 'Raúl', 'Leticia']
const BLOOD = ['O+', 'O+', 'O+', 'A+', 'A+', 'B+', 'O-', 'AB+'] as const
const MARITAL = ['soltero', 'casado', 'casado', 'union_libre', 'divorciado'] as const

const ascii = (text: string): string =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z ]/g, '').toUpperCase()

/** RFC, CURP y NSS con formato válido pero inventados; únicos gracias al índice. */
function officialIds(name: string, birth: DateKey, sex: 'H' | 'M', index: number) {
  const parts = ascii(name).split(/\s+/).filter(Boolean)
  const given = parts[0] ?? 'X'
  const last1 = parts.length >= 3 ? parts[parts.length - 2]! : (parts[1] ?? 'X')
  const last2 = parts.length >= 3 ? parts[parts.length - 1]! : 'X'
  const vowel = last1.slice(1).match(/[AEIOU]/)?.[0] ?? 'X'
  const letters = `${last1[0]}${vowel}${last2[0]}${given[0]}`
  const ymd = birth.slice(2).replace(/-/g, '')
  const homoclave = `${String.fromCharCode(65 + (index % 26))}${(index * 7) % 10}${String.fromCharCode(65 + ((index * 3) % 26))}`
  const consonant = (word: string) => word.slice(1).match(/[^AEIOU]/)?.[0] ?? 'X'
  const state = ['DF', 'SR', 'DF', 'MC', 'JC'][index % 5]
  return {
    rfc: `${letters}${ymd}${homoclave}`,
    curp: `${letters}${ymd}${sex}${state}${consonant(last1)}${consonant(last2)}${consonant(given)}${String.fromCharCode(65 + (index % 26))}${index % 10}`,
    nss: `${String(10 + (index % 80)).padStart(2, '0')}${birth.slice(2, 4)}${String(81234567 + index * 7919).slice(-7)}`,
  }
}

const emailOf = (name: string): string => {
  const parts = ascii(name).toLowerCase().split(/\s+/)
  return `${parts[0]}.${parts.length >= 3 ? parts[parts.length - 2] : parts[1]}@${DEMO_DOMAIN}`
}

const phone = (index: number, base: number): string => {
  const digits = String(base + index * 37129).padStart(8, '0').slice(-8)
  return `55 ${digits.slice(0, 4)} ${digits.slice(4)}`
}

// --- Contexto -----------------------------------------------------------------------------

/** Reloj simulado que comparten todos los servicios. */
const clock = { now: new Date() }
const now = () => clock.now

async function run(db: DbConfig): Promise<void> {
  const pool = await getPool(db)

  // Columnas de fecha y hora de todas las tablas, para «fechar» lo que escriben los servicios
  // con la hora del servidor (SYSUTCDATETIME) en el instante simulado.
  const stampColumns = (
    await pool.request().query<{ tableName: string; columnName: string }>(`
      SELECT t.name AS tableName, c.name AS columnName
      FROM sys.columns AS c
      JOIN sys.tables AS t ON t.object_id = c.object_id
      JOIN sys.types AS ty ON ty.user_type_id = c.user_type_id
      WHERE ty.name IN ('datetime2', 'datetime') AND t.name <> 'schema_migrations'`)
  ).recordset
  const stampSql = stampColumns
    .map((c) => `UPDATE [${c.tableName}] SET [${c.columnName}] = @at WHERE [${c.columnName}] >= @start;`)
    .join('\n')

  /** Ejecuta una acción como si ocurriera en `when`. */
  async function at<R>(when: Date, action: () => Promise<R>): Promise<R> {
    clock.now = when
    const start = (
      await pool.request().query<{ start: Date }>('SELECT DATEADD(second, -1, CAST(SYSUTCDATETIME() AS datetime2(0))) AS start')
    ).recordset[0]!.start
    const result = await action()
    await pool.request().input('start', sql.DateTime2(0), start).input('at', sql.DateTime2(0), when).query(stampSql)
    return result
  }

  const approvals = createApprovalService({ db, includeDemo: false, notifier: () => undefined })
  const timesheet = createTimesheetService({ db, approvals, now })
  const team = createTeamService({ db, approvals })
  const absences = createAbsenceService({ db, approvals, now })
  const absenceReview = createAbsenceReviewService({ db, approvals, now })
  const hiring = createHiringService({ db, approvals, now })
  const terminations = createTerminationService({ db, approvals, now })
  const complaints = createComplaintService({ db, notifier: () => undefined })
  const profiles = createJobProfileService(db)
  const onboarding = createOnboardingService(db)

  // --- 1. Limpieza -------------------------------------------------------------------------
  console.log('Vaciando los datos de movimiento de la base local…')
  const devEmails = DEV_USERS.map((user) => `'${user.email.replace(/'/g, "''")}'`).join(', ')
  await pool.request().query(`
    DELETE FROM time_entry_changes;
    DELETE FROM time_entries;
    DELETE FROM absence_days;
    DELETE FROM vacation_adjustments;
    DELETE FROM absence_requests;
    DELETE FROM termination_debt_checks;
    DELETE FROM termination_requests;
    DELETE FROM hiring_candidates;
    DELETE FROM talent_candidates;
    DELETE FROM hiring_requests;
    DELETE FROM approval_actions;
    DELETE FROM approval_requests;
    DELETE FROM complaint_actions;
    DELETE FROM complaint_reports;
    DELETE FROM onboarding_materials;
    UPDATE employees SET supervisor_id = NULL, job_profile_id = NULL;
    DELETE FROM employees WHERE email IS NULL OR email NOT IN (${devEmails});
    DELETE FROM job_profiles;
    UPDATE employees SET is_active = 1, imss_end_date = NULL, rfc = NULL, nss = NULL, curp = NULL;`)

  // Usuarios de prueba, catálogos y festivos (seed normal).
  await seed(db)

  // --- 2. Departamentos ---------------------------------------------------------------------
  for (const name of DEPARTMENTS) {
    await pool
      .request()
      .input('name', sql.NVarChar(100), name)
      .query(`
        IF EXISTS (SELECT 1 FROM departments WHERE name = @name) UPDATE departments SET is_active = 1 WHERE name = @name
        ELSE INSERT INTO departments (name) VALUES (@name)`)
  }
  const deptIds = new Map(
    (await pool.request().query<{ id: number; name: string }>('SELECT id, name FROM departments')).recordset.map((d) => [d.name, d.id]),
  )
  const deptId = (name: Department) => deptIds.get(name)!
  // El departamento de los usuarios de prueba deja de aparecer en los formularios.
  // Solo quedan activos los de la demostración (también el de los usuarios de prueba deja de
  // aparecer en los formularios). Se desactivan en lugar de borrarse.
  const demoDepartments = DEPARTMENTS.map((name) => `N'${name.replace(/'/g, "''")}'`).join(', ')
  await pool.request().query(`UPDATE departments SET is_active = 0 WHERE name NOT IN (${demoDepartments})`)

  // Analíticas: las del catálogo real que existan en la base.
  const projectRows = (
    await pool.request().query<{ id: number; code: string }>('SELECT id, code FROM projects WHERE is_active = 1 ORDER BY code')
  ).recordset
  const projectByCode = new Map(projectRows.map((p) => [p.code, p.id]))
  const projectsFor = (codes: string[]): number[] => {
    const found = codes.map((code) => projectByCode.get(code)).filter((id): id is number => id !== undefined)
    return found.length > 0 ? found : projectRows.slice(0, 3).map((p) => p.id)
  }
  const OFFICE = projectsFor(['MX0010000'])[0]!
  const FIELD = projectsFor(['MX0011000', 'MX0012000', 'MX0013000', 'MX0014000', 'MX0015000', 'MX00OYMPA'])
  const ENGINEERING = projectsFor(['MX0016000', 'MX0017000', 'MX0020000'])
  const LOGISTICS = projectsFor(['MX0031000', 'MX0032000'])

  // --- 3. Empleados -------------------------------------------------------------------------
  console.log('Creando la plantilla…')
  const ids = new Map<string, number>()
  for (const user of DEV_USERS) {
    const row = await pool.request().input('email', sql.NVarChar(254), user.email).query<{ id: number }>('SELECT id FROM employees WHERE email = @email')
    ids.set(user.id, row.recordset[0]!.id)
  }

  const everyone: Person[] = [
    ...DEV_USERS.map((user) => ({ key: user.id, name: user.name, hireDate: user.hireDate, supervisor: user.reportsTo, ...DEV_PLACEMENT[user.id]! })),
    ...PEOPLE,
  ].map((person) => (VACATIONERS.has(person.key) ? { ...person, hireDate: anniversaryLike(person.hireDate) } : person))

  // Alta de las personas de la demostración.
  for (const [index, person] of PEOPLE.entries()) {
    const result = await pool
      .request()
      .input('number', sql.NVarChar(20), `DEMO-${String(index + 1).padStart(3, '0')}`)
      .input('name', sql.NVarChar(200), person.name)
      .input('email', sql.NVarChar(254), emailOf(person.name))
      .input('dept', sql.Int, deptId(person.department))
      .query<{ id: number }>(`
        INSERT INTO employees (employee_number, full_name, email, department_id)
        OUTPUT INSERTED.id VALUES (@number, @name, @email, @dept)`)
    ids.set(person.key, result.recordset[0]!.id)
  }

  // Expediente completo de todos (también de los usuarios de prueba, que conservan su nombre).
  for (const [index, person] of everyone.entries()) {
    const official = officialIds(person.name, person.birthDate, person.sex, index + 1)
    const projectId =
      person.department === 'Operación y Mantenimiento'
        ? FIELD[index % FIELD.length]!
        : person.department === 'Ingeniería'
          ? ENGINEERING[index % ENGINEERING.length]!
          : person.department === 'Almacén y Logística'
            ? LOGISTICS[index % LOGISTICS.length]!
            : OFFICE
    const contractEnd = person.contract === 'proyecto' ? addDays(person.hireDate, 365 * 3) : null
    await pool
      .request()
      .input('id', sql.Int, ids.get(person.key)!)
      .input('dept', sql.Int, deptId(person.department))
      .input('jobTitle', sql.NVarChar(100), person.jobTitle)
      .input('hireDate', sql.Date, person.hireDate)
      .input('projectId', sql.Int, projectId)
      .input('rfc', sql.NVarChar(13), official.rfc)
      .input('nss', sql.NVarChar(11), official.nss)
      .input('curp', sql.NVarChar(18), official.curp)
      .input('personalEmail', sql.NVarChar(254), emailOf(person.name).replace(`@${DEMO_DOMAIN}`, '@personal.example.test'))
      .input('personalPhone', sql.NVarChar(30), phone(index, 12345678))
      .input('workPhone', sql.NVarChar(30), phone(index, 87654321))
      .input('marital', sql.NVarChar(20), MARITAL[index % MARITAL.length])
      .input('emergencyName', sql.NVarChar(200), `${EMERGENCY_NAMES[index % EMERGENCY_NAMES.length]} ${person.name.split(' ').slice(-2).join(' ')}`)
      .input('emergencyPhone', sql.NVarChar(30), phone(index, 23456789))
      .input('blood', sql.NVarChar(3), BLOOD[index % BLOOD.length])
      .input('address', sql.NVarChar(500), STREETS[index % STREETS.length])
      .input('pants', sql.NVarChar(20), String(28 + (index % 5) * 2))
      .input('shirtSize', sql.NVarChar(20), ['CH', 'M', 'G', 'EG'][index % 4])
      .input('shoes', sql.NVarChar(20), String(person.sex === 'M' ? 23 + (index % 3) : 26 + (index % 4)))
      .input('contractType', sql.NVarChar(20), person.contract)
      .input('contractEnd', sql.Date, contractEnd)
      .input('letter', sql.Bit, index % 6 !== 0)
      .query(`
        UPDATE employees SET
          department_id = @dept, job_title = @jobTitle, hire_date = @hireDate, project_id = @projectId,
          rfc = @rfc, nss = @nss, curp = @curp, personal_email = @personalEmail,
          personal_phone = @personalPhone, work_phone = @workPhone, marital_status = @marital,
          emergency_contact_name = @emergencyName, emergency_contact_phone = @emergencyPhone,
          blood_type = @blood, home_address = @address,
          size_pants = @pants, size_tshirt = @shirtSize, size_shoes = @shoes, size_jacket = @shirtSize, size_shirt = @shirtSize,
          contract_type = @contractType, contract_start = @hireDate, contract_end = @contractEnd,
          criminal_record_letter = @letter, is_active = 1, imss_end_date = NULL
        WHERE id = @id`)
  }
  for (const person of everyone) {
    await pool
      .request()
      .input('id', sql.Int, ids.get(person.key)!)
      .input('supervisorId', sql.Int, person.supervisor ? ids.get(person.supervisor)! : null)
      .query('UPDATE employees SET supervisor_id = @supervisorId WHERE id = @id')
  }

  // Quién actúa en cada flujo.
  const devRoles: Record<string, Role[]> = {
    'dev-rrhh': ['colaborador', 'rrhh'],
    'dev-direccion': ['colaborador', 'direccion'],
    'dev-controlling': ['colaborador', 'controlling'],
    'dev-almacen': ['colaborador', 'almacen'],
    'dev-it': ['colaborador', 'it'],
    'dev-etica': ['colaborador', 'etica'],
    'dev-supervisor': ['colaborador', 'supervisor'],
  }
  const actor = (key: string): Actor => ({
    employeeId: ids.get(key)!,
    roles: devRoles[key] ?? PEOPLE.find((p) => p.key === key)?.roles ?? ['colaborador'],
  })
  const viewer = (key: string) => {
    const user = DEV_USERS.find((u) => u.id === key)!
    return { name: user.name, email: user.email, roles: devRoles[key]! }
  }

  // --- 4. Perfiles de puesto ----------------------------------------------------------------
  console.log('Perfiles de puesto…')
  const profileIds = new Map<ProfileKey, number>()
  const PROFILES: { key: ProfileKey; department: Department; data: Record<string, unknown> }[] = [
    {
      key: 'tecnico',
      department: 'Operación y Mantenimiento',
      data: {
        title: 'Técnico de Mantenimiento Fotovoltaico', area: 'Operación de parques solares', reportsTo: 'Jefe de Operación y Mantenimiento', hierarchyLevel: 'Técnico',
        objective: 'Mantener la disponibilidad de los parques fotovoltaicos mediante mantenimientos preventivos y correctivos seguros y documentados.',
        mainFunctions: '1. Ejecutar el plan de mantenimiento preventivo de módulos, inversores y estructuras.\n2. Atender fallas reportadas por el centro de monitoreo.\n3. Registrar cada intervención en la orden de trabajo.\n4. Cumplir los procedimientos de seguridad eléctrica (LOTO).',
        education: 'Técnico en electricidad, electromecánica o afín', experience: '1 año en mantenimiento eléctrico o fotovoltaico',
        technicalKnowledge: 'Baja y media tensión, inversores centrales y string, termografía, uso de multímetro y megóhmetro',
        languages: 'Inglés básico (lectura de manuales)', competencies: 'Trabajo en equipo, orden, orientación a la seguridad',
        workSchedule: 'Lunes a viernes de 8:00 a 17:00; sábados según programa', location: 'Parques solares de Sonora', travelRequired: 'Sí, entre parques de la región',
        occupationalRisks: 'Riesgo eléctrico, trabajo a la intemperie y exposición solar',
      },
    },
    {
      key: 'jefeOym',
      department: 'Operación y Mantenimiento',
      data: {
        title: 'Jefe de Operación y Mantenimiento', area: 'Operación de parques solares', reportsTo: 'Director General', hierarchyLevel: 'Jefatura',
        objective: 'Asegurar la operación continua y rentable de los parques a cargo, con cero accidentes.',
        mainFunctions: '1. Planear y supervisar las cuadrillas de mantenimiento.\n2. Validar el parte de horas semanal del equipo.\n3. Reportar indicadores de disponibilidad y producción.\n4. Gestionar proveedores y refacciones críticas.',
        education: 'Ingeniería eléctrica, mecánica eléctrica o afín', experience: '5 años en O&M de plantas de generación, 2 liderando equipos',
        technicalKnowledge: 'Media tensión, SCADA, gestión del mantenimiento (CMMS), normativa NOM-029-STPS',
        languages: 'Inglés intermedio', competencies: 'Liderazgo, toma de decisiones, comunicación con cliente',
        workSchedule: 'Lunes a viernes de 8:00 a 18:00', location: 'Hermosillo, Sonora', travelRequired: 'Sí, frecuente',
        occupationalRisks: 'Riesgo eléctrico en visitas de campo',
      },
    },
    {
      key: 'ingeniero',
      department: 'Ingeniería',
      data: {
        title: 'Ingeniero de Proyectos', area: 'Ingeniería de detalle', reportsTo: 'Gerente de Ingeniería', hierarchyLevel: 'Profesional',
        objective: 'Desarrollar la ingeniería de los proyectos solares y de almacenamiento en tiempo, costo y calidad.',
        mainFunctions: '1. Elaborar memorias de cálculo y diagramas unifilares.\n2. Revisar planos de contratistas.\n3. Dar seguimiento técnico en obra.',
        education: 'Ingeniería eléctrica o en energías renovables (titulado)', experience: '2 años en proyectos de generación distribuida o utility scale',
        technicalKnowledge: 'AutoCAD, PVsyst, cálculo de cortocircuito y coordinación de protecciones',
        languages: 'Inglés intermedio', competencies: 'Análisis, organización, trabajo bajo presión',
        workSchedule: 'Lunes a viernes de 9:00 a 18:00', location: 'Ciudad de México', travelRequired: 'Ocasional a obra',
      },
    },
    {
      key: 'almacenista',
      department: 'Almacén y Logística',
      data: {
        title: 'Almacenista', area: 'Almacén central', reportsTo: 'Jefe de Logística', hierarchyLevel: 'Operativo',
        objective: 'Controlar las entradas, salidas y existencias de materiales y herramienta.',
        mainFunctions: '1. Recibir y verificar material contra orden de compra.\n2. Surtir requisiciones de las cuadrillas.\n3. Levantar inventarios cíclicos.',
        education: 'Bachillerato terminado', experience: '1 año en almacén',
        technicalKnowledge: 'Control de inventarios, manejo de montacargas, Excel básico',
        workSchedule: 'Lunes a viernes de 8:00 a 17:00 y sábados de 8:00 a 13:00', location: 'Hermosillo, Sonora', travelRequired: 'No',
        occupationalRisks: 'Manejo manual de cargas',
      },
    },
    {
      key: 'contable',
      department: 'Administración y Finanzas',
      data: {
        title: 'Auxiliar Contable', area: 'Contabilidad', reportsTo: 'Contador General', hierarchyLevel: 'Operativo',
        objective: 'Registrar la información contable y fiscal de la empresa con oportunidad y exactitud.',
        mainFunctions: '1. Registrar pólizas de ingresos, egresos y diario.\n2. Conciliar cuentas bancarias.\n3. Apoyar en el cálculo de impuestos.',
        education: 'Licenciatura en Contaduría (trunca o titulada)', experience: '1 año en contabilidad general',
        technicalKnowledge: 'CONTPAQi, conciliaciones, CFDI 4.0',
        workSchedule: 'Lunes a viernes de 9:00 a 18:00', location: 'Ciudad de México', travelRequired: 'No',
      },
    },
    {
      key: 'scada',
      department: 'Operación y Mantenimiento',
      data: {
        title: 'Operador de Monitoreo SCADA', area: 'Centro de control', reportsTo: 'Jefe de Operación y Mantenimiento', hierarchyLevel: 'Técnico',
        objective: 'Vigilar en tiempo real la operación de los parques y coordinar la respuesta a alarmas.',
        mainFunctions: '1. Monitorear producción y alarmas en el SCADA.\n2. Generar reportes diarios de disponibilidad.\n3. Escalar fallas a la cuadrilla de guardia.',
        education: 'Técnico o ingeniería en electrónica, eléctrica o sistemas', experience: '6 meses en centro de control o monitoreo',
        technicalKnowledge: 'SCADA, protocolos Modbus y IEC 61850, Excel intermedio',
        workSchedule: 'Turnos rotativos de 8 horas', location: 'Hermosillo, Sonora', travelRequired: 'No',
      },
    },
  ]
  for (const [index, profile] of PROFILES.entries()) {
    const created = await at(localAt(T(-120 + index), '10:00'), () =>
      profiles.create(viewer('dev-rrhh'), parseJobProfile({ ...profile.data, departmentId: deptId(profile.department) })),
    )
    profileIds.set(profile.key, created.id)
  }
  for (const person of everyone) {
    if (!person.profile) continue
    await pool
      .request()
      .input('id', sql.Int, ids.get(person.key)!)
      .input('profileId', sql.Int, profileIds.get(person.profile)!)
      .query('UPDATE employees SET job_profile_id = @profileId WHERE id = @id')
  }

  // --- 5. Contratación ----------------------------------------------------------------------
  console.log('Contratación…')
  const vacancy = async (
    who: string,
    created: DateKey,
    data: { profile?: ProfileKey; jobTitle: string; department: Department; project: number; positions: number; reason: string; contract: string; education: string; experience: string; technical: string },
  ) =>
    (
      await at(localAt(created, '09:15'), () =>
        hiring.create(
          actor(who),
          parseHiring({
            jobProfileId: data.profile ? profileIds.get(data.profile)! : null,
            jobTitle: data.jobTitle,
            departmentId: deptId(data.department),
            projectId: data.project,
            positions: data.positions,
            reason: data.reason,
            contractType: data.contract,
            startDate: addDays(created, 21),
            education: data.education,
            experience: data.experience,
            technicalKnowledge: data.technical,
          }),
          TZ,
        ),
      )
    ).id

  const tech = PROFILES[0]!.data
  // a) Vacante cubierta: candidato contratado, que pasa a la plantilla.
  const filled = await vacancy('dev-supervisor', T(-62), {
    profile: 'scada', jobTitle: 'Operador de Monitoreo SCADA', department: 'Operación y Mantenimiento', project: FIELD[0]!, positions: 1,
    reason: 'incremento_actividad', contract: 'proyecto', education: String(PROFILES[5]!.data.education), experience: String(PROFILES[5]!.data.experience), technical: String(PROFILES[5]!.data.technicalKnowledge),
  })
  await at(localAt(T(-61), '11:00'), () => hiring.approve(actor('dev-rrhh'), filled, 'Presupuesto validado con Finanzas.'))
  await at(localAt(T(-60), '13:30'), () => hiring.approve(actor('dev-direccion'), filled, null))
  await at(localAt(T(-60), '16:00'), () => hiring.setFormUrl(actor('dev-rrhh'), filled, 'https://forms.office.com/r/demo-scada'))
  const addCandidate = async (vacancyId: number, when: Date, c: Record<string, unknown>) => {
    const view = await at(when, () => hiring.addCandidate(actor('dev-rrhh'), vacancyId, parseAddCandidate({ candidate: c })))
    return view.candidates!.find((x) => x.fullName === c.fullName)!.linkId
  }
  const f1 = await addCandidate(filled, localAt(T(-57), '10:00'), { fullName: 'Iván Cruz Delgado', email: 'ivan.cruz@candidatos.example.test', phone: '662 123 4501', education: 'Ingeniería en Electrónica', experience: '1 año como operador de centro de control en una planta eólica', source: 'bolsa_trabajo' })
  const f2 = await addCandidate(filled, localAt(T(-57), '10:20'), { fullName: 'Karla Beltrán Osuna', email: 'karla.beltran@candidatos.example.test', phone: '662 123 4502', education: 'Técnico en Sistemas', experience: '8 meses en monitoreo de redes', source: 'recomendacion', notes: 'Recomendada por el equipo de O&M.' })
  const f3 = await addCandidate(filled, localAt(T(-56), '12:00'), { fullName: 'Omar Valenzuela Ruiz', phone: '662 123 4503', education: 'Bachillerato técnico', experience: 'Sin experiencia en SCADA', source: 'correo' })
  await at(localAt(T(-55), '09:40'), () => hiring.shortlist(actor('dev-supervisor'), filled, f1))
  await at(localAt(T(-55), '09:45'), () => hiring.shortlist(actor('dev-supervisor'), filled, f2))
  await at(localAt(T(-55), '09:50'), () => hiring.discard(actor('dev-supervisor'), filled, f3, 'No cumple la experiencia mínima requerida.'))
  await at(localAt(T(-52), '17:00'), () => hiring.evaluate(actor('dev-rrhh'), filled, f1, parseEvaluation({ score: 91.5, comment: 'Domina protocolos industriales; muy buen razonamiento ante alarmas.' })))
  await at(localAt(T(-52), '17:10'), () => hiring.evaluate(actor('dev-rrhh'), filled, f2, parseEvaluation({ score: 74, comment: 'Bases sólidas de redes; poca experiencia en SCADA.' })))
  await at(localAt(T(-50), '10:00'), () => hiring.selectCandidate(actor('dev-supervisor'), filled, f1))
  await at(localAt(T(-50), '10:05'), () => hiring.discard(actor('dev-supervisor'), filled, f2, 'Se eligió a un candidato con mejor resultado en la evaluación técnica.'))
  await at(localAt(T(-46), '12:30'), () =>
    hiring.hireCandidate(actor('dev-rrhh'), filled, f1, { hireDate: weekdayFrom(T(-38)), employeeNumber: 'DEMO-101', email: `ivan.cruz@${DEMO_DOMAIN}` }),
  )
  const hiredRow = await pool.request().input('email', sql.NVarChar(254), `ivan.cruz@${DEMO_DOMAIN}`).query<{ id: number }>('SELECT id FROM employees WHERE email = @email')
  ids.set('hired-1', hiredRow.recordset[0]!.id)

  // b) Vacante abierta con candidatos en cada estado.
  const open = await vacancy('dev-supervisor', T(-21), {
    profile: 'tecnico', jobTitle: String(tech.title), department: 'Operación y Mantenimiento', project: FIELD[1] ?? FIELD[0]!, positions: 2,
    reason: 'nuevo', contract: 'proyecto', education: String(tech.education), experience: String(tech.experience), technical: String(tech.technicalKnowledge),
  })
  await at(localAt(T(-20), '10:30'), () => hiring.approve(actor('dev-rrhh'), open, null))
  await at(localAt(T(-19), '12:00'), () => hiring.approve(actor('dev-direccion'), open, 'Autorizada para el nuevo parque de Navojoa.'))
  await at(localAt(T(-19), '15:00'), () => hiring.setFormUrl(actor('dev-rrhh'), open, 'https://forms.office.com/r/demo-tecnico-fv'))
  const o1 = await addCandidate(open, localAt(T(-16), '09:00'), { fullName: 'Brenda Acosta Félix', email: 'brenda.acosta@candidatos.example.test', phone: '662 555 0101', education: 'Técnico en Electromecánica', experience: '2 años en mantenimiento industrial', source: 'bolsa_trabajo' })
  const o2 = await addCandidate(open, localAt(T(-16), '09:30'), { fullName: 'Manuel Ochoa Leyva', email: 'manuel.ochoa@candidatos.example.test', phone: '662 555 0102', education: 'Ingeniería Mecánica Eléctrica (trunca)', experience: '3 años como electricista en obra', source: 'recomendacion' })
  const o3 = await addCandidate(open, localAt(T(-14), '11:00'), { fullName: 'Rosa Isela Quintero Bojórquez', email: 'rosa.quintero@candidatos.example.test', education: 'Técnico en Electricidad', experience: '1 año en instalación de paneles residenciales', source: 'correo' })
  const o4 = await addCandidate(open, localAt(T(-12), '16:00'), { fullName: 'Ernesto Gámez Lugo', phone: '662 555 0104', education: 'Bachillerato', experience: 'Ayudante general en construcción', source: 'otro', notes: 'Se presentó en la oficina de Hermosillo.' })
  await addCandidate(open, localAt(T(-3), '10:00'), { fullName: 'Julio César Armenta Soto', email: 'julio.armenta@candidatos.example.test', phone: '662 555 0105', education: 'Técnico en Energías Renovables', experience: '6 meses de prácticas en un parque solar', source: 'bolsa_trabajo' })
  await addCandidate(open, localAt(T(-1), '12:40'), { fullName: 'Lorena Encinas Moreno', email: 'lorena.encinas@candidatos.example.test', education: 'Ingeniería en Energías Renovables', experience: 'Recién egresada; servicio social en CFE', source: 'correo' })
  await at(localAt(T(-13), '09:00'), () => hiring.shortlist(actor('dev-supervisor'), open, o1))
  await at(localAt(T(-13), '09:05'), () => hiring.shortlist(actor('dev-supervisor'), open, o2))
  await at(localAt(T(-11), '09:00'), () => hiring.shortlist(actor('dev-supervisor'), open, o3))
  await at(localAt(T(-11), '09:10'), () => hiring.discard(actor('dev-supervisor'), open, o4, 'Sin formación técnica en electricidad.'))
  await at(localAt(T(-8), '17:30'), () => hiring.evaluate(actor('dev-rrhh'), open, o1, parseEvaluation({ score: 92, comment: 'Excelente en seguridad eléctrica y lectura de diagramas.' })))
  await at(localAt(T(-8), '17:40'), () => hiring.evaluate(actor('dev-rrhh'), open, o2, parseEvaluation({ score: 84.5, comment: 'Buen nivel práctico; reforzar inversores.' })))
  await at(localAt(T(-6), '10:00'), () => hiring.selectCandidate(actor('dev-supervisor'), open, o1))

  // c) Pendiente de Dirección.
  const pendingDir = await vacancy('sup-ing', T(-4), {
    profile: 'ingeniero', jobTitle: 'Ingeniero de Proyectos', department: 'Ingeniería', project: ENGINEERING[0]!, positions: 1,
    reason: 'sustitucion', contract: 'indefinido', education: String(PROFILES[2]!.data.education), experience: String(PROFILES[2]!.data.experience), technical: String(PROFILES[2]!.data.technicalKnowledge),
  })
  await at(localAt(T(-2), '12:15'), () => hiring.approve(actor('dev-rrhh'), pendingDir, 'Cubre la salida prevista en Ingeniería.'))

  // d) Pendiente de RRHH.
  await vacancy('sup-alm', T(-1), {
    profile: 'almacenista', jobTitle: 'Almacenista', department: 'Almacén y Logística', project: LOGISTICS[0]!, positions: 1,
    reason: 'cobertura_vacaciones', contract: 'proyecto', education: String(PROFILES[3]!.data.education), experience: String(PROFILES[3]!.data.experience), technical: String(PROFILES[3]!.data.technicalKnowledge),
  })

  // e) Rechazada por Dirección.
  const rejectedVacancy = await vacancy('sup-ing', T(-33), {
    jobTitle: 'Proyectista BIM', department: 'Ingeniería', project: ENGINEERING[1] ?? ENGINEERING[0]!, positions: 1,
    reason: 'nuevo', contract: 'proyecto', education: 'Arquitectura o ingeniería civil', experience: '2 años modelando en Revit', technical: 'Revit, Navisworks y AutoCAD',
  })
  await at(localAt(T(-32), '10:00'), () => hiring.approve(actor('dev-rrhh'), rejectedVacancy, null))
  await at(localAt(T(-31), '13:00'), () => hiring.reject(actor('dev-direccion'), rejectedVacancy, 'No está en el presupuesto de este año; se cubrirá con el despacho externo.'))

  // f) Cancelada por quien la pidió.
  const cancelledVacancy = await vacancy('dev-supervisor', T(-12), {
    jobTitle: 'Ayudante General', department: 'Operación y Mantenimiento', project: FIELD[0]!, positions: 3,
    reason: 'incremento_actividad', contract: 'proyecto', education: 'Secundaria', experience: 'No indispensable', technical: 'Manejo de herramienta manual',
  })
  await at(localAt(T(-12), '15:20'), () => hiring.cancel(actor('dev-supervisor'), cancelledVacancy))

  // --- 6. Vacaciones / Ausentismos ----------------------------------------------------------
  console.log('Vacaciones y ausencias…')
  const absenceDays = new Map<string, Set<DateKey>>()
  const markAbsent = (key: string, from: DateKey, to: DateKey) => {
    const set = absenceDays.get(key) ?? new Set<DateKey>()
    for (let d = from; d <= to; d = addDays(d, 1)) set.add(d)
    absenceDays.set(key, set)
  }
  const requestAbsence = async (key: string, created: Date, type: 'vacation' | 'sick_leave', start: DateKey, end: DateKey, comment: string | null) =>
    (await at(created, () => absences.create(ids.get(key)!, parseAbsence({ type, startDate: start, endDate: end, comment }), TZ))).id
  const decideAbsence = (who: string, when: Date, id: number, decision: 'approve' | 'reject', reason?: string) =>
    at(when, () => absenceReview.decide(actor(who), id, decision, reason))
  // Las vacaciones se piden por al menos 6 días laborables (regla del 2026-12-09): el fin es el
  // sexto día laborable desde el inicio, saltando domingos y festivos.
  const vacationHolidays = new Set(
    (await pool.request().query<{ d: DateKey }>('SELECT CONVERT(char(10), holiday_date, 23) AS d FROM holidays')).recordset.map((r) => r.d),
  )
  const sixWorkingDaysFrom = (start: DateKey): DateKey => {
    let day = start
    for (let counted = 0; ; day = addDays(day, 1)) {
      if (new Date(`${day}T00:00:00Z`).getUTCDay() !== 0 && !vacationHolidays.has(day)) counted += 1
      if (counted === 6) return day
    }
  }

  // Vacaciones ya disfrutadas (aprobadas por supervisor y RRHH).
  {
    const start = mondayOf(T(-24))
    const id = await requestAbsence('oym-4', localAt(T(-45), '09:10'), 'vacation', start, sixWorkingDaysFrom(start), 'Viaje familiar.')
    await decideAbsence('dev-supervisor', localAt(T(-44), '10:00'), id, 'approve')
    await decideAbsence('dev-rrhh', localAt(T(-43), '12:00'), id, 'approve')
    markAbsent('oym-4', start, sixWorkingDaysFrom(start))
  }
  // Incapacidad (pasa por los dos para conocimiento).
  {
    const start = weekdayFrom(T(-9))
    const id = await requestAbsence('alm-2', localAt(start, '08:30'), 'sick_leave', start, addDays(start, 2), 'Incapacidad del IMSS por infección respiratoria.')
    await decideAbsence('sup-alm', localAt(start, '11:00'), id, 'approve')
    await decideAbsence('dev-rrhh', localAt(addDays(start, 1), '09:30'), id, 'approve')
    markAbsent('alm-2', start, addDays(start, 2))
  }
  // Pendiente del supervisor: la del «Colaborador de Prueba», para aprobarla en la demostración.
  {
    const start = mondayOf(T(18))
    await requestAbsence('dev-colaborador', localAt(T(-1), '18:20'), 'vacation', start, sixWorkingDaysFrom(start), 'Fin de año con mi familia.')
  }
  {
    const start = mondayOf(T(25))
    await requestAbsence('oym-2', localAt(T(-2), '09:00'), 'vacation', start, sixWorkingDaysFrom(start), null)
  }
  // Aprobada por el supervisor: pendiente de RRHH.
  {
    const start = mondayOf(T(32))
    const id = await requestAbsence('oym-1', localAt(T(-4), '13:00'), 'vacation', start, sixWorkingDaysFrom(start), 'Vacaciones de invierno.')
    await decideAbsence('dev-supervisor', localAt(T(-2), '16:45'), id, 'approve')
  }
  {
    const start = mondayOf(T(11))
    const id = await requestAbsence('ing-2', localAt(T(-3), '10:00'), 'vacation', start, sixWorkingDaysFrom(start), 'Trámite personal.')
    await decideAbsence('sup-ing', localAt(T(-1), '09:30'), id, 'approve')
  }
  // Rechazada por el supervisor.
  {
    const start = mondayOf(T(4))
    const id = await requestAbsence('ing-1', localAt(T(-12), '11:20'), 'vacation', start, sixWorkingDaysFrom(start), null)
    await decideAbsence('sup-ing', localAt(T(-5), '10:10'), id, 'reject', 'Esa semana es la entrega de la ingeniería del parque Navojoa; ¿puedes moverlas a la siguiente?')
  }
  // Cancelada por el propio colaborador.
  {
    const start = mondayOf(T(15))
    const id = await requestAbsence('alm-1', localAt(T(-10), '12:00'), 'vacation', start, sixWorkingDaysFrom(start), null)
    await at(localAt(T(-8), '08:50'), () => absences.cancel(actor('alm-1'), id))
  }
  // Aprobadas a futuro.
  {
    const start = mondayOf(T(22))
    const id = await requestAbsence('alm-3', localAt(T(-15), '09:00'), 'vacation', start, sixWorkingDaysFrom(start), null)
    await decideAbsence('sup-alm', localAt(T(-14), '10:00'), id, 'approve')
    await decideAbsence('dev-rrhh', localAt(T(-14), '13:00'), id, 'approve')
  }
  // Ajuste manual de saldo por RRHH.
  await at(localAt(T(-7), '12:00'), () =>
    absenceReview.adjust(actor('dev-rrhh'), ids.get('oym-4')!, { days: 2, reason: 'Días compensatorios por guardias en el parque durante la temporada de lluvias.' }, TZ),
  )

  // --- 7. Parte de Horas --------------------------------------------------------------------
  console.log('Parte de Horas (4 semanas)…')
  const holidays = new Set(
    (await pool.request().query<{ d: DateKey }>('SELECT CONVERT(char(10), holiday_date, 23) AS d FROM holidays')).recordset.map((r) => r.d),
  )
  const thisMonday = mondayOf(TODAY)
  const weeks = [-3, -2, -1, 0].map((n) => addDays(thisMonday, n * 7))
  const firstDay = weeks[0]!

  const roster: { key: string; supervisor: string; projects: number[]; field: boolean; saturdays: boolean }[] = []
  for (const person of [...everyone, { key: 'hired-1', supervisor: 'dev-supervisor', clocks: true, department: 'Operación y Mantenimiento' as Department }]) {
    if (!person.clocks || !person.supervisor) continue
    const projects =
      person.department === 'Ingeniería' ? ENGINEERING : person.department === 'Almacén y Logística' ? LOGISTICS : FIELD
    roster.push({
      key: person.key,
      supervisor: person.supervisor,
      projects,
      field: person.department === 'Operación y Mantenimiento',
      saturdays: person.department !== 'Ingeniería',
    })
  }
  const hiredFrom = (
    await pool.request().input('id', sql.Int, ids.get('hired-1')!).query<{ d: DateKey }>('SELECT CONVERT(char(10), hire_date, 23) AS d FROM employees WHERE id = @id')
  ).recordset[0]!.d

  const COMMENTS = [
    'Limpieza de módulos en la sección B.',
    'Cambio de fusibles en caja combinadora 12.',
    'Revisión de inversor 3 por alarma de aislamiento.',
    'Inventario de refacciones.',
    'Apoyo en recepción de material.',
    'Visita técnica con el cliente.',
    'Capacitación de seguridad (LOTO).',
  ]
  // Quién trabaja el festivo y el domingo de la demostración.
  const holidayWorkers = new Set(['oym-1', 'oym-4', 'dev-colaborador-completo'])
  const sundayWorker = 'oym-3'

  for (const member of roster) {
    const employeeId = ids.get(member.key)!
    const absent = absenceDays.get(member.key) ?? new Set<DateKey>()
    for (let day = firstDay; day <= TODAY; day = addDays(day, 1)) {
      const wd = weekdayOf(day)
      if (member.key === 'hired-1' && day < hiredFrom) continue
      if (absent.has(day)) continue
      // Hoy el «Colaborador de Prueba» aún no ficha: así se puede enseñar el fichaje en vivo.
      if (day === TODAY && member.key === 'dev-colaborador') continue
      let start: number
      let end: number
      if (holidays.has(day)) {
        if (!holidayWorkers.has(member.key)) continue
        start = between(8 * 60, 8 * 60 + 15)
        end = between(14 * 60, 15 * 60)
      } else if (wd === 0) {
        if (member.key !== sundayWorker || day !== addDays(weeks[1]!, 6)) continue
        start = 9 * 60
        end = 14 * 60 + between(0, 20)
      } else if (wd === 6) {
        if (!member.saturdays || !chance(member.field ? 0.45 : 0.3)) continue
        start = between(7 * 60 + 50, 8 * 60 + 10)
        end = between(13 * 60, 14 * 60)
      } else {
        start = between(7 * 60 + 40, 8 * 60 + 20)
        // Casi siempre 8–9 h; a veces se alarga (horas extra).
        end = start + (chance(0.25) ? between(9 * 60 + 30, 11 * 60) : between(8 * 60, 9 * 60 + 15))
      }
      const projectId = chance(0.8) ? member.projects[0]! : pick(member.projects)
      const input = parseClockIn({
        projectId,
        shiftType: chance(0.06) ? 'inactiva' : 'activa',
        perDiem: member.field && projectId !== OFFICE && chance(0.55),
        comment: chance(0.18) ? pick(COMMENTS) : null,
      })
      clock.now = localAt(day, hhmm(start))
      await timesheet.clockIn(employeeId, TZ, input)
      // La jornada de hoy sigue abierta.
      if (day === TODAY) continue
      clock.now = localAt(day, hhmm(end))
      await timesheet.clockOut(employeeId, TZ)
    }
  }
  // Las jornadas se crearon con el reloj simulado, pero sus marcas de alta van con la hora real.
  await pool.request().query('UPDATE time_entries SET created_at = clock_in, updated_at = COALESCE(clock_out, clock_in)')

  const entryIds = async (key: string, from: DateKey, to: DateKey): Promise<{ id: number; workDate: DateKey }[]> =>
    (
      await pool
        .request()
        .input('employeeId', sql.Int, ids.get(key)!)
        .input('from', sql.Date, from)
        .input('to', sql.Date, to)
        .query<{ id: number; workDate: DateKey }>(`
          SELECT id, CONVERT(char(10), work_date, 23) AS workDate FROM time_entries
          WHERE employee_id = @employeeId AND work_date BETWEEN @from AND @to ORDER BY work_date`)
    ).recordset
  const approveWeek = (member: { key: string; supervisor: string }, week: DateKey, when: Date) =>
    at(when, () => team.approve(actor(member.supervisor), ids.get(member.key)!, week))

  // Semanas -3 y -2: aprobadas (una pasó antes por un rechazo y su corrección).
  for (const [n, week] of weeks.slice(0, 2).entries()) {
    for (const [i, member] of roster.entries()) {
      const days = await entryIds(member.key, week, addDays(week, 6))
      if (days.length === 0) continue
      const decidedAt = localAt(addDays(week, 7 + (i % 2)), hhmm(9 * 60 + 5 * i))
      if (n === 1 && member.key === 'oym-2') {
        const wrong = days[Math.min(2, days.length - 1)]!
        await at(decidedAt, () =>
          team.reject(actor(member.supervisor), ids.get(member.key)!, week, {
            rejectedEntryIds: [wrong.id],
            reason: 'Ese día estuviste en el parque Navojoa, no en la oficina: corrige la analítica.',
          }),
        )
        const fixedProject = member.projects.find((p) => p !== OFFICE) ?? member.projects[0]!
        await at(localAt(addDays(week, 8), '19:10'), () => timesheet.correctOwnEntry(ids.get(member.key)!, wrong.id, { projectId: fixedProject, perDiem: true }))
        await at(localAt(addDays(week, 8), '19:12'), () => timesheet.sendCorrection(actor(member.key), week, 'Corregida la analítica; añadí la dieta de ese día.'))
        await approveWeek(member, week, localAt(addDays(week, 9), '08:40'))
        continue
      }
      await approveWeek(member, week, decidedAt)
    }
  }

  // Semana -1: unas aprobadas, otras pendientes, una corregida y otra rechazada.
  {
    const week = weeks[2]!
    const approveNow = new Set(['oym-1', 'oym-4', 'dev-colaborador-completo', 'alm-1', 'alm-3', 'ing-3'])
    for (const [i, member] of roster.entries()) {
      const days = await entryIds(member.key, week, addDays(week, 6))
      if (days.length === 0) continue
      const decidedAt = localAt(addDays(week, 7), hhmm(9 * 60 + 7 * i))
      if (member.key === 'oym-3') {
        // Rechazada y corregida: el supervisor la verá como «Corregida».
        const wrong = days[1]!
        await at(decidedAt, () =>
          team.reject(actor(member.supervisor), ids.get(member.key)!, week, {
            rejectedEntryIds: [wrong.id],
            reason: 'La salida del martes no cuadra con la bitácora del parque (salimos a las 17:30).',
          }),
        )
        const fixedOut = localAt(wrong.workDate, '17:30')
        await at(localAt(addDays(week, 7), '20:05'), () => timesheet.correctOwnEntry(ids.get(member.key)!, wrong.id, { clockOut: fixedOut }))
        await at(localAt(addDays(week, 7), '20:07'), () => timesheet.sendCorrection(actor(member.key), week, 'Tienes razón, ya ajusté la salida.'))
      } else if (member.key === 'alm-2') {
        // Rechazada, sin corregir todavía.
        const wrong = days[0]!
        await at(decidedAt, () =>
          team.reject(actor(member.supervisor), ids.get(member.key)!, week, {
            rejectedEntryIds: [wrong.id],
            reason: 'El lunes estabas en el almacén de Hermosillo: revisa la analítica.',
          }),
        )
      } else if (approveNow.has(member.key)) {
        await approveWeek(member, week, decidedAt)
      }
    }
  }
  // Una corrección hecha por el supervisor (queda en el historial de la semana -1).
  {
    const days = await entryIds('ing-1', weeks[2]!, addDays(weeks[2]!, 6))
    const day = days[days.length - 1]
    if (day) {
      await at(localAt(addDays(weeks[2]!, 7), '12:30'), () =>
        team.correct(actor('sup-ing'), day.id, { clockOut: localAt(day.workDate, '18:00') }),
      )
    }
  }

  // --- 8. Bajas -----------------------------------------------------------------------------
  console.log('Bajas…')
  const survey = (q: number, p: number, a: number, t: number, s: number) => ({ quality: q, proactivity: p, attendance: a, teamwork: t, safety: s })
  const newTermination = async (who: string, created: Date, data: { employee: string; type: string; effective: DateKey; reason: string; survey: ReturnType<typeof survey> }) =>
    (
      await at(created, () =>
        terminations.create(
          actor(who),
          parseTermination({ employeeId: ids.get(data.employee)!, type: data.type, effectiveDate: data.effective, reason: data.reason, survey: data.survey }),
          TZ,
        ),
      )
    ).id

  // a) Cerrada: despido aprobado por Dirección, adeudos, RRHH e IT atendido.
  {
    const created = weekdayFrom(T(-42))
    const id = await newTermination('dev-rrhh', localAt(created, '10:00'), {
      employee: 'baja-cerrada', type: 'despido', effective: weekdayFrom(addDays(created, 7)),
      reason: 'Faltas injustificadas reiteradas (5 en el último mes) pese a dos actas administrativas.', survey: survey(2, 2, 1, 3, 3),
    })
    await at(localAt(addDays(created, 1), '12:00'), () => terminations.decideDirection(actor('dev-direccion'), id, 'approve'))
    await at(localAt(addDays(created, 2), '10:00'), () => terminations.checkDebt(actor('dev-controlling'), id, 'controlling', { hasDebt: false, detail: null }))
    await at(localAt(addDays(created, 2), '13:00'), () => terminations.checkDebt(actor('dev-almacen'), id, 'almacen', { hasDebt: true, detail: 'No ha devuelto el radio portátil ni el arnés de seguridad.' }))
    await at(localAt(addDays(created, 6), '11:00'), () => terminations.process(actor('dev-rrhh'), id, 'Entregó el equipo el día de su finiquito; Almacén lo confirmó.'))
    await at(localAt(addDays(created, 7), '09:30'), () => terminations.markItDone(actor('dev-it'), id))
  }
  // b) Procesada, pendiente de IT.
  {
    const created = weekdayFrom(T(-13))
    const id = await newTermination('dev-supervisor', localAt(created, '16:00'), {
      employee: 'baja-it', type: 'renuncia', effective: weekdayFrom(addDays(created, 6)),
      reason: 'Renuncia voluntaria: se cambia de ciudad por motivos familiares.', survey: survey(4, 4, 5, 5, 4),
    })
    await at(localAt(addDays(created, 1), '10:00'), () => terminations.checkDebt(actor('dev-controlling'), id, 'controlling', { hasDebt: false, detail: null }))
    await at(localAt(addDays(created, 1), '11:30'), () => terminations.checkDebt(actor('dev-almacen'), id, 'almacen', { hasDebt: false, detail: null }))
    await at(localAt(addDays(created, 5), '13:00'), () => terminations.process(actor('dev-rrhh'), id, null))
  }
  // c) Término de contrato, pendiente de RRHH.
  {
    const created = weekdayFrom(T(-6))
    const id = await newTermination('sup-ing', localAt(created, '12:00'), {
      employee: 'ing-4', type: 'termino_contrato', effective: weekdayFrom(addDays(created, 10)),
      reason: 'Concluye el proyecto para el que fue contratada; no hay continuidad presupuestada.', survey: survey(5, 4, 5, 5, 5),
    })
    await at(localAt(addDays(created, 1), '09:00'), () => terminations.checkDebt(actor('dev-controlling'), id, 'controlling', { hasDebt: false, detail: null }))
    await at(localAt(addDays(created, 2), '17:00'), () => terminations.checkDebt(actor('dev-almacen'), id, 'almacen', { hasDebt: false, detail: null }))
  }
  // d) Renuncia en validación de adeudos: Controlling ya respondió (con adeudo), Almacén no.
  {
    const created = weekdayFrom(T(-3))
    const id = await newTermination('dev-supervisor', localAt(created, '09:30'), {
      employee: 'oym-6', type: 'renuncia', effective: weekdayFrom(addDays(created, 12)),
      reason: 'Renuncia voluntaria: recibió una oferta en otra empresa del sector.', survey: survey(4, 3, 4, 4, 5),
    })
    await at(localAt(addDays(created, 1), '10:15'), () =>
      terminations.checkDebt(actor('dev-controlling'), id, 'controlling', { hasDebt: true, detail: 'Anticipo de viáticos de $2,350 pendiente de comprobar.' }),
    )
  }
  // e) Despido pendiente de Dirección.
  await newTermination('sup-alm', localAt(T(-1), '11:00'), {
    employee: 'alm-3', type: 'despido', effective: weekdayFrom(T(8)),
    reason: 'Accidente de tránsito con la unidad de reparto por exceso de velocidad (segundo incidente en el año).', survey: survey(3, 3, 4, 3, 1),
  })
  // f) Cancelada por quien la pidió.
  {
    const id = await newTermination('dev-supervisor', localAt(T(-9), '10:00'), {
      employee: 'oym-5', type: 'renuncia', effective: weekdayFrom(T(5)),
      reason: 'Renuncia por estudios de posgrado.', survey: survey(5, 5, 5, 5, 5),
    })
    await at(localAt(T(-8), '09:00'), () => terminations.cancel(actor('dev-supervisor'), id))
  }

  // --- 9. Buzón de Quejas -------------------------------------------------------------------
  console.log('Buzón de Quejas…')
  const complaint = async (when: Date, type: string, department: Department | null, description: string) => {
    const view = await at(when, () =>
      complaints.submitAnonymous(parseComplaintSubmission({ reportType: type, departmentId: department ? deptId(department) : null, description })),
    )
    return (await pool.request().input('folio', sql.NVarChar(20), view.folio).query<{ id: number }>('SELECT id FROM complaint_reports WHERE folio = @folio')).recordset[0]!.id
  }
  const attend = (who: 'dev-rrhh' | 'dev-etica', when: Date, id: number, status: string, resolution: string | null) =>
    at(when, () => complaints.updateStatus(viewer(who), id, parseComplaintUpdate({ status, resolution })))

  {
    const id = await complaint(localAt(T(-30), '21:14'), 'denuncia_seguridad', 'Operación y Mantenimiento', 'En el parque de Navojoa las escaleras de acceso a la subestación tienen un peldaño roto desde hace dos semanas. Ya se reportó de palabra y nadie lo ha reparado.')
    await attend('dev-etica', localAt(T(-29), '09:30'), id, 'en_investigacion', 'Se pidió a O&M una inspección de la subestación.')
    await attend('dev-rrhh', localAt(T(-26), '12:00'), id, 'atendido', 'Se sustituyó la escalera completa y se añadió al checklist mensual de seguridad. Gracias por reportarlo.')
  }
  {
    const id = await complaint(localAt(T(-18), '13:05'), 'sugerencia', null, 'Sería útil que el comedor de la oficina tuviera un horario escalonado; a las 14:00 no hay lugar para todos.')
    await attend('dev-rrhh', localAt(T(-15), '10:00'), id, 'atendido', 'Desde el próximo lunes habrá dos turnos de comida: 13:30 y 14:30.')
  }
  {
    const id = await complaint(localAt(T(-9), '22:40'), 'denuncia_etica', 'Almacén y Logística', 'Un proveedor de refacciones ofreció regalos a cambio de priorizar sus pedidos. No sé si alguien los aceptó, pero me pareció importante avisar.')
    await attend('dev-etica', localAt(T(-8), '08:45'), id, 'en_investigacion', null)
  }
  {
    const id = await complaint(localAt(T(-20), '18:00'), 'queja', 'Administración y Finanzas', 'Los reembolsos de viáticos tardan más de un mes en pagarse.')
    await attend('dev-rrhh', localAt(T(-6), '11:00'), id, 'archivado', 'Duplicado del caso ya atendido sobre reembolsos; se archiva.')
  }
  await complaint(localAt(T(-2), '20:30'), 'queja', 'Operación y Mantenimiento', 'La camioneta asignada a la cuadrilla 2 no tiene aire acondicionado y en el parque llegamos a 45 °C.')
  await complaint(localAt(T(-1), '07:55'), 'sugerencia', 'Recursos Humanos', 'Propongo que la capacitación de primeros auxilios se repita cada año y no solo al ingresar.')

  // --- 10. Onboarding (catálogo de materiales) ------------------------------------------------
  console.log('Materiales de onboarding…')
  const MATERIALS: { title: string; url: string; description?: string; profile?: ProfileKey }[] = [
    { title: 'Bienvenida a Revergy', url: 'https://revergy.sharepoint.example/onboarding/bienvenida.mp4', description: 'Video de 10 minutos con la historia, los valores y los proyectos de la empresa.' },
    { title: 'Reglamento interior de trabajo', url: 'https://revergy.sharepoint.example/rh/reglamento-interior.pdf', description: 'Lectura obligatoria: horarios, permisos y sanciones.' },
    { title: 'Código de ética y conducta', url: 'https://revergy.sharepoint.example/etica/codigo-de-etica.pdf', description: 'Incluye cómo usar el Buzón de Quejas anónimo.' },
    { title: 'Aviso de privacidad para colaboradores', url: 'https://revergy.sharepoint.example/rh/aviso-privacidad.pdf' },
    { title: 'Procedimiento de bloqueo y etiquetado (LOTO)', url: 'https://revergy.sharepoint.example/oym/loto.pdf', description: 'Obligatorio antes de intervenir cualquier equipo energizado.', profile: 'tecnico' },
    { title: 'Manual de inversores centrales', url: 'https://revergy.sharepoint.example/oym/manual-inversores.pdf', profile: 'tecnico' },
    { title: 'Uso del parte de horas desde el móvil', url: 'https://revergy.sharepoint.example/oym/parte-de-horas.mp4', description: 'Cómo fichar entrada y salida y corregir un día rechazado.', profile: 'tecnico' },
    { title: 'Guía del sistema SCADA', url: 'https://revergy.sharepoint.example/oym/guia-scada.pdf', profile: 'scada' },
    { title: 'Estándares de planos y memorias de cálculo', url: 'https://revergy.sharepoint.example/ing/estandares.pdf', profile: 'ingeniero' },
    { title: 'Control de inventarios y requisiciones', url: 'https://revergy.sharepoint.example/alm/inventarios.pdf', profile: 'almacenista' },
  ]
  for (const [index, material] of MATERIALS.entries()) {
    await at(localAt(T(-30 + index), '10:00'), () =>
      onboarding.createMaterial(
        viewer('dev-rrhh'),
        parseMaterial({ title: material.title, url: material.url, description: material.description ?? null, jobProfileId: material.profile ? profileIds.get(material.profile)! : null }),
      ),
    )
  }

  clock.now = new Date()
}

// Ejecución directa: npm run db:seed-demo (local) o npm run db:seed-demo:prod (Azure).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const production = process.argv.includes('--produccion')
  const confirmed = process.argv.find((arg) => arg.startsWith('--confirmar='))?.slice('--confirmar='.length)
  const config = loadConfig()
  if (!config.db) {
    console.error('No hay base de datos configurada (faltan las variables DB_SERVER, DB_NAME, DB_USER y DB_PASSWORD).')
    process.exit(1)
  }
  const isAzure = /database\.windows\.net$/i.test(config.db.server)
  if (production) {
    if (!isAzure) {
      console.error('--produccion es solo para la base de Azure SQL.')
      process.exit(1)
    }
    if (confirmed !== config.db.database) {
      console.error(
        `Esto BORRA todos los datos de ${config.db.server}/${config.db.database}. ` +
          `Para confirmarlo añade --confirmar=${config.db.database}`,
      )
      process.exit(1)
    }
    console.log(`Cargando la demostración en PRODUCCIÓN: ${config.db.server}/${config.db.database}`)
  } else {
    if (!config.devAuth) {
      console.error('En local la demostración exige DEV_AUTH=true.')
      process.exit(1)
    }
    if (isAzure) {
      console.error('Para Azure SQL usa npm run db:seed-demo:prod (con --confirmar=<base>).')
      process.exit(1)
    }
  }
  try {
    await run(config.db)
    console.log(`Demostración cargada (fechas relativas a hoy, ${TODAY}).`)
  } finally {
    await closePool()
  }
}
