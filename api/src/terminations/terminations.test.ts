import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import sql from 'mssql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { TERMINATION_STEPS_DISMISSAL } from '../approvals/chains.js'
import { createApprovalService, type Actor } from '../approvals/service.js'
import { DEV_USER_HEADER } from '../auth/middleware.js'
import { loadConfig } from '../config/env.js'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import {
  canCreateFor,
  canUseModule,
  debtAreasOf,
  minEffectiveDate,
  parseDebtCheck,
  parseTermination,
  stageOf,
} from './rules.js'
import { createTerminationService } from './service.js'

const MX = 'America/Mexico_City'
const survey = { quality: 4, proactivity: 3, attendance: 5, teamwork: 4, safety: 5 }

describe('reglas de las bajas', () => {
  it('la fecha propuesta deja al menos 3 días laborables de lunes a viernes, sin festivos', () => {
    const none = new Set<string>()
    expect(minEffectiveDate('2026-11-16', none)).toBe('2026-11-19') // lunes → jueves
    expect(minEffectiveDate('2026-11-19', none)).toBe('2026-11-24') // jueves → martes
    expect(minEffectiveDate('2026-11-21', none)).toBe('2026-11-25') // sábado → miércoles
    expect(minEffectiveDate('2026-11-16', new Set(['2026-11-18']))).toBe('2026-11-20')
  })

  it('la etapa sale del paso actual de la cadena', () => {
    expect(stageOf('pending', TERMINATION_STEPS_DISMISSAL, 0)).toBe('pending_direction')
    expect(stageOf('pending', TERMINATION_STEPS_DISMISSAL, 1)).toBe('pending_debts')
    expect(stageOf('pending', TERMINATION_STEPS_DISMISSAL, 2)).toBe('pending_hr')
    expect(stageOf('approved', TERMINATION_STEPS_DISMISSAL, 2)).toBe('processed')
    expect(stageOf('rejected', TERMINATION_STEPS_DISMISSAL, 0)).toBe('rejected')
  })

  it('valida la solicitud: tipo, fecha, motivo y los 5 criterios del 1 al 5', () => {
    const valid = { employeeId: 3, type: 'renuncia', effectiveDate: '2026-12-01', reason: ' Cambio de ciudad ', survey }
    expect(parseTermination(valid)).toEqual({ ...valid, reason: 'Cambio de ciudad' })
    expect(() => parseTermination({ ...valid, type: 'jubilacion' })).toThrow('tipo')
    expect(() => parseTermination({ ...valid, effectiveDate: '2026-02-30' })).toThrow('fecha')
    expect(() => parseTermination({ ...valid, reason: '  ' })).toThrow('motivo')
    expect(() => parseTermination({ ...valid, survey: { ...survey, safety: 6 } })).toThrow('encuesta')
    expect(() => parseTermination({ ...valid, survey: { ...survey, teamwork: undefined } })).toThrow('encuesta')
  })

  it('adeudos: sí exige detalle; no, no lo guarda', () => {
    expect(parseDebtCheck({ hasDebt: false, detail: 'x' })).toEqual({ hasDebt: false, detail: null })
    expect(parseDebtCheck({ hasDebt: true, detail: ' Anticipo de viáticos ' })).toEqual({ hasDebt: true, detail: 'Anticipo de viáticos' })
    expect(() => parseDebtCheck({ hasDebt: true })).toThrow('adeudo')
    expect(() => parseDebtCheck({})).toThrow()
  })

  it('acceso: el colaborador no entra; el responsable, solo para su equipo directo', () => {
    expect(canUseModule(['colaborador'])).toBe(false)
    for (const role of ['supervisor', 'rrhh', 'direccion', 'controlling', 'almacen', 'it', 'admin'] as const) {
      expect(canUseModule(['colaborador', role])).toBe(true)
    }
    expect(canCreateFor(['colaborador', 'supervisor'], 1, { id: 2, supervisorId: 1 })).toBe(true)
    expect(canCreateFor(['colaborador', 'supervisor'], 1, { id: 2, supervisorId: 9 })).toBe(false)
    expect(canCreateFor(['colaborador', 'rrhh'], 1, { id: 2, supervisorId: 9 })).toBe(true)
    expect(canCreateFor(['colaborador', 'rrhh'], 1, { id: 1, supervisorId: null })).toBe(false)
    expect(debtAreasOf(['colaborador', 'almacen'])).toEqual(['almacen'])
    expect(debtAreasOf(['colaborador', 'admin'])).toEqual(['controlling', 'almacen'])
  })
})

// Contra la base de datos LOCAL; se omite donde no hay (ver testSetup.ts).
const db = testDb()

describe.skipIf(!db)('Solicitudes de baja', () => {
  const dbConfig = db!
  const tag = `b${Date.now().toString(36)}`
  const approvals = createApprovalService({ db: dbConfig, includeDemo: false, notifier: () => undefined })
  // «Hoy» es el lunes 16 de noviembre de 2026: la primera fecha admitida es el jueves 19.
  const service = createTerminationService({ db: dbConfig, approvals, now: () => new Date('2026-11-16T18:00:00Z') })

  const ids: Record<string, number> = {}
  const actors: Record<string, Actor> = {}

  beforeAll(async () => {
    const pool = await getPool(dbConfig)
    const insert = async (name: string, supervisorId: number | null) => {
      const id = (
        await pool
          .request()
          .input('number', sql.NVarChar(20), `${tag}${name}`.slice(0, 20))
          .input('email', sql.NVarChar(254), `${name}-${tag}@example.test`)
          .input('name', sql.NVarChar(200), `Baja ${name} ${tag}`)
          .input('supervisorId', sql.Int, supervisorId)
          .query<{ id: number }>(`
            INSERT INTO employees (employee_number, full_name, email, supervisor_id)
            OUTPUT INSERTED.id VALUES (@number, @name, @email, @supervisorId)`)
      ).recordset[0]!.id
      ids[name] = id
      return id
    }
    const boss = await insert('jefe', null)
    for (const name of ['uno', 'dos', 'tres', 'cuatro']) await insert(name, boss)
    await insert('ajeno', null)
    for (const name of ['rrhh', 'dir', 'ctrl', 'alm', 'it']) await insert(name, null)

    actors.boss = { employeeId: boss, roles: ['colaborador', 'supervisor'] }
    actors.hr = { employeeId: ids.rrhh!, roles: ['colaborador', 'rrhh'] }
    actors.dir = { employeeId: ids.dir!, roles: ['colaborador', 'direccion'] }
    actors.ctrl = { employeeId: ids.ctrl!, roles: ['colaborador', 'controlling'] }
    actors.alm = { employeeId: ids.alm!, roles: ['colaborador', 'almacen'] }
    actors.it = { employeeId: ids.it!, roles: ['colaborador', 'it'] }
  })

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    const mine = `SELECT id FROM employees WHERE email LIKE '%-${tag}@example.test'`
    await pool.request().query(`
      DELETE FROM termination_debt_checks WHERE termination_id IN (SELECT id FROM termination_requests WHERE employee_id IN (${mine}));
      DELETE FROM termination_requests WHERE employee_id IN (${mine});
      DELETE FROM approval_actions WHERE request_id IN (SELECT id FROM approval_requests WHERE requester_id IN (${mine}));
      DELETE FROM approval_requests WHERE requester_id IN (${mine});
      UPDATE employees SET supervisor_id = NULL WHERE email LIKE '%-${tag}@example.test';
      DELETE FROM employees WHERE email LIKE '%-${tag}@example.test';`)
    await closePool()
  })

  const request = (employee: string, type = 'renuncia', effectiveDate = '2026-11-19') =>
    parseTermination({ employeeId: ids[employee], type, effectiveDate, reason: 'Motivo de prueba', survey })

  it('el responsable ve a su equipo directo; RRHH, a todos', async () => {
    const mine = await service.candidates(actors.boss!, MX)
    expect(mine.minDate).toBe('2026-11-19')
    expect(mine.employees.map((item) => item.id).sort()).toEqual([ids.uno, ids.dos, ids.tres, ids.cuatro].sort())
    const all = await service.candidates(actors.hr!, MX)
    expect(all.employees.some((item) => item.id === ids.ajeno)).toBe(true)
    expect(all.employees.some((item) => item.id === ids.rrhh)).toBe(false)
  })

  it('renuncia: adeudos en paralelo, RRHH resuelve y procesa, la ficha pasa a Baja, IT atiende', async () => {
    await expect(service.create(actors.boss!, request('uno', 'renuncia', '2026-11-18'), MX)).rejects.toThrow('3 días laborables')
    await expect(service.create(actors.boss!, request('ajeno'), MX)).rejects.toThrow('equipo directo')

    const created = await service.create(actors.boss!, request('uno'), MX)
    expect(created).toMatchObject({ stage: 'pending_debts', type: 'renuncia', canCancel: true, survey })
    await expect(service.create(actors.hr!, request('uno'), MX)).rejects.toThrow('baja en curso')

    // Controlling y Almacén ven lo justo: ni motivo ni encuesta.
    const task = (await service.listDebtTasks(actors.ctrl!)).find((item) => item.id === created.id)!
    expect(task).toMatchObject({ pendingAreas: ['controlling'], employeeName: `Baja uno ${tag}` })
    expect(task).not.toHaveProperty('reason')
    expect(task).not.toHaveProperty('survey')

    await expect(service.checkDebt(actors.ctrl!, created.id, 'almacen', { hasDebt: false, detail: null })).rejects.toThrow('No te corresponde')
    await service.checkDebt(actors.ctrl!, created.id, 'controlling', { hasDebt: true, detail: 'Anticipo de viáticos' })
    await expect(service.checkDebt(actors.ctrl!, created.id, 'controlling', { hasDebt: false, detail: null })).rejects.toThrow()
    expect((await service.listMine(actors.boss!)).find((item) => item.id === created.id)?.stage).toBe('pending_debts')
    await service.checkDebt(actors.alm!, created.id, 'almacen', { hasDebt: false, detail: null })

    const ready = (await service.listReview(actors.hr!)).find((item) => item.id === created.id)!
    expect(ready).toMatchObject({ stage: 'pending_hr', canProcess: true })
    expect(ready.debts).toHaveLength(2)

    await expect(service.process(actors.hr!, created.id, null)).rejects.toThrow('cómo se resolvieron')
    const processed = await service.process(actors.hr!, created.id, 'Descontado del finiquito')
    expect(processed).toMatchObject({ stage: 'processed', debtResolution: 'Descontado del finiquito', canCancel: false })

    const pool = await getPool(dbConfig)
    const ficha = await pool
      .request()
      .input('id', sql.Int, ids.uno)
      .query<{ isActive: boolean; end: string }>('SELECT is_active AS isActive, CONVERT(char(10), imss_end_date, 23) AS [end] FROM employees WHERE id = @id')
    expect(ficha.recordset[0]).toEqual({ isActive: false, end: '2026-11-19' })

    const itTask = (await service.listItTasks(actors.it!)).find((item) => item.id === created.id)!
    expect(itTask).toMatchObject({ email: `uno-${tag}@example.test`, itDoneAt: null })
    expect(itTask).not.toHaveProperty('reason')
    await service.markItDone(actors.it!, created.id)
    await expect(service.markItDone(actors.it!, created.id)).rejects.toThrow('atendida')
  })

  it('despido: primero Dirección, que ve solo despidos; si rechaza, la baja queda rechazada', async () => {
    const dismissal = await service.create(actors.hr!, request('dos', 'despido'), MX)
    const resignation = await service.create(actors.boss!, request('tres'), MX)
    expect(dismissal.stage).toBe('pending_direction')

    // Mientras está en Dirección no les llega a Controlling.
    expect((await service.listDebtTasks(actors.ctrl!)).some((item) => item.id === dismissal.id)).toBe(false)

    const visible = await service.listReview(actors.dir!)
    expect(visible.some((item) => item.id === dismissal.id)).toBe(true)
    expect(visible.some((item) => item.id === resignation.id)).toBe(false)
    expect(visible.find((item) => item.id === dismissal.id)).toMatchObject({ canDecideDirection: true, canReject: false })

    await expect(service.decideDirection(actors.boss!, dismissal.id, 'approve')).rejects.toThrow('No te corresponde')
    const rejected = await service.decideDirection(actors.dir!, dismissal.id, 'reject', 'Falta documentación')
    expect(rejected).toMatchObject({ stage: 'rejected', rejectReason: 'Falta documentación', rejectedByName: `Baja dir ${tag}` })
  })

  it('quien la creó la cancela; RRHH la rechaza en cualquier momento con motivo', async () => {
    const third = (await service.listMine(actors.boss!)).find((item) => item.employeeId === ids.tres)!
    await expect(service.cancel(actors.hr!, third.id)).rejects.toThrow('quien la creó')
    expect((await service.cancel(actors.boss!, third.id)).stage).toBe('cancelled')

    const fourth = await service.create(actors.boss!, request('cuatro'), MX)
    await expect(service.reject(actors.dir!, fourth.id, 'No procede')).rejects.toThrow('Solo RRHH')
    const rejected = await service.reject(actors.hr!, fourth.id, 'Se reubica en otro proyecto')
    expect(rejected).toMatchObject({ stage: 'rejected', rejectReason: 'Se reubica en otro proyecto' })
    await expect(service.reject(actors.hr!, fourth.id, 'otra vez')).rejects.toThrow('ya no está pendiente')
  })

  it('despido aprobado por Dirección: pasa a adeudos, luego a RRHH; el seguimiento lo refleja', async () => {
    const pool = await getPool(dbConfig)
    // «uno» quedó de baja en la prueba anterior; se reactiva para este caso.
    await pool.request().input('id', sql.Int, ids.uno).query('UPDATE employees SET is_active = 1, imss_end_date = NULL WHERE id = @id')
    const created = await service.create(actors.boss!, request('uno', 'despido'), MX)
    const states = (progress: { key: string; state: string }[]) => Object.fromEntries(progress.map((step) => [step.key, step.state]))
    expect(states(created.progress)).toEqual({
      created: 'done', direction: 'current', controlling: 'pending', almacen: 'pending', rrhh: 'pending', it: 'pending',
    })

    const approved = await service.decideDirection(actors.dir!, created.id, 'approve')
    expect(approved.stage).toBe('pending_debts')
    expect(approved.progress.find((step) => step.key === 'direction')).toMatchObject({ state: 'done', byName: `Baja dir ${tag}` })
    // Una segunda decisión (pantalla sin actualizar) no rompe nada.
    await expect(service.decideDirection(actors.dir!, created.id, 'approve')).rejects.toThrow('no está pendiente de Dirección')

    // Controlling ve su tarea sin el paso de Dirección; el detalle completo no le corresponde.
    const ctrlDetail = await service.get(actors.ctrl!, created.id)
    if (ctrlDetail.access !== 'debts') throw new Error('Controlling debía recibir el detalle de adeudos')
    expect(ctrlDetail.item.progress.some((step) => step.key === 'direction')).toBe(false)
    expect(ctrlDetail.item).not.toHaveProperty('reason')
    await expect(service.get(actors.it!, created.id)).rejects.toThrow('no encontrada')

    await service.checkDebt(actors.ctrl!, created.id, 'controlling', { hasDebt: false, detail: null })
    await service.checkDebt(actors.alm!, created.id, 'almacen', { hasDebt: false, detail: null })
    const detail = await service.get(actors.hr!, created.id)
    expect(detail.access).toBe('full')
    expect(detail.item).toMatchObject({ stage: 'pending_hr', canProcess: true })

    const processed = await service.process(actors.hr!, created.id, null)
    expect(states(processed.progress)).toEqual({
      created: 'done', direction: 'done', controlling: 'done', almacen: 'done', rrhh: 'done', it: 'current',
    })
    expect((await service.get(actors.it!, created.id)).access).toBe('it')
    // Dirección ve el detalle completo de los despidos.
    expect((await service.get(actors.dir!, created.id)).access).toBe('full')
  })

  it('por HTTP, el colaborador no tiene acceso al módulo', async () => {
    const config = { ...loadConfig({ DEV_AUTH: 'true' }), db: dbConfig }
    const server = createApp({ webDist: tmpdir() + '/no-existe', config }).listen(0)
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/terminations`
    try {
      const call = (devUser: string, path: string) => fetch(`${baseUrl}${path}`, { headers: { [DEV_USER_HEADER]: devUser } })
      expect((await call('dev-colaborador', '/mine')).status).toBe(403)
      expect((await call('dev-rrhh', '/review')).status).toBe(200)
      expect((await call('dev-direccion', '/review')).status).toBe(200)
      expect((await call('dev-controlling', '/review')).status).toBe(403)
      expect((await call('dev-controlling', '/debts')).status).toBe(200)
      expect((await call('dev-it', '/it')).status).toBe(200)
    } finally {
      server.close()
    }
  })
})
