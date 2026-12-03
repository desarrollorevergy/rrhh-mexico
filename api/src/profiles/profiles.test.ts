import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import sql from 'mssql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { createApprovalService, type Actor } from '../approvals/service.js'
import { encodePrincipal, PRINCIPAL_HEADER } from '../auth/principal.js'
import { loadConfig } from '../config/env.js'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { parseAddCandidate, parseHiring } from '../hiring/rules.js'
import { createHiringService } from '../hiring/service.js'
import { canBrowseCatalog, canViewProfile, parseJobProfile } from './rules.js'
import { createJobProfileService } from './service.js'

const baseProfile = {
  title: ' Supervisor Fotovoltaico ',
  departmentId: 1,
  area: ' Operación y Mantenimiento ',
  reportsTo: 'Gerente O&M',
  hierarchyLevel: 'Jefatura',
  objective: 'Garantizar la continuidad operativa del parque solar.',
  mainFunctions: '1. Supervisar cuadrillas\n2. Validar mantenimientos preventivos',
  education: 'Ingeniería Eléctrica o afín',
  experience: '3 años en plantas fotovoltaicas',
  technicalKnowledge: 'Media tensión, inversores y SCADA',
  languages: 'Inglés técnico',
  competencies: 'Liderazgo y seguridad industrial',
  workSchedule: 'Lunes a sábado',
  location: 'Sonora',
  travelRequired: 'Disponibilidad para viajar',
  occupationalRisks: 'Trabajo en campo y riesgo eléctrico',
}

describe('reglas de perfiles de puesto', () => {
  it('valida campos obligatorios, recorta espacios y deja opcionales en null', () => {
    const parsed = parseJobProfile({
      title: baseProfile.title,
      departmentId: 2,
      objective: baseProfile.objective,
      mainFunctions: baseProfile.mainFunctions,
      education: baseProfile.education,
      experience: baseProfile.experience,
      technicalKnowledge: baseProfile.technicalKnowledge,
    })
    expect(parsed).toEqual({
      title: 'Supervisor Fotovoltaico',
      departmentId: 2,
      area: null,
      reportsTo: null,
      hierarchyLevel: null,
      objective: baseProfile.objective,
      mainFunctions: baseProfile.mainFunctions,
      education: baseProfile.education,
      experience: baseProfile.experience,
      technicalKnowledge: baseProfile.technicalKnowledge,
      languages: null,
      competencies: null,
      workSchedule: null,
      location: null,
      travelRequired: null,
      occupationalRisks: null,
      isActive: true,
    })

    expect(() => parseJobProfile({ ...baseProfile, title: '  ' })).toThrow('nombre del puesto')
    expect(() => parseJobProfile({ ...baseProfile, departmentId: 0 })).toThrow('departamento')
    expect(() => parseJobProfile({ ...baseProfile, objective: '' })).toThrow('objetivo')
    expect(() => parseJobProfile({ ...baseProfile, mainFunctions: '' })).toThrow('funciones')
    expect(() => parseJobProfile({ ...baseProfile, education: '' })).toThrow('escolaridad')
    expect(() => parseJobProfile({ ...baseProfile, experience: '' })).toThrow('experiencia')
    expect(() => parseJobProfile({ ...baseProfile, technicalKnowledge: '' })).toThrow('conocimientos')
  })

  it('permisos: RRHH, responsables y Dirección ven el catálogo; el colaborador solo el suyo', () => {
    expect(canBrowseCatalog(['colaborador'])).toBe(false)
    expect(canBrowseCatalog(['colaborador', 'supervisor'])).toBe(true)
    expect(canBrowseCatalog(['colaborador', 'direccion'])).toBe(true)
    expect(canBrowseCatalog(['colaborador', 'rrhh'])).toBe(true)

    expect(canViewProfile(['colaborador'], true, false)).toBe(false)
    expect(canViewProfile(['colaborador'], true, true)).toBe(true)
    expect(canViewProfile(['colaborador', 'supervisor'], true, false)).toBe(true)
    expect(canViewProfile(['colaborador', 'supervisor'], false, false)).toBe(false)
    expect(canViewProfile(['colaborador', 'rrhh'], false, false)).toBe(true)
  })
})

const db = testDb()

describe.skipIf(!db)('Perfiles de Puesto con base de datos y Contratación', () => {
  const dbConfig = db!
  const tag = `p${Date.now().toString(36)}`
  const service = createJobProfileService(dbConfig)
  const approvals = createApprovalService({ db: dbConfig, includeDemo: false, notifier: () => undefined })
  const hiring = createHiringService({ db: dbConfig, approvals, now: () => new Date('2026-11-17T18:00:00Z') })

  let departmentId = 1
  let projectId = 1
  const emails = {
    hr: `rrhh-${tag}@example.test`,
    boss: `jefe-${tag}@example.test`,
    dir: `dir-${tag}@example.test`,
    byTitle: `por-puesto-${tag}@example.test`,
    assigned: `asignado-${tag}@example.test`,
  }
  const actors: Record<string, Actor> = {}

  beforeAll(async () => {
    const pool = await getPool(dbConfig)
    const catalogs = await pool.request().query<{ departmentId: number; projectId: number }>(`
      SELECT (SELECT TOP 1 id FROM departments WHERE is_active = 1 ORDER BY id) AS departmentId,
             (SELECT TOP 1 id FROM projects WHERE is_active = 1 ORDER BY id) AS projectId`)
    departmentId = catalogs.recordset[0]!.departmentId
    projectId = catalogs.recordset[0]!.projectId

    const insertEmp = async (key: keyof typeof emails, jobTitle: string | null = null) =>
      (
        await pool
          .request()
          .input('number', sql.NVarChar(20), `${tag}${key}`.slice(0, 20))
          .input('name', sql.NVarChar(200), `Perfil ${key} ${tag}`)
          .input('email', sql.NVarChar(254), emails[key])
          .input('dept', sql.Int, departmentId)
          .input('jobTitle', sql.NVarChar(100), jobTitle)
          .query<{ id: number }>(`
            INSERT INTO employees (employee_number, full_name, email, department_id, job_title)
            OUTPUT INSERTED.id VALUES (@number, @name, @email, @dept, @jobTitle)`)
      ).recordset[0]!.id

    actors.hr = { employeeId: await insertEmp('hr'), roles: ['colaborador', 'rrhh'] }
    actors.boss = { employeeId: await insertEmp('boss'), roles: ['colaborador', 'supervisor'] }
    actors.dir = { employeeId: await insertEmp('dir'), roles: ['colaborador', 'direccion'] }
    await insertEmp('byTitle', `Técnico Solar ${tag}`)
    await insertEmp('assigned', 'Otro nombre')
  })

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    const mine = `SELECT id FROM employees WHERE email LIKE '%-${tag}@example.test'`
    await pool.request().query(`
      DECLARE @hired TABLE (id INT);
      INSERT INTO @hired (id)
      SELECT hired_employee_id FROM hiring_candidates
      WHERE hiring_request_id IN (SELECT id FROM hiring_requests WHERE requested_by IN (${mine}))
        AND hired_employee_id IS NOT NULL;
      UPDATE employees SET job_profile_id = NULL WHERE email LIKE '%-${tag}@example.test' OR id IN (SELECT id FROM @hired);
      DELETE FROM hiring_candidates WHERE hiring_request_id IN (SELECT id FROM hiring_requests WHERE requested_by IN (${mine}));
      DELETE FROM hiring_requests WHERE requested_by IN (${mine});
      DELETE FROM talent_candidates WHERE created_by IN (${mine});
      DELETE FROM approval_actions WHERE request_id IN (SELECT id FROM approval_requests WHERE requester_id IN (${mine}));
      DELETE FROM approval_requests WHERE requester_id IN (${mine});
      DELETE FROM job_profiles WHERE title LIKE '%${tag}%';
      DELETE FROM employees WHERE id IN (SELECT id FROM @hired);
      DELETE FROM employees WHERE email LIKE '%-${tag}@example.test';`)
    await closePool()
  })

  it('CRUD de RRHH, filtro de activos para responsables/Dirección y borrado seguro cuando está en uso', async () => {
    const hrViewer = { email: emails.hr, roles: ['colaborador', 'rrhh'] as const }
    const bossViewer = { email: emails.boss, roles: ['colaborador', 'supervisor'] as const }
    const workerViewer = { email: emails.byTitle, roles: ['colaborador'] as const }

    // El colaborador no entra al catálogo ni crea perfiles.
    await expect(service.list(workerViewer)).rejects.toThrow('No tienes acceso')
    await expect(
      service.create(bossViewer, parseJobProfile({ ...baseProfile, title: `No permitido ${tag}`, departmentId })),
    ).rejects.toThrow('Solo RRHH')

    const unused = await service.create(hrViewer, parseJobProfile({ ...baseProfile, title: `Temporal ${tag}`, departmentId }))
    expect(unused.inUse).toBe(false)

    // No admite duplicar nombre en el mismo departamento.
    await expect(
      service.create(hrViewer, parseJobProfile({ ...baseProfile, title: `Temporal ${tag}`, departmentId })),
    ).rejects.toThrow('Ya existe un perfil')

    // Si no está en uso, eliminar lo borra de verdad.
    expect(await service.remove(hrViewer, unused.id)).toEqual({ outcome: 'deleted' })
    await expect(service.get(hrViewer, unused.id)).rejects.toThrow('no encontrado')

    // Crea un perfil que usará el colaborador: por coincidencia de puesto y por vínculo explícito.
    const solar = await service.create(hrViewer, parseJobProfile({ ...baseProfile, title: `Técnico Solar ${tag}`, departmentId }))
    const other = await service.create(hrViewer, parseJobProfile({ ...baseProfile, title: `Analista ${tag}`, departmentId }))

    // Coincidencia de respaldo por job_title cuando aún no tiene job_profile_id.
    const byTitleMine = await service.mine(workerViewer)
    expect(byTitleMine).toMatchObject({ matchedBy: 'title', profile: { id: solar.id } })
    expect((await service.get(workerViewer, solar.id)).title).toBe(`Técnico Solar ${tag}`)
    await expect(service.get(workerViewer, other.id)).rejects.toThrow('No tienes acceso')

    // Vínculo explícito en la ficha del empleado: prevalece sobre el texto del puesto.
    const pool = await getPool(dbConfig)
    await pool
      .request()
      .input('profileId', sql.Int, other.id)
      .input('email', sql.NVarChar(254), emails.assigned)
      .query('UPDATE employees SET job_profile_id = @profileId WHERE email = @email')

    const assignedMine = await service.mine({ email: emails.assigned, roles: ['colaborador'] })
    expect(assignedMine).toMatchObject({ matchedBy: 'assigned', profile: { id: other.id } })

    // Como `other` ya tiene empleado vinculado, al borrar se desactiva en lugar de eliminarse.
    const removedInUse = await service.remove(hrViewer, other.id)
    expect(removedInUse).toMatchObject({ outcome: 'deactivated', profile: { id: other.id, isActive: false, inUse: true } })

    // El responsable solo ve los activos en el catálogo; RRHH sigue viendo también el desactivado.
    const bossList = await service.list(bossViewer)
    expect(bossList.some((p) => p.id === solar.id)).toBe(true)
    expect(bossList.some((p) => p.id === other.id)).toBe(false)
    expect((await service.list(hrViewer)).some((p) => p.id === other.id)).toBe(true)
  })

  it('se enlaza con Contratación y pasa automáticamente a la ficha del contratado', async () => {
    const hrViewer = { email: emails.hr, roles: ['colaborador', 'rrhh'] as const }
    const profile = await service.create(
      hrViewer,
      parseJobProfile({
        ...baseProfile,
        title: `Operador SCADA ${tag}`,
        departmentId,
        education: 'Ingeniería en Control',
        experience: '2 años en centro de control',
        technicalKnowledge: 'Protocolos IEC 61850 y DNP3',
      }),
    )

    const options = await hiring.options(actors.boss!, 'America/Mexico_City')
    const foundOption = options.jobProfiles.find((item) => item.id === profile.id)
    expect(foundOption).toMatchObject({
      title: `Operador SCADA ${tag}`,
      education: 'Ingeniería en Control',
      technicalKnowledge: 'Protocolos IEC 61850 y DNP3',
    })

    const vacancy = await hiring.create(
      actors.boss!,
      parseHiring({
        jobProfileId: profile.id,
        jobTitle: foundOption!.title,
        departmentId: foundOption!.departmentId,
        projectId,
        positions: 1,
        reason: 'nuevo',
        contractType: 'indefinido',
        startDate: '2026-12-05',
        education: foundOption!.education,
        experience: foundOption!.experience,
        technicalKnowledge: foundOption!.technicalKnowledge,
      }),
      'America/Mexico_City',
    )
    expect(vacancy).toMatchObject({ jobProfileId: profile.id, jobProfileTitle: `Operador SCADA ${tag}` })

    await hiring.approve(actors.hr!, vacancy.id, null)
    await hiring.approve(actors.dir!, vacancy.id, null)
    const withCandidate = await hiring.addCandidate(
      actors.hr!,
      vacancy.id,
      parseAddCandidate({ candidate: { fullName: `Nora ${tag}`, email: `nora-pers-${tag}@example.test`, source: 'correo' } }),
    )
    const linkId = withCandidate.candidates![0]!.linkId
    await hiring.shortlist(actors.boss!, vacancy.id, linkId)
    await hiring.evaluate(actors.hr!, vacancy.id, linkId, { score: 91, comment: null })
    await hiring.selectCandidate(actors.boss!, vacancy.id, linkId)

    const newCorpEmail = `nora-corp-${tag}@example.test`
    const hired = await hiring.hireCandidate(actors.hr!, vacancy.id, linkId, {
      hireDate: '2026-12-05',
      email: newCorpEmail,
    })
    expect(hired.stage).toBe('filled')

    // La recién contratada entra a «Mi perfil» y ya tiene asignado el perfil de la vacante.
    const noraMine = await service.mine({ email: newCorpEmail, roles: ['colaborador'] })
    expect(noraMine).toMatchObject({ matchedBy: 'assigned', profile: { id: profile.id, title: `Operador SCADA ${tag}` } })
  })

  it('por HTTP responde según el rol del usuario', async () => {
    const config = { ...loadConfig({ DEV_AUTH: 'false' }), db: dbConfig }
    const server = createApp({ webDist: tmpdir() + '/no-existe', config }).listen(0)
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/job-profiles`
    try {
      const asUser = (email: string) =>
        fetch(`${baseUrl}/mine`, {
          headers: { [PRINCIPAL_HEADER]: encodePrincipal({ id: email, name: email, email, groups: [] }) },
        })
      const res = await asUser(emails.byTitle)
      expect(res.status).toBe(200)
      expect(await res.json()).toMatchObject({ matchedBy: 'title' })
    } finally {
      server.close()
    }
  })
})
