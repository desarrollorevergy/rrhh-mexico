import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import sql from 'mssql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { createApprovalService, type Actor } from '../approvals/service.js'
import { DEV_USER_HEADER } from '../auth/middleware.js'
import { loadConfig } from '../config/env.js'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { canCreate, canUseModule, folioOf, minStartDate, parseHiring, seesAll, stageOf } from './rules.js'
import { createHiringService } from './service.js'

const MX = 'America/Mexico_City'

const base = {
  jobTitle: ' Técnico de mantenimiento ',
  departmentId: 1,
  projectId: 2,
  positions: 2,
  reason: 'nuevo',
  contractType: 'proyecto',
  startDate: '2026-12-01',
  education: 'Técnico en electricidad',
  experience: '2 años',
  technicalKnowledge: 'Subestaciones y tableros',
}

describe('reglas de contratación', () => {
  it('la fecha de ingreso es al menos 14 días naturales después de hoy', () => {
    expect(minStartDate('2026-11-17')).toBe('2026-12-01')
    expect(minStartDate('2026-12-25')).toBe('2027-01-08')
  })

  it('valida la solicitud: requisitos obligatorios, motivo, contrato y plazas', () => {
    expect(parseHiring(base)).toMatchObject({ jobTitle: 'Técnico de mantenimiento', positions: 2 })
    expect(() => parseHiring({ ...base, jobTitle: ' ' })).toThrow('puesto')
    expect(() => parseHiring({ ...base, reason: 'otro' })).toThrow('motivo')
    expect(() => parseHiring({ ...base, contractType: 'temporal' })).toThrow('contrato')
    expect(() => parseHiring({ ...base, positions: 0 })).toThrow('plazas')
    expect(() => parseHiring({ ...base, positions: 1.5 })).toThrow('plazas')
    expect(() => parseHiring({ ...base, startDate: '2026-02-30' })).toThrow('fecha')
    expect(() => parseHiring({ ...base, education: '' })).toThrow('escolaridad')
    expect(() => parseHiring({ ...base, experience: undefined })).toThrow('experiencia')
    expect(() => parseHiring({ ...base, technicalKnowledge: '  ' })).toThrow('conocimientos')
  })

  it('folio y etapa', () => {
    expect(folioOf(7)).toBe('SC-0007')
    expect(stageOf('pending', 0)).toBe('pending_hr')
    expect(stageOf('pending', 1)).toBe('pending_direction')
    expect(stageOf('approved', 1)).toBe('authorized')
    expect(stageOf('rejected', 0)).toBe('rejected')
  })

  it('acceso: el colaborador no entra; Dirección ve todo pero no pide vacantes', () => {
    expect(canUseModule(['colaborador'])).toBe(false)
    expect(canUseModule(['colaborador', 'it'])).toBe(false)
    expect(canCreate(['colaborador', 'supervisor'])).toBe(true)
    expect(canCreate(['colaborador', 'rrhh'])).toBe(true)
    expect(canCreate(['colaborador', 'direccion'])).toBe(false)
    expect(seesAll(['colaborador', 'supervisor'])).toBe(false)
    expect(seesAll(['colaborador', 'direccion'])).toBe(true)
  })
})

// Contra la base de datos LOCAL; se omite donde no hay (ver testSetup.ts).
const db = testDb()

describe.skipIf(!db)('Solicitudes de contratación', () => {
  const dbConfig = db!
  const tag = `c${Date.now().toString(36)}`
  const approvals = createApprovalService({ db: dbConfig, includeDemo: false, notifier: () => undefined })
  // «Hoy» es el martes 17 de noviembre de 2026: la primera fecha admitida es el 1 de diciembre.
  const service = createHiringService({ db: dbConfig, approvals, now: () => new Date('2026-11-17T18:00:00Z') })

  const actors: Record<string, Actor> = {}
  let input = parseHiring(base)

  beforeAll(async () => {
    const pool = await getPool(dbConfig)
    const insert = async (name: string) =>
      (
        await pool
          .request()
          .input('number', sql.NVarChar(20), `${tag}${name}`.slice(0, 20))
          .input('email', sql.NVarChar(254), `${name}-${tag}@example.test`)
          .input('name', sql.NVarChar(200), `Contratación ${name} ${tag}`)
          .query<{ id: number }>(`
            INSERT INTO employees (employee_number, full_name, email)
            OUTPUT INSERTED.id VALUES (@number, @name, @email)`)
      ).recordset[0]!.id
    actors.boss = { employeeId: await insert('jefe'), roles: ['colaborador', 'supervisor'] }
    actors.other = { employeeId: await insert('otro'), roles: ['colaborador', 'supervisor'] }
    actors.hr = { employeeId: await insert('rrhh'), roles: ['colaborador', 'rrhh'] }
    actors.dir = { employeeId: await insert('dir'), roles: ['colaborador', 'direccion'] }

    const catalogs = await pool.request().query<{ departmentId: number; projectId: number }>(`
      SELECT (SELECT TOP 1 id FROM departments WHERE is_active = 1 ORDER BY id) AS departmentId,
             (SELECT TOP 1 id FROM projects WHERE is_active = 1 ORDER BY id) AS projectId`)
    const { departmentId, projectId } = catalogs.recordset[0]!
    input = { ...input, departmentId, projectId }
  })

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    const mine = `SELECT id FROM employees WHERE email LIKE '%-${tag}@example.test'`
    await pool.request().query(`
      DELETE FROM hiring_requests WHERE requested_by IN (${mine});
      DELETE FROM approval_actions WHERE request_id IN (SELECT id FROM approval_requests WHERE requester_id IN (${mine}));
      DELETE FROM approval_requests WHERE requester_id IN (${mine});
      DELETE FROM employees WHERE email LIKE '%-${tag}@example.test';`)
    await closePool()
  })

  it('rechaza la fecha de ingreso de menos de 2 semanas y a quien no puede pedir vacantes', async () => {
    await expect(service.create(actors.boss!, { ...input, startDate: '2026-11-30' }, MX)).rejects.toThrow('2 semanas')
    await expect(service.create(actors.dir!, input, MX)).rejects.toThrow('responsables y RRHH')
    expect((await service.options(actors.boss!, MX)).minDate).toBe('2026-12-01')
  })

  it('flujo completo: responsable pide, RRHH da el visto bueno y Dirección autoriza', async () => {
    const created = await service.create(actors.boss!, input, MX)
    expect(created).toMatchObject({ stage: 'pending_hr', folio: folioOf(created.id), canCancel: true, canDecide: false })
    expect(created.progress.map((step) => step.state)).toEqual(['done', 'current', 'pending', 'pending'])

    // Dirección aún no puede decidir: le toca a RRHH.
    await expect(service.approve(actors.dir!, created.id, null)).rejects.toThrow('No te corresponde')

    const hrView = await service.get(actors.hr!, created.id)
    expect(hrView.canDecide).toBe(true)
    const afterHr = await service.approve(actors.hr!, created.id, 'Perfil completo')
    expect(afterHr.stage).toBe('pending_direction')
    expect(afterHr.progress[1]).toMatchObject({ state: 'done', note: 'Perfil completo' })

    // Ya tratada: quien la pidió no la puede cancelar.
    expect((await service.get(actors.boss!, created.id)).canCancel).toBe(false)
    await expect(service.cancel(actors.boss!, created.id)).rejects.toThrow('Ya no se puede cancelar')

    const authorized = await service.approve(actors.dir!, created.id, null)
    expect(authorized.stage).toBe('authorized')
    expect(authorized.progress.map((step) => step.state)).toEqual(['done', 'done', 'done', 'done'])
  })

  it('el rechazo exige motivo y es definitivo', async () => {
    const created = await service.create(actors.boss!, input, MX)
    const rejected = await service.reject(actors.hr!, created.id, 'Sin presupuesto')
    expect(rejected.stage).toBe('rejected')
    expect(rejected.progress.map((step) => step.state)).toEqual(['done', 'rejected', 'skipped', 'skipped'])
    await expect(service.approve(actors.dir!, created.id, null)).rejects.toThrow('ya no está pendiente')
  })

  it('quien la pidió la cancela mientras nadie la ha tratado; los demás no', async () => {
    const created = await service.create(actors.boss!, input, MX)
    await expect(service.cancel(actors.hr!, created.id)).rejects.toThrow('Solo quien la pidió')
    expect((await service.cancel(actors.boss!, created.id)).stage).toBe('cancelled')
  })

  it('el responsable ve solo las suyas; RRHH y Dirección, todas', async () => {
    const created = await service.create(actors.boss!, input, MX)
    expect((await service.listMine(actors.boss!)).some((item) => item.id === created.id)).toBe(true)
    expect((await service.listMine(actors.other!)).some((item) => item.id === created.id)).toBe(false)
    await expect(service.get(actors.other!, created.id)).rejects.toThrow('no encontrada')
    await expect(service.listAll(actors.other!)).rejects.toThrow()
    expect((await service.listAll(actors.dir!)).some((item) => item.id === created.id)).toBe(true)
    expect((await service.listAll(actors.hr!)).some((item) => item.id === created.id)).toBe(true)
  })

  it('por HTTP, el colaborador no tiene acceso al módulo', async () => {
    const config = { ...loadConfig({ DEV_AUTH: 'true' }), db: dbConfig }
    const server = createApp({ webDist: tmpdir() + '/no-existe', config }).listen(0)
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/hiring`
    try {
      const call = (devUser: string, path: string) => fetch(`${baseUrl}${path}`, { headers: { [DEV_USER_HEADER]: devUser } })
      expect((await call('dev-colaborador', '/mine')).status).toBe(403)
      expect((await call('dev-controlling', '/mine')).status).toBe(403)
      expect((await call('dev-supervisor', '/mine')).status).toBe(200)
      expect((await call('dev-supervisor', '/all')).status).toBe(403)
      expect((await call('dev-rrhh', '/all')).status).toBe(200)
      expect((await call('dev-direccion', '/all')).status).toBe(200)
    } finally {
      server.close()
    }
  })
})
