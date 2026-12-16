import { writeFileSync } from 'node:fs'
import path from 'node:path'
import sql from 'mssql'
import { createAbsenceReviewService } from '../absences/review.js'
import { parseAnnouncement } from '../announcements/rules.js'
import { createAnnouncementService } from '../announcements/service.js'
import { createAbsenceService, parseAbsence } from '../absences/service.js'
import { createApprovalService } from '../approvals/service.js'
import type { Actor } from '../auth/employee.js'
import type { Role } from '../auth/types.js'
import { parseEvent } from '../calendar/rules.js'
import { createCalendarService } from '../calendar/service.js'
import { createComplaintService } from '../complaints/service.js'
import { parseComplaintSubmission, parseComplaintUpdate } from '../complaints/rules.js'
import { loadConfig, type DbConfig } from '../config/env.js'
import { parseDocument } from '../documents/rules.js'
import { createDocumentService } from '../documents/service.js'
import { parseFaq } from '../faqs/rules.js'
import { createFaqService } from '../faqs/service.js'
import { parseAddCandidate, parseEvaluation, parseHiring } from '../hiring/rules.js'
import { createHiringService } from '../hiring/service.js'
import { parseMaterial } from '../onboarding/rules.js'
import { createOnboardingService } from '../onboarding/service.js'
import { parseJobProfile } from '../profiles/rules.js'
import { createJobProfileService } from '../profiles/service.js'
import { parseTermination } from '../terminations/rules.js'
import { createTerminationService } from '../terminations/service.js'
import { createTimesheetService, parseClockIn } from '../timesheet/service.js'
import { createTeamService } from '../timesheet/team.js'
import { DATA_TABLES } from './dataTables.js'
import { buildStaffSql } from './importStaffSql.js'
import { closePool, getPool } from './pool.js'
import { planStaff, readExcelCsv } from './staffImport.js'

// DATOS DE PRUEBA SOBRE EL PERSONAL REAL (decisión del usuario, 2026-12-09): solicitudes y
// movimientos en todos los módulos para probar la app en producción con los 65 empleados reales.
//
//   npm run db:staff-test --prefix api
//
// 1. Carga en la base LOCAL el personal real (data/personal.csv y data/autorizaciones.csv, igual que
//    data/carga_personal.sql) y lo GUARDA: la base local queda como producción. Se pierden la demo y
//    los usuarios de prueba; se recuperan con npm run db:seed-demo.
// 2. Genera los movimientos con los servicios de la app y un reloj simulado (fechas relativas a hoy).
// 3. Escribe en data/ (ignorada por git: lleva nombres reales):
//    - pruebas_personal.sql: BORRA en producción los movimientos (fichajes, solicitudes, vacantes,
//      bajas, buzón, perfiles, materiales, calendario, comunicados, formatos y políticas y preguntas
//      frecuentes) e inserta los de prueba. No toca empleados, departamentos,
//      analíticas ni festivos: los empleados se enlazan por nombre, los departamentos por nombre y
//      las analíticas por código.
//    - limpiar_pruebas.sql: borra esos mismos movimientos y deja solo el personal y los catálogos.
//    Los dos terminan en ROLLBACK: se cambia la última línea por COMMIT para guardar.
//
// Reglas (decisiones del usuario): ningún empleado cambia (las bajas se quedan antes de procesarse
// y las vacantes con candidato elegido, sin contratar); deciden personas reales por su puesto; los
// textos libres empiezan por «PRUEBA» para que nadie los tome por reales.

const TZ = 'America/Mexico_City'
const TZ_OFFSET = '-06:00'

/** Quién decide en cada rol (número de empleado del archivo de personal). */
const ROLE_HOLDERS = { rrhh: '478', direccion: '562', controlling: '526', almacen: '608' } as const

type DateKey = string

const addDays = (date: DateKey, days: number): DateKey => {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
const weekdayOf = (date: DateKey): number => new Date(`${date}T00:00:00Z`).getUTCDay()
const mondayOf = (date: DateKey): DateKey => addDays(date, -((weekdayOf(date) + 6) % 7))
const localAt = (date: DateKey, time: string): Date => new Date(`${date}T${time}:00${TZ_OFFSET}`)
const weekdayFrom = (date: DateKey): DateKey => {
  let day = date
  while (weekdayOf(day) === 0 || weekdayOf(day) === 6) day = addDays(day, 1)
  return day
}
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const T = (offset: number): DateKey => addDays(TODAY, offset)
const hhmm = (minutes: number): string => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`

// Pseudoaleatorio con semilla fija: sale igual cada vez.
let rngState = 20261209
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

interface Person {
  id: number
  number: string | null
  name: string
  email: string | null
  departmentId: number | null
  department: string | null
  projectId: number | null
  supervisorId: number | null
  hireDate: DateKey | null
  jobTitle: string | null
}

const clock = { now: new Date() }
const now = () => clock.now
const skipped: string[] = []

async function generate(db: DbConfig): Promise<void> {
  const pool = await getPool(db)

  const stampSql = (
    await pool.request().query<{ tableName: string; columnName: string }>(`
      SELECT t.name AS tableName, c.name AS columnName FROM sys.columns AS c
      JOIN sys.tables AS t ON t.object_id = c.object_id
      JOIN sys.types AS ty ON ty.user_type_id = c.user_type_id
      WHERE ty.name IN ('datetime2', 'datetime') AND t.name <> 'schema_migrations'`)
  ).recordset
    .map((c) => `UPDATE [${c.tableName}] SET [${c.columnName}] = @at WHERE [${c.columnName}] >= @start;`)
    .join('\n')
  /** Ejecuta una acción como si ocurriera en `when` (también las marcas de hora del servidor). */
  async function at<R>(when: Date, action: () => Promise<R>): Promise<R> {
    clock.now = when
    const start = (await pool.request().query<{ start: Date }>('SELECT DATEADD(second, -1, CAST(SYSUTCDATETIME() AS datetime2(0))) AS start')).recordset[0]!.start
    const result = await action()
    await pool.request().input('start', sql.DateTime2(0), start).input('at', sql.DateTime2(0), when).query(stampSql)
    return result
  }
  /** Un caso que no se puede generar (p. ej. por las reglas de vacaciones en la fecha de hoy) se salta y se avisa. */
  async function scenario(name: string, action: () => Promise<void>): Promise<void> {
    try {
      await action()
    } catch (error) {
      skipped.push(`${name}: ${error instanceof Error ? error.message : String(error)}`)
    }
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
  const calendar = createCalendarService(db)
  const announcements = createAnnouncementService(db)
  const documents = createDocumentService(db)
  const faqs = createFaqService(db)

  // --- Personal -----------------------------------------------------------------------------
  const people = (
    await pool.request().query<Person>(`
      SELECT e.id, e.employee_number AS number, e.full_name AS name, e.email, e.department_id AS departmentId,
             d.name AS department, e.project_id AS projectId, e.supervisor_id AS supervisorId,
             CONVERT(char(10), e.hire_date, 23) AS hireDate, e.job_title AS jobTitle
      FROM employees AS e LEFT JOIN departments AS d ON d.id = e.department_id
      WHERE e.is_active = 1 ORDER BY e.full_name`)
  ).recordset
  const byNumber = new Map(people.map((p) => [p.number, p]))
  const person = (number: string): Person => {
    const found = byNumber.get(number)
    if (!found) throw new Error(`no está el empleado ${number}`)
    return found
  }
  const roleActor = (role: keyof typeof ROLE_HOLDERS): Actor => ({ employeeId: person(ROLE_HOLDERS[role]).id, roles: ['colaborador', role as Role] })
  const supervisorActor = (id: number): Actor => ({ employeeId: id, roles: ['colaborador', 'supervisor'] })
  const supervisorOf = (p: Person): Actor => {
    if (p.supervisorId === null) throw new Error(`${p.number} no tiene supervisor`)
    return supervisorActor(p.supervisorId)
  }
  const rrhh = roleActor('rrhh')
  const direccion = roleActor('direccion')
  const rrhhPerson = person(ROLE_HOLDERS.rrhh)
  const rrhhViewer = { name: rrhhPerson.name, email: rrhhPerson.email ?? '', roles: ['colaborador', 'rrhh'] as Role[] }

  const departmentId = (name: string): number => {
    const found = people.find((p) => p.department === name)?.departmentId
    if (!found) throw new Error(`no está el departamento ${name}`)
    return found
  }
  // Analítica de cada persona: la suya; si no tiene, la más usada en su departamento.
  const fallbackProject = (await pool.request().query<{ id: number }>('SELECT TOP 1 id FROM projects WHERE is_active = 1 ORDER BY code')).recordset[0]!.id
  const projectOf = (p: Person): number => {
    if (p.projectId !== null) return p.projectId
    const counts = new Map<number, number>()
    for (const other of people) if (other.department === p.department && other.projectId !== null) counts.set(other.projectId, (counts.get(other.projectId) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? fallbackProject
  }
  const isField = (p: Person): boolean => /O&M/i.test(p.department ?? '')

  const holidays = new Set((await pool.request().query<{ d: DateKey }>('SELECT CONVERT(char(10), holiday_date, 23) AS d FROM holidays')).recordset.map((r) => r.d))
  const sixWorkingDaysFrom = (start: DateKey): DateKey => {
    let day = start
    for (let counted = 0; ; day = addDays(day, 1)) {
      if (weekdayOf(day) !== 0 && !holidays.has(day)) counted += 1
      if (counted === 6) return day
    }
  }

  // --- Perfiles de puesto (puestos reales: «Mi perfil» los encuentra por el nombre del puesto) ----
  console.log('Perfiles de puesto…')
  const profileIds = new Map<string, number>()
  const PROFILES: { title: string; department: string; data: Record<string, unknown> }[] = [
    {
      title: 'Técnico auxiliar O&M', department: 'WIND O&M',
      data: {
        area: 'Operación y mantenimiento eólico', reportsTo: 'Líder Técnico', hierarchyLevel: 'Técnico',
        objective: 'PRUEBA: apoyar en el mantenimiento preventivo y correctivo de los aerogeneradores con seguridad.',
        mainFunctions: '1. Apoyar al técnico especialista en las rutinas de mantenimiento.\n2. Preparar herramienta y material.\n3. Cumplir los procedimientos de seguridad (trabajo en altura, LOTO).',
        education: 'Técnico en electricidad, mecánica o afín', experience: 'No indispensable', technicalKnowledge: 'Herramienta manual y eléctrica; nociones de electricidad',
        workSchedule: 'Según el rol de turnos del parque', location: 'Parques eólicos de Oaxaca', travelRequired: 'Sí', occupationalRisks: 'Trabajo en altura y riesgo eléctrico',
      },
    },
    {
      title: 'Técnico especialista O&M', department: 'WIND O&M',
      data: {
        area: 'Operación y mantenimiento eólico', reportsTo: 'Líder Técnico', hierarchyLevel: 'Técnico',
        objective: 'PRUEBA: ejecutar el mantenimiento de los aerogeneradores y diagnosticar fallas.',
        mainFunctions: '1. Ejecutar mantenimientos preventivos y correctivos.\n2. Diagnosticar fallas eléctricas y mecánicas.\n3. Registrar cada intervención.',
        education: 'Técnico o ingeniería eléctrica, mecánica o electromecánica', experience: '2 años en mantenimiento de aerogeneradores', technicalKnowledge: 'Sistemas eléctricos de media tensión, hidráulica, torque y tensionado',
        workSchedule: 'Según el rol de turnos del parque', location: 'Parques eólicos de Oaxaca', travelRequired: 'Sí', occupationalRisks: 'Trabajo en altura y riesgo eléctrico',
      },
    },
    {
      title: 'Lider Tecnico', department: 'WIND O&M',
      data: {
        area: 'Operación y mantenimiento eólico', reportsTo: 'Jefe de Parque', hierarchyLevel: 'Supervisión',
        objective: 'PRUEBA: coordinar la cuadrilla de mantenimiento y validar su parte de horas.',
        mainFunctions: '1. Organizar los trabajos diarios de la cuadrilla.\n2. Validar el parte de horas semanal.\n3. Reportar avances e incidencias al Jefe de Parque.',
        education: 'Ingeniería o técnico superior en electromecánica', experience: '4 años en O&M, 1 coordinando personal', technicalKnowledge: 'Mantenimiento de aerogeneradores, planeación de trabajos, seguridad industrial',
      },
    },
    {
      title: 'Jefe de Parque', department: 'PV O&M',
      data: {
        area: 'Operación y mantenimiento fotovoltaico', reportsTo: 'Dirección', hierarchyLevel: 'Jefatura',
        objective: 'PRUEBA: asegurar la operación y la disponibilidad del parque con cero accidentes.',
        mainFunctions: '1. Planear el mantenimiento del parque.\n2. Supervisar al personal y a los contratistas.\n3. Reportar indicadores al cliente.',
        education: 'Ingeniería eléctrica o afín', experience: '5 años en O&M de plantas de generación', technicalKnowledge: 'Media tensión, SCADA, gestión del mantenimiento',
      },
    },
    {
      title: 'Supervisor ESHQ', department: 'HSQE',
      data: {
        area: 'Seguridad, salud, calidad y medio ambiente', reportsTo: 'Manager HSQE México', hierarchyLevel: 'Supervisión',
        objective: 'PRUEBA: vigilar el cumplimiento de las normas de seguridad en campo.',
        mainFunctions: '1. Inspeccionar los trabajos en campo.\n2. Impartir pláticas de seguridad.\n3. Investigar incidentes.',
        education: 'Ingeniería industrial, ambiental o afín', experience: '2 años en seguridad industrial', technicalKnowledge: 'NOM-STPS, análisis de riesgos, investigación de incidentes',
      },
    },
  ]
  for (const [index, profile] of PROFILES.entries()) {
    await scenario(`Perfil «${profile.title}»`, async () => {
      const created = await at(localAt(T(-60 + index), '10:00'), () =>
        profiles.create(rrhhViewer, parseJobProfile({ ...profile.data, title: profile.title, departmentId: departmentId(profile.department) })),
      )
      profileIds.set(profile.title, created.id)
    })
  }

  // --- Onboarding (catálogo) ----------------------------------------------------------------
  console.log('Materiales de onboarding…')
  const MATERIALS: { title: string; url: string; description?: string; profile?: string }[] = [
    { title: 'PRUEBA · Bienvenida a Revergy', url: 'https://example.com/prueba/bienvenida', description: 'Material de prueba: video de bienvenida.' },
    { title: 'PRUEBA · Reglamento interior de trabajo', url: 'https://example.com/prueba/reglamento' },
    { title: 'PRUEBA · Código de ética y Buzón de Quejas', url: 'https://example.com/prueba/codigo-etica' },
    { title: 'PRUEBA · Trabajo en altura', url: 'https://example.com/prueba/trabajo-en-altura', profile: 'Técnico auxiliar O&M' },
    { title: 'PRUEBA · Manual del aerogenerador', url: 'https://example.com/prueba/manual-aerogenerador', profile: 'Técnico especialista O&M' },
    { title: 'PRUEBA · Uso del parte de horas', url: 'https://example.com/prueba/parte-de-horas', profile: 'Lider Tecnico' },
  ]
  for (const [index, material] of MATERIALS.entries()) {
    await scenario(`Material «${material.title}»`, async () => {
      await at(localAt(T(-40 + index), '10:00'), () =>
        onboarding.createMaterial(
          rrhhViewer,
          parseMaterial({ title: material.title, url: material.url, description: material.description ?? null, jobProfileId: material.profile ? (profileIds.get(material.profile) ?? null) : null }),
        ),
      )
    })
  }

  // --- Vacaciones / Ausentismos -------------------------------------------------------------
  console.log('Vacaciones y ausencias…')
  const absentDays = new Map<number, Set<DateKey>>()
  const markAbsent = (employeeId: number, from: DateKey, to: DateKey) => {
    const set = absentDays.get(employeeId) ?? new Set<DateKey>()
    for (let d = from; d <= to; d = addDays(d, 1)) set.add(d)
    absentDays.set(employeeId, set)
  }
  /**
   * Pide vacaciones de 6 días laborables. Si a la persona no le alcanzan los días (primer año o
   * fuera de los 6 meses), RRHH le ajusta antes el saldo: así se prueba también el ajuste.
   */
  const requestVacation = async (p: Person, created: Date, start: DateKey, comment: string | null): Promise<number> => {
    const end = sixWorkingDaysFrom(start)
    const balance = (await at(created, () => absenceReview.balances(rrhh, TZ))).find((b) => b.employeeId === p.id)?.balance
    const missing = 6 - Math.max(0, balance?.available ?? 0)
    if (missing > 0 || (balance && end > balance.legalUntil && balance.adjustment < 6)) {
      await at(new Date(created.getTime() - 3600_000), () =>
        absenceReview.adjust(rrhh, p.id, { days: 6, reason: 'PRUEBA: días para probar el flujo de vacaciones.' }, TZ),
      )
    }
    return (await at(created, () => absences.create(p.id, parseAbsence({ type: 'vacation', startDate: start, endDate: end, comment }), TZ))).id
  }
  const decide = (who: Actor, when: Date, id: number, decision: 'approve' | 'reject', reason?: string) =>
    at(when, () => absenceReview.decide(who, id, decision, reason))

  await scenario('Vacaciones disfrutadas (supervisor y RRHH)', async () => {
    const p = person('543')
    const start = mondayOf(T(-17))
    const id = await requestVacation(p, localAt(T(-30), '09:10'), start, 'PRUEBA: viaje familiar.')
    await decide(supervisorOf(p), localAt(T(-29), '10:00'), id, 'approve')
    await decide(rrhh, localAt(T(-28), '12:00'), id, 'approve')
    markAbsent(p.id, start, sixWorkingDaysFrom(start))
  })
  await scenario('Vacaciones pendientes del supervisor', async () => {
    await requestVacation(person('48'), localAt(T(-1), '18:20'), mondayOf(T(12)), 'PRUEBA: fin de año con la familia.')
  })
  await scenario('Vacaciones aprobadas por el supervisor, pendientes de RRHH', async () => {
    const p = person('491')
    const id = await requestVacation(p, localAt(T(-4), '13:00'), mondayOf(T(19)), null)
    await decide(supervisorOf(p), localAt(T(-2), '16:45'), id, 'approve')
  })
  await scenario('Vacaciones rechazadas por el supervisor', async () => {
    const p = person('413')
    const id = await requestVacation(p, localAt(T(-8), '11:20'), mondayOf(T(5)), null)
    await decide(supervisorOf(p), localAt(T(-6), '10:10'), id, 'reject', 'PRUEBA: esa semana hay mantenimiento mayor; ¿puedes moverlas?')
  })
  await scenario('Vacaciones canceladas por el colaborador', async () => {
    const p = person('405')
    const id = await requestVacation(p, localAt(T(-10), '12:00'), mondayOf(T(26)), null)
    await at(localAt(T(-9), '08:50'), () => absences.cancel({ employeeId: p.id, roles: ['colaborador'] }, id))
  })
  await scenario('Vacaciones sin supervisor, pendientes de RRHH', async () => {
    await requestVacation(person('551'), localAt(T(-3), '10:00'), mondayOf(T(33)), 'PRUEBA: trámite personal.')
  })
  await scenario('Vacaciones aprobadas y canceladas por RRHH', async () => {
    const p = person('82')
    const id = await requestVacation(p, localAt(T(-12), '09:00'), mondayOf(T(40)), null)
    await decide(rrhh, localAt(T(-11), '13:00'), id, 'approve')
    await at(localAt(T(-5), '10:30'), () => absenceReview.cancelApproved(rrhh, id, 'PRUEBA: se cancelan a petición del colaborador.'))
  })
  await scenario('Vacaciones de Dirección, pendientes de RRHH', async () => {
    await requestVacation(person(ROLE_HOLDERS.direccion), localAt(T(-2), '17:00'), mondayOf(T(47)), null)
  })
  await scenario('Incapacidad aprobada', async () => {
    const p = person('573')
    const start = weekdayFrom(T(-9))
    const id = (await at(localAt(start, '08:30'), () => absences.create(p.id, parseAbsence({ type: 'sick_leave', startDate: start, endDate: addDays(start, 2), comment: 'PRUEBA: incapacidad del IMSS.' }), TZ))).id
    await decide(supervisorOf(p), localAt(start, '11:00'), id, 'approve')
    await decide(rrhh, localAt(addDays(start, 1), '09:30'), id, 'approve')
    markAbsent(p.id, start, addDays(start, 2))
  })
  await scenario('Incapacidad pendiente del supervisor', async () => {
    const p = person('370')
    const start = T(-1)
    await at(localAt(start, '09:00'), () => absences.create(p.id, parseAbsence({ type: 'sick_leave', startDate: start, endDate: T(1), comment: 'PRUEBA: incapacidad por enfermedad general.' }), TZ))
    markAbsent(p.id, start, T(1))
  })

  // --- Contratación -------------------------------------------------------------------------
  console.log('Contratación…')
  const vacancy = async (requester: Person, created: DateKey, data: { title: string; positions: number; reason: string; contract: string; education: string; experience: string; technical: string }) =>
    (
      await at(localAt(created, '09:15'), () =>
        hiring.create(
          supervisorActor(requester.id),
          parseHiring({
            jobProfileId: profileIds.get(data.title) ?? null,
            jobTitle: data.title,
            departmentId: requester.departmentId,
            projectId: projectOf(requester),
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
  const requirements = (title: string) => {
    const p = PROFILES.find((x) => x.title === title)!.data
    return { education: String(p.education), experience: String(p.experience), technical: String(p.technicalKnowledge) }
  }

  await scenario('Vacante abierta con candidatos', async () => {
    const requester = person('597')
    const id = await vacancy(requester, T(-21), { title: 'Técnico auxiliar O&M', positions: 2, reason: 'incremento_actividad', contract: 'proyecto', ...requirements('Técnico auxiliar O&M') })
    const boss = supervisorActor(requester.id)
    await at(localAt(T(-20), '10:30'), () => hiring.approve(rrhh, id, null))
    await at(localAt(T(-19), '12:00'), () => hiring.approve(direccion, id, 'PRUEBA: autorizada.'))
    await at(localAt(T(-19), '15:00'), () => hiring.setFormUrl(rrhh, id, 'https://example.com/prueba/evaluacion-tecnica'))
    const add = async (when: Date, c: Record<string, unknown>) =>
      (await at(when, () => hiring.addCandidate(rrhh, id, parseAddCandidate({ candidate: c })))).candidates!.find((x) => x.fullName === c.fullName)!.linkId
    const c1 = await add(localAt(T(-16), '09:00'), { fullName: 'Candidato Prueba Uno', email: 'candidato1@example.com', phone: '951 000 0001', education: 'Técnico en electromecánica', experience: '2 años en mantenimiento industrial', source: 'bolsa_trabajo', notes: 'PRUEBA: candidato ficticio.' })
    const c2 = await add(localAt(T(-16), '09:30'), { fullName: 'Candidata Prueba Dos', email: 'candidata2@example.com', education: 'Técnico en electricidad', experience: '1 año como electricista', source: 'recomendacion' })
    const c3 = await add(localAt(T(-14), '11:00'), { fullName: 'Candidato Prueba Tres', phone: '951 000 0003', education: 'Bachillerato', experience: 'Ayudante general', source: 'correo' })
    await add(localAt(T(-2), '10:00'), { fullName: 'Candidata Prueba Cuatro', email: 'candidata4@example.com', education: 'Ingeniería en energías renovables', experience: 'Recién egresada', source: 'otro' })
    await at(localAt(T(-13), '09:00'), () => hiring.shortlist(boss, id, c1))
    await at(localAt(T(-13), '09:05'), () => hiring.shortlist(boss, id, c2))
    await at(localAt(T(-13), '09:10'), () => hiring.discard(boss, id, c3, 'PRUEBA: sin formación técnica.'))
    await at(localAt(T(-8), '17:30'), () => hiring.evaluate(rrhh, id, c1, parseEvaluation({ score: 88, comment: 'PRUEBA: buen nivel en seguridad.' })))
    await at(localAt(T(-8), '17:40'), () => hiring.evaluate(rrhh, id, c2, parseEvaluation({ score: 72.5, comment: null })))
    // Elegido para contratar: falta que RRHH lo contrate (no se crea ninguna ficha).
    await at(localAt(T(-6), '10:00'), () => hiring.selectCandidate(boss, id, c1))
  })
  await scenario('Vacante pendiente de Dirección', async () => {
    const id = await vacancy(person('505'), T(-5), { title: 'Técnico especialista O&M', positions: 1, reason: 'sustitucion', contract: 'indefinido', ...requirements('Técnico especialista O&M') })
    await at(localAt(T(-3), '12:15'), () => hiring.approve(rrhh, id, 'PRUEBA: presupuesto validado.'))
  })
  await scenario('Vacante pendiente de RRHH', async () => {
    await vacancy(person('564'), T(-1), { title: 'Auxiliar de compras', positions: 1, reason: 'nuevo', contract: 'determinado', education: 'Licenciatura en administración', experience: '1 año en compras', technical: 'Excel intermedio, ERP' })
  })
  await scenario('Vacante rechazada por Dirección', async () => {
    const id = await vacancy(person('563'), T(-30), { title: 'Supervisor ESHQ', positions: 1, reason: 'nuevo', contract: 'indefinido', ...requirements('Supervisor ESHQ') })
    await at(localAt(T(-29), '10:00'), () => hiring.approve(rrhh, id, null))
    await at(localAt(T(-28), '13:00'), () => hiring.reject(direccion, id, 'PRUEBA: no está en el presupuesto de este año.'))
  })
  await scenario('Vacante cancelada', async () => {
    const requester = person('501')
    const id = await vacancy(requester, T(-12), { title: 'Técnico auxiliar O&M', positions: 3, reason: 'cobertura_vacaciones', contract: 'proyecto', ...requirements('Técnico auxiliar O&M') })
    await at(localAt(T(-12), '15:20'), () => hiring.cancel(supervisorActor(requester.id), id))
  })

  // --- Parte de Horas -----------------------------------------------------------------------
  console.log('Parte de Horas (3 semanas y la actual hasta ayer)…')
  const thisMonday = mondayOf(TODAY)
  const weeks = [-3, -2, -1, 0].map((n) => addDays(thisMonday, n * 7))
  const roster = people.filter((p) => p.supervisorId !== null)
  const COMMENTS = ['PRUEBA: mantenimiento preventivo.', 'PRUEBA: atención de falla.', 'PRUEBA: capacitación de seguridad.', 'PRUEBA: recepción de material.']
  for (const member of roster) {
    const absent = absentDays.get(member.id) ?? new Set<DateKey>()
    const field = isField(member)
    // Hoy no se ficha: la prueba de fichar la hace cada uno en la app.
    for (let day = weeks[0]!; day < TODAY; day = addDays(day, 1)) {
      const wd = weekdayOf(day)
      if ((member.hireDate && day < member.hireDate) || absent.has(day) || holidays.has(day) || wd === 0) continue
      if (wd === 6 && (!field || !chance(0.4))) continue
      const start = wd === 6 ? between(7 * 60 + 50, 8 * 60 + 10) : between(7 * 60 + 40, 8 * 60 + 20)
      const end = wd === 6 ? between(13 * 60, 14 * 60) : start + (chance(0.25) ? between(9 * 60 + 30, 11 * 60) : between(8 * 60, 9 * 60 + 15))
      clock.now = localAt(day, hhmm(start))
      await timesheet.clockIn(
        member.id,
        TZ,
        parseClockIn({ projectId: projectOf(member), shiftType: chance(0.05) ? 'inactiva' : 'activa', perDiem: field && chance(0.5), comment: chance(0.12) ? pick(COMMENTS) : null }),
      )
      clock.now = localAt(day, hhmm(end))
      await timesheet.clockOut(member.id, TZ)
    }
  }
  await pool.request().query('UPDATE time_entries SET created_at = clock_in, updated_at = COALESCE(clock_out, clock_in)')

  const entriesOf = async (employeeId: number, week: DateKey) =>
    (
      await pool.request().input('employeeId', sql.Int, employeeId).input('from', sql.Date, week).input('to', sql.Date, addDays(week, 6))
        .query<{ id: number; workDate: DateKey }>('SELECT id, CONVERT(char(10), work_date, 23) AS workDate FROM time_entries WHERE employee_id = @employeeId AND work_date BETWEEN @from AND @to ORDER BY work_date')
    ).recordset
  // Semanas -3 y -2 aprobadas; en la -2, una pasó antes por un rechazo y su corrección.
  const fixedOnce = roster[3]
  for (const [n, week] of weeks.slice(0, 2).entries()) {
    for (const [i, member] of roster.entries()) {
      await scenario(`Semana ${week} de ${member.number ?? member.name}`, async () => {
        const days = await entriesOf(member.id, week)
        if (days.length === 0) return
        const when = localAt(addDays(week, 7 + (i % 2)), hhmm(9 * 60 + 3 * i))
        if (n === 1 && member === fixedOnce) {
          const wrong = days[Math.min(1, days.length - 1)]!
          await at(when, () => team.reject(supervisorOf(member), member.id, week, { rejectedEntryIds: [wrong.id], reason: 'PRUEBA: revisa la hora de salida de ese día.' }))
          await at(localAt(addDays(week, 8), '19:10'), () => timesheet.correctOwnEntry(member.id, wrong.id, { clockOut: localAt(wrong.workDate, '17:30') }))
          await at(localAt(addDays(week, 8), '19:12'), () => timesheet.sendCorrection({ employeeId: member.id, roles: ['colaborador'] }, week, 'PRUEBA: corregida la salida.'))
        }
        await at(n === 1 && member === fixedOnce ? localAt(addDays(week, 9), '08:40') : when, () => team.approve(supervisorOf(member), member.id, week))
      })
    }
  }
  // Semana -1: la mitad aprobada; una rechazada sin corregir, otra corregida y pendiente; el resto pendiente.
  {
    const week = weeks[2]!
    for (const [i, member] of roster.entries()) {
      await scenario(`Semana ${week} de ${member.number ?? member.name}`, async () => {
        const days = await entriesOf(member.id, week)
        if (days.length === 0) return
        const when = localAt(addDays(week, 7), hhmm(9 * 60 + 4 * i))
        if (i === 1 || i === 2) {
          const wrong = days[0]!
          await at(when, () => team.reject(supervisorOf(member), member.id, week, { rejectedEntryIds: [wrong.id], reason: 'PRUEBA: la analítica de ese día no es la correcta.' }))
          if (i === 2) {
            await at(localAt(addDays(week, 7), '20:05'), () => timesheet.correctOwnEntry(member.id, wrong.id, { perDiem: true }))
            await at(localAt(addDays(week, 7), '20:07'), () => timesheet.sendCorrection({ employeeId: member.id, roles: ['colaborador'] }, week, 'PRUEBA: revisado.'))
          }
        } else if (i % 2 === 0) {
          await at(when, () => team.approve(supervisorOf(member), member.id, week))
        }
      })
    }
    // Una corrección hecha por el supervisor (sale en el historial).
    const corrected = roster[5]
    if (corrected) {
      await scenario('Corrección del supervisor', async () => {
        const day = (await entriesOf(corrected.id, week)).at(-1)
        if (day) await at(localAt(addDays(week, 7), '12:30'), () => team.correct(supervisorOf(corrected), day.id, { clockOut: localAt(day.workDate, '18:00') }))
      })
    }
  }

  // --- Bajas (ninguna se procesa: el empleado sigue activo) -----------------------------------
  console.log('Bajas…')
  const survey = (q: number, p: number, a: number, t: number, s: number) => ({ quality: q, proactivity: p, attendance: a, teamwork: t, safety: s })
  const newTermination = async (who: Actor, created: Date, employee: Person, type: string, reason: string, s: ReturnType<typeof survey>) =>
    (
      await at(created, () =>
        terminations.create(who, parseTermination({ employeeId: employee.id, type, effectiveDate: weekdayFrom(addDays(created.toISOString().slice(0, 10), 10)), reason, survey: s }), TZ),
      )
    ).id
  const controlling = roleActor('controlling')
  const almacen = roleActor('almacen')

  await scenario('Baja pendiente de adeudos (Controlling respondió)', async () => {
    const p = person('600')
    const id = await newTermination(supervisorOf(p), localAt(weekdayFrom(T(-4)), '09:30'), p, 'renuncia', 'PRUEBA DEL SISTEMA: no es una baja real.', survey(4, 3, 4, 4, 5))
    await at(localAt(T(-2), '10:15'), () => terminations.checkDebt(controlling, id, 'controlling', { hasDebt: true, detail: 'PRUEBA: anticipo de viáticos pendiente de comprobar.' }))
  })
  await scenario('Baja por término de contrato, pendiente de RRHH', async () => {
    const p = person('639')
    const id = await newTermination(rrhh, localAt(weekdayFrom(T(-7)), '12:00'), p, 'termino_contrato', 'PRUEBA DEL SISTEMA: no es una baja real.', survey(5, 4, 5, 5, 5))
    await at(localAt(T(-6), '09:00'), () => terminations.checkDebt(controlling, id, 'controlling', { hasDebt: false, detail: null }))
    await at(localAt(T(-5), '17:00'), () => terminations.checkDebt(almacen, id, 'almacen', { hasDebt: false, detail: null }))
  })
  await scenario('Despido pendiente de Dirección', async () => {
    const p = person('577')
    await newTermination(supervisorOf(p), localAt(weekdayFrom(T(-1)), '11:00'), p, 'despido', 'PRUEBA DEL SISTEMA: no es una baja real.', survey(3, 3, 4, 3, 3))
  })
  await scenario('Despido rechazado por Dirección', async () => {
    const p = person('604')
    const id = await newTermination(supervisorOf(p), localAt(weekdayFrom(T(-15)), '10:00'), p, 'despido', 'PRUEBA DEL SISTEMA: no es una baja real.', survey(3, 2, 3, 3, 4))
    await at(localAt(T(-13), '12:00'), () => terminations.decideDirection(direccion, id, 'reject', 'PRUEBA: se acuerda un plan de mejora en lugar de la baja.'))
  })
  await scenario('Baja rechazada por RRHH', async () => {
    const p = person('599')
    const id = await newTermination(supervisorOf(p), localAt(weekdayFrom(T(-11)), '16:00'), p, 'renuncia', 'PRUEBA DEL SISTEMA: no es una baja real.', survey(4, 4, 5, 5, 4))
    await at(localAt(T(-9), '13:00'), () => terminations.reject(rrhh, id, 'PRUEBA: el colaborador retiró su renuncia.'))
  })
  await scenario('Baja cancelada por quien la pidió', async () => {
    const p = person('590')
    const boss = supervisorOf(p)
    const id = await newTermination(boss, localAt(weekdayFrom(T(-9)), '10:00'), p, 'renuncia', 'PRUEBA DEL SISTEMA: no es una baja real.', survey(5, 5, 5, 5, 5))
    await at(localAt(T(-8), '09:00'), () => terminations.cancel(boss, id))
  })

  // --- Buzón de Quejas ----------------------------------------------------------------------
  console.log('Buzón de Quejas…')
  const complaint = async (when: Date, type: string, department: string | null, description: string) => {
    const view = await at(when, () => complaints.submitAnonymous(parseComplaintSubmission({ reportType: type, departmentId: department ? departmentId(department) : null, description })))
    return (await pool.request().input('folio', sql.NVarChar(20), view.folio).query<{ id: number }>('SELECT id FROM complaint_reports WHERE folio = @folio')).recordset[0]!.id
  }
  const attend = (when: Date, id: number, status: string, resolution: string | null) =>
    at(when, () => complaints.updateStatus(rrhhViewer, id, parseComplaintUpdate({ status, resolution })))
  await scenario('Buzón: atendido', async () => {
    const id = await complaint(localAt(T(-20), '21:14'), 'denuncia_seguridad', 'WIND O&M', 'PRUEBA DEL SISTEMA: reporte de seguridad ficticio para probar el buzón.')
    await attend(localAt(T(-19), '09:30'), id, 'en_investigacion', null)
    await attend(localAt(T(-16), '12:00'), id, 'atendido', 'PRUEBA: caso de prueba atendido.')
  })
  await scenario('Buzón: en investigación', async () => {
    const id = await complaint(localAt(T(-9), '22:40'), 'denuncia_etica', null, 'PRUEBA DEL SISTEMA: denuncia ficticia para probar el buzón.')
    await attend(localAt(T(-8), '08:45'), id, 'en_investigacion', null)
  })
  await scenario('Buzón: archivado', async () => {
    const id = await complaint(localAt(T(-15), '18:00'), 'queja', 'STR', 'PRUEBA DEL SISTEMA: queja ficticia duplicada.')
    await attend(localAt(T(-6), '11:00'), id, 'archivado', 'PRUEBA: duplicado.')
  })
  await scenario('Buzón: pendientes', async () => {
    await complaint(localAt(T(-2), '20:30'), 'queja', 'PV O&M', 'PRUEBA DEL SISTEMA: queja ficticia pendiente de revisar.')
    await complaint(localAt(T(-1), '07:55'), 'sugerencia', null, 'PRUEBA DEL SISTEMA: sugerencia ficticia pendiente de revisar.')
  })

  // --- Inicio ampliado: calendario, comunicados, formatos y políticas y preguntas frecuentes ---
  // Contenido que publica RRHH (la persona de RRHH de ROLE_HOLDERS). El directorio y el organigrama
  // salen del personal y no necesitan datos.
  console.log('Calendario, comunicados, documentos y preguntas frecuentes…')
  const lastDayOf = (year: number, month: number): DateKey => new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10)
  const dayOf = (year: number, month: number, day: number): DateKey => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10)
  const [thisYear, thisMonth] = [Number(TODAY.slice(0, 4)), Number(TODAY.slice(5, 7)) - 1]
  await scenario('Calendario', async () => {
    // Del mes pasado a dentro de dos meses: quincenas, cortes de incidencias y dos eventos.
    for (let offset = -1; offset <= 2; offset++) {
      const year = thisYear + Math.floor((thisMonth + offset) / 12)
      const month = (((thisMonth + offset) % 12) + 12) % 12
      const label = new Intl.DateTimeFormat('es-MX', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month, 1)))
      const events = [
        { date: dayOf(year, month, 10), type: 'corte_incidencias', title: `PRUEBA · Corte de incidencias 1.ª quincena de ${label}` },
        { date: dayOf(year, month, 15), type: 'pago_nomina', title: `PRUEBA · Pago de nómina 1.ª quincena de ${label}` },
        { date: dayOf(year, month, 25), type: 'corte_incidencias', title: `PRUEBA · Corte de incidencias 2.ª quincena de ${label}` },
        { date: lastDayOf(year, month), type: 'pago_nomina', title: `PRUEBA · Pago de nómina 2.ª quincena de ${label}` },
      ]
      for (const event of events) await at(localAt(T(-45), '10:00'), () => calendar.create(rrhhViewer, parseEvent(event)))
    }
    await at(localAt(T(-20), '11:00'), () =>
      calendar.create(rrhhViewer, parseEvent({ date: T(9), type: 'evento', title: 'PRUEBA · Capacitación de seguridad en campo', description: 'PRUEBA: evento ficticio para probar el calendario.' })),
    )
    await at(localAt(T(-20), '11:05'), () =>
      calendar.create(rrhhViewer, parseEvent({ date: T(-4), type: 'evento', title: 'PRUEBA · Reunión informativa de RRHH', description: 'PRUEBA: evento ficticio ya pasado.' })),
    )
  })

  await scenario('Comunicados', async () => {
    const publish = (when: Date, data: Record<string, unknown>) => at(when, () => announcements.create(rrhhViewer, parseAnnouncement(data)))
    await publish(localAt(T(-2), '09:00'), {
      category: 'aviso',
      title: 'PRUEBA · Horario de oficinas en fin de año',
      body: 'PRUEBA: comunicado ficticio para probar la plataforma.\n\nLas oficinas tendrán horario especial durante las fiestas. Este texto no es un aviso real.',
      isPinned: true,
      visibleUntil: T(30),
    })
    await publish(localAt(T(-5), '12:30'), {
      category: 'noticia',
      title: 'PRUEBA · Nueva plataforma de Recursos Humanos',
      body: 'PRUEBA: desde esta plataforma puedes fichar, pedir vacaciones, consultar tu ficha y enviar quejas o sugerencias de forma anónima.',
      linkUrl: 'https://example.com/prueba/plataforma',
    })
    await publish(localAt(T(-12), '16:00'), {
      category: 'aviso',
      title: 'PRUEBA · Entrega de equipo de protección personal',
      body: 'PRUEBA: aviso ficticio. Recuerda revisar tu equipo de protección antes de cada jornada en campo.',
    })
    // Uno que ya venció y otro retirado: solo RRHH los ve, con «Ver todos».
    await publish(localAt(T(-30), '10:00'), {
      category: 'noticia',
      title: 'PRUEBA · Resultados de la campaña de vacunación',
      body: 'PRUEBA: noticia ficticia que ya dejó de mostrarse.',
      visibleUntil: T(-10),
    })
    const withdrawn = await publish(localAt(T(-8), '13:00'), { category: 'aviso', title: 'PRUEBA · Aviso retirado', body: 'PRUEBA: aviso ficticio retirado por RRHH.' })
    await at(localAt(T(-7), '09:00'), () => announcements.setActive(rrhhViewer, withdrawn.id, false))
  })

  await scenario('Formatos y políticas', async () => {
    const DOCUMENTS = [
      { type: 'formato', title: 'PRUEBA · Formato de solicitud de permiso', description: 'PRUEBA: documento ficticio.', url: 'https://example.com/prueba/formato-permiso.pdf' },
      { type: 'formato', title: 'PRUEBA · Formato de comprobación de viáticos', description: 'PRUEBA: documento ficticio.', url: 'https://example.com/prueba/formato-viaticos.xlsx' },
      { type: 'politica', title: 'PRUEBA · Política de seguridad en campo', description: 'PRUEBA: documento ficticio.', url: 'https://example.com/prueba/politica-seguridad.pdf' },
      { type: 'politica', title: 'PRUEBA · Política de uso de equipos y vehículos', url: 'https://example.com/prueba/politica-equipos.pdf' },
    ]
    for (const [index, document] of DOCUMENTS.entries()) {
      await at(localAt(T(-25 + index * 3), '10:00'), () => documents.create(rrhhViewer, parseDocument(document)))
    }
  })

  await scenario('Preguntas frecuentes', async () => {
    // Las respuestas describen la plataforma con las reglas ya confirmadas, no reglas nuevas.
    const FAQS = [
      {
        question: 'PRUEBA · ¿Cómo pido vacaciones?',
        answer: 'PRUEBA: en Vacaciones / Ausentismos pulsa «Nueva solicitud». Pídelas con al menos 3 días laborables de antelación y por un mínimo de 6 días laborables; primero las aprueba tu responsable y después RRHH.',
      },
      {
        question: 'PRUEBA · ¿Qué hago si olvidé fichar la salida?',
        answer: 'PRUEBA: avisa a tu responsable: él corrige la jornada al revisar tu semana. Si te rechaza el día, podrás corregirlo tú y volver a enviarlo.',
      },
      {
        question: 'PRUEBA · ¿Dónde veo mis datos personales?',
        answer: 'PRUEBA: en Ficha de Empleado → «Mi ficha». Si algún dato no es correcto, pide a RRHH que lo actualice.',
      },
      {
        question: 'PRUEBA · ¿El Buzón de Quejas es anónimo?',
        answer: 'PRUEBA: sí. No se guarda tu nombre, correo ni dirección IP. Al enviar recibes un folio para consultar la respuesta.',
      },
    ]
    for (const [index, faq] of FAQS.entries()) await at(localAt(T(-22 + index), '12:00'), () => faqs.create(rrhhViewer, parseFaq(faq)))
  })

  clock.now = new Date()
}

// --- Exportación a SQL para producción ------------------------------------------------------

/** Tablas de movimiento (todas las de datos menos departamentos y empleados), en orden de inserción. */
const MOVEMENT_TABLES = DATA_TABLES.filter((t) => t !== 'departments' && t !== 'employees')

function deleteMovementsSql(): string[] {
  return [...MOVEMENT_TABLES].reverse().flatMap((table) =>
    table === 'job_profiles' ? ['UPDATE employees SET job_profile_id = NULL;', 'DELETE FROM job_profiles;'] : [`DELETE FROM ${table};`],
  )
}

const text = (value: string): string => `N'${value.replace(/'/g, "''")}'`

async function exportSql(db: DbConfig): Promise<{ load: string; clean: string; rows: number }> {
  const pool = await getPool(db)
  const fkColumns = async (target: string) =>
    new Set(
      (
        await pool.request().input('target', target).query<{ col: string }>(`
          SELECT OBJECT_NAME(fk.parent_object_id) + '.' + COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS col
          FROM sys.foreign_keys AS fk JOIN sys.foreign_key_columns AS fkc ON fkc.constraint_object_id = fk.object_id
          WHERE fk.referenced_object_id = OBJECT_ID(@target)`)
      ).recordset.map((r) => r.col),
    )
  const employeeCols = await fkColumns('employees')
  const departmentCols = await fkColumns('departments')
  const projectCols = await fkColumns('projects')
  const employeeNames = new Map((await pool.request().query<{ id: number; name: string }>('SELECT id, full_name AS name FROM employees')).recordset.map((r) => [r.id, r.name]))
  const departmentNames = new Map((await pool.request().query<{ id: number; name: string }>('SELECT id, name FROM departments')).recordset.map((r) => [r.id, r.name]))
  const projectCodes = new Map((await pool.request().query<{ id: number; code: string }>('SELECT id, code FROM projects')).recordset.map((r) => [r.id, r.code]))

  const usedEmployees = new Set<number>()
  const employeeRef = (id: number): string => {
    if (!employeeNames.has(id)) throw new Error(`Empleado ${id} sin nombre`)
    usedEmployees.add(id)
    return `(SELECT id FROM #emp WHERE local_id = ${id})`
  }

  const body: string[] = []
  let rows = 0
  for (const table of MOVEMENT_TABLES) {
    const columns = (
      await pool.request().input('table', table).query<{ name: string; type: string }>(`
        SELECT c.name, ty.name AS type FROM sys.columns AS c JOIN sys.types AS ty ON ty.user_type_id = c.user_type_id
        WHERE c.object_id = OBJECT_ID(@table) AND c.is_computed = 0 AND ty.name NOT IN ('timestamp', 'rowversion') ORDER BY c.column_id`)
    ).recordset
    const records = (await pool.request().query<Record<string, unknown>>(`SELECT * FROM ${table} ORDER BY 1`)).recordset
    body.push(`-- ${table} (${records.length})`)
    if (records.length === 0) continue
    const hasIdentity = (await pool.request().input('table', table).query<{ n: number }>('SELECT COUNT(*) AS n FROM sys.identity_columns WHERE object_id = OBJECT_ID(@table)')).recordset[0]!.n > 0
    if (hasIdentity) body.push(`SET IDENTITY_INSERT ${table} ON;`)
    for (const record of records) {
      const values = columns.map((c) => {
        const value = record[c.name]
        const key = `${table}.${c.name}`
        if (value === null || value === undefined) return 'NULL'
        if (employeeCols.has(key)) return employeeRef(value as number)
        if (departmentCols.has(key)) return `(SELECT id FROM departments WHERE name = ${text(departmentNames.get(value as number)!)})`
        if (projectCols.has(key)) return `(SELECT id FROM projects WHERE code = ${text(projectCodes.get(value as number)!)})`
        // La semana del parte de horas se identifica por «empleado:lunes».
        if (key === 'approval_requests.entity_id' && record.request_type === 'timesheet_week') {
          const [employeeId, week] = String(value).split(':')
          return `CONCAT(${employeeRef(Number(employeeId))}, ${text(`:${week}`)})`
        }
        if (value instanceof Date) return c.type === 'date' ? `'${value.toISOString().slice(0, 10)}'` : `'${value.toISOString().slice(0, 23)}'`
        if (typeof value === 'boolean') return value ? '1' : '0'
        if (typeof value === 'number' || typeof value === 'bigint') return String(value)
        if (Buffer.isBuffer(value)) return `0x${value.toString('hex')}`
        return text(String(value))
      })
      body.push(`INSERT INTO ${table} (${columns.map((c) => `[${c.name}]`).join(', ')}) VALUES (${values.join(', ')});`)
      rows++
    }
    if (hasIdentity) body.push(`SET IDENTITY_INSERT ${table} OFF;`)
    body.push('')
  }

  const date = new Date().toISOString().slice(0, 10)
  const footer = ['', '-- Para guardar: cambia la línea siguiente por  COMMIT TRANSACTION;', 'ROLLBACK TRANSACTION;', '']
  const load = [
    '-- DATOS DE PRUEBA sobre el personal real de la Plataforma RRHH.',
    `-- Generado el ${date} (las fechas son relativas a ese día) con npm run db:staff-test --prefix api.`,
    '-- BORRA los movimientos de la base (fichajes, solicitudes, vacantes, bajas, buzón, perfiles,',
    '-- materiales de onboarding, calendario, comunicados, formatos y políticas y preguntas frecuentes),',
    '-- también los reales, e inserta los de prueba. No cambia empleados,',
    '-- departamentos, analíticas ni festivos. Necesita el personal cargado con data/carga_personal.sql.',
    '-- Termina en ROLLBACK: ejecútalo una vez para comprobar que no falla y, para guardar, cambia la',
    '-- última línea por COMMIT TRANSACTION;. Para quitarlo todo: data/limpiar_pruebas.sql.',
    'SET XACT_ABORT ON;',
    'SET NOCOUNT ON;',
    'BEGIN TRANSACTION;',
    '',
    '-- 1. Empleados de prueba: se buscan por nombre en la base de destino',
    'CREATE TABLE #emp (local_id INT PRIMARY KEY, id INT NOT NULL);',
    ...[...usedEmployees].sort((a, b) => a - b).map((id) => `INSERT INTO #emp (local_id, id) SELECT ${id}, id FROM employees WHERE full_name = ${text(employeeNames.get(id)!)} AND is_active = 1;`),
    `IF (SELECT COUNT(*) FROM #emp) <> ${usedEmployees.size} THROW 50001, 'Faltan empleados: carga antes data/carga_personal.sql.', 1;`,
    '',
    '-- 2. Borrado de los movimientos',
    ...deleteMovementsSql(),
    '',
    '-- 3. Datos de prueba',
    ...body,
    "SELECT 'Datos de prueba cargados' AS resultado, (SELECT COUNT(*) FROM time_entries) AS fichajes, (SELECT COUNT(*) FROM approval_requests) AS solicitudes;",
    ...footer,
  ].join('\n')
  const clean = [
    '-- LIMPIEZA de los datos de prueba de la Plataforma RRHH.',
    '-- BORRA todos los movimientos (fichajes, solicitudes, vacantes, bajas, buzón, perfiles, materiales de',
    '-- onboarding, calendario, comunicados, formatos y políticas y preguntas frecuentes), también los reales',
    '-- que haya. Conserva empleados, departamentos, analíticas y festivos.',
    '-- Termina en ROLLBACK: para guardar, cambia la última línea por COMMIT TRANSACTION;.',
    'SET XACT_ABORT ON;',
    'SET NOCOUNT ON;',
    'BEGIN TRANSACTION;',
    '',
    ...deleteMovementsSql(),
    '',
    "SELECT 'Movimientos borrados' AS resultado, (SELECT COUNT(*) FROM employees WHERE is_active = 1) AS empleados_activos, (SELECT COUNT(*) FROM time_entries) AS fichajes;",
    ...footer,
  ].join('\n')
  return { load, clean, rows }
}

// --- Ejecución ---------------------------------------------------------------------------------

const config = loadConfig()
if (!config.db || !config.devAuth || /database\.windows\.net$/i.test(config.db.server)) {
  console.error('Se genera en la base LOCAL (DEV_AUTH=true), nunca contra Azure.')
  process.exit(1)
}
const dataDir = path.resolve(import.meta.dirname, '../../../data')
try {
  console.log('Cargando el personal real en la base local…')
  const plan = planStaff(readExcelCsv(path.join(dataDir, 'personal.csv')), readExcelCsv(path.join(dataDir, 'autorizaciones.csv')))
  const staffSql = buildStaffSql(plan, TODAY).replace(/ROLLBACK TRANSACTION;\s*$/, 'COMMIT TRANSACTION;')
  if (!staffSql.trimEnd().endsWith('COMMIT TRANSACTION;')) throw new Error('No se pudo preparar la carga del personal.')
  // El script de carga deja SET NOCOUNT ON en la conexión: los servicios necesitan el número de filas.
  await (await getPool(config.db)).request().batch(`${staffSql}\nSET NOCOUNT OFF;\nSET XACT_ABORT OFF;`)

  await generate(config.db)
  const { load, clean, rows } = await exportSql(config.db)
  writeFileSync(path.join(dataDir, 'pruebas_personal.sql'), load, 'utf8')
  writeFileSync(path.join(dataDir, 'limpiar_pruebas.sql'), clean, 'utf8')
  console.log(`${rows} filas exportadas (fechas relativas a hoy, ${TODAY}).`)
  console.log(`Scripts: ${path.join(dataDir, 'pruebas_personal.sql')} y ${path.join(dataDir, 'limpiar_pruebas.sql')}`)
  if (skipped.length > 0) console.log(`\nCasos omitidos (${skipped.length}):\n  ${skipped.join('\n  ')}`)
} finally {
  await closePool()
}
