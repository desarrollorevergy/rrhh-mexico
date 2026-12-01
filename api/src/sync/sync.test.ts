import type { Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import sql from 'mssql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadConfig, type DbConfig } from '../config/env.js'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { parseLegacyRecord, syncLegacyEntry, type LegacyEntry } from './legacyEntries.js'
import { SYNC_KEY_HEADER, syncRouter } from './routes.js'

const SECRET = 'clave-de-prueba-con-mas-de-32-caracteres'

// Fila de registros_tiempos tal como la envía la Edge Function de Supabase.
const record = (overrides: Record<string, unknown> = {}) => ({
  titulo: 'Persona@Example.test',
  fecha: '2026-11-24',
  analitica: 'MX0097101',
  tipo_jornada: 'Home office',
  dieta: true,
  comentario: '  En planta  ',
  hora_entrada: '2026-11-24T14:32:54.186+00:00',
  hora_salida: null,
  ...overrides,
})

describe('parseLegacyRecord', () => {
  it('convierte la fila de Supabase', () => {
    const parsed = parseLegacyRecord(record({ hora_salida: '2026-11-24T23:00:00+00:00' }))
    expect(parsed).toEqual({
      ok: true,
      entry: {
        email: 'persona@example.test',
        workDate: '2026-11-24',
        projectCode: 'MX0097101',
        perDiem: true,
        comment: 'En planta',
        // Recortada a segundos, como la guarda time_entries.
        clockIn: new Date('2026-11-24T14:32:54Z'),
        clockOut: new Date('2026-11-24T23:00:00Z'),
      },
    })
  })

  it('acepta una jornada sin salida', () => {
    const parsed = parseLegacyRecord(record())
    expect(parsed.ok && parsed.entry.clockOut).toBeNull()
  })

  it.each([
    ['sin correo', { titulo: '' }],
    ['fecha mal formada', { fecha: '24/11/2026' }],
    ['sin entrada', { hora_entrada: null }],
    ['entrada que no es fecha', { hora_entrada: 'ayer' }],
    ['salida antes de la entrada', { hora_salida: '2026-11-24T10:00:00Z' }],
    ['sin analítica', { analitica: ' ' }],
  ])('rechaza %s', (_caso, overrides) => {
    expect(parseLegacyRecord(record(overrides)).ok).toBe(false)
  })

  it('rechaza un cuerpo que no es un objeto', () => {
    expect(parseLegacyRecord(null).ok).toBe(false)
    expect(parseLegacyRecord('texto').ok).toBe(false)
  })
})

describe('SYNC_SECRET', () => {
  it('es opcional y no se monta sin ella', () => {
    expect(loadConfig({}).syncSecret).toBeUndefined()
  })

  it('exige una clave larga', () => {
    expect(() => loadConfig({ SYNC_SECRET: 'corta' })).toThrow(/SYNC_SECRET/)
    expect(loadConfig({ SYNC_SECRET: ` ${SECRET} ` }).syncSecret).toBe(SECRET)
  })
})

describe('POST /api/sync/fichajes sin base de datos', () => {
  // Conexión que nunca se usa: estas peticiones se rechazan antes de llegar a la base.
  const fakeDb: DbConfig = {
    server: 'no-existe', port: 1433, database: 'x', user: 'x', password: 'x', encrypt: true, trustServerCertificate: false,
  }
  const app = express()
  app.use(express.json())
  app.use('/api/sync', syncRouter(fakeDb, SECRET))
  let server: Server
  let url = ''

  beforeAll(() => {
    server = app.listen(0)
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/sync/fichajes`
  })
  afterAll(() => {
    server.close()
  })

  const post = (headers: Record<string, string>, body: unknown) =>
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })

  it('sin clave responde 401', async () => {
    expect((await post({}, record())).status).toBe(401)
  })

  it('con una clave equivocada responde 401', async () => {
    expect((await post({ [SYNC_KEY_HEADER]: `${SECRET}x` }, record())).status).toBe(401)
  })

  it('con la clave y un cuerpo no válido responde 400', async () => {
    const res = await post({ [SYNC_KEY_HEADER]: SECRET }, record({ fecha: 'mal' }))
    expect(res.status).toBe(400)
    expect(await res.json()).toEqual({ error: 'Fecha no válida' })
  })
})

// Contra la base de datos LOCAL de desarrollo; se omiten donde no hay (ver testSetup.ts).
const db = testDb()

describe.skipIf(!db)('syncLegacyEntry (base local)', () => {
  const dbConfig = db!
  const email = `sync-prueba-${Date.now()}@example.test`
  let projectCode = ''

  const entry = (overrides: Partial<LegacyEntry> = {}): LegacyEntry => ({
    email,
    workDate: '2026-11-24',
    projectCode,
    perDiem: false,
    comment: null,
    clockIn: new Date('2026-11-24T14:00:00Z'),
    clockOut: null,
    ...overrides,
  })

  const stored = async () => {
    const pool = await getPool(dbConfig)
    return (await pool.request().input('email', sql.NVarChar(254), email).query<{
      clock_in: Date; clock_out: Date | null; shift_type: string; time_zone: string; status: string
    }>(`
      SELECT t.clock_in, t.clock_out, t.shift_type, t.time_zone, t.status
      FROM time_entries t JOIN employees e ON e.id = t.employee_id
      WHERE e.email = @email AND t.work_date = '2026-11-24'`)).recordset
  }

  beforeAll(async () => {
    const pool = await getPool(dbConfig)
    projectCode = (await pool.request().query<{ code: string }>('SELECT TOP 1 code FROM projects ORDER BY id')).recordset[0]!.code
  })

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    const request = () => pool.request().input('email', sql.NVarChar(254), email)
    await request().query('DELETE t FROM time_entries t JOIN employees e ON e.id = t.employee_id WHERE e.email = @email')
    await request().query('DELETE FROM employees WHERE email = @email')
    await closePool()
  })

  it('la entrada crea la jornada y una ficha básica', async () => {
    expect(await syncLegacyEntry(dbConfig, entry())).toBe('created')
    const rows = await stored()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ clock_out: null, shift_type: 'activa', time_zone: 'America/Mexico_City', status: 'pending' })
  })

  it('repetir el mismo envío no cambia nada', async () => {
    expect(await syncLegacyEntry(dbConfig, entry())).toBe('unchanged')
  })

  it('la salida completa la misma jornada', async () => {
    expect(await syncLegacyEntry(dbConfig, entry({ clockOut: new Date('2026-11-24T23:00:00Z') }))).toBe('updated')
    const rows = await stored()
    expect(rows).toHaveLength(1)
    expect(rows[0]!.clock_out).toEqual(new Date('2026-11-24T23:00:00Z'))
  })

  it('una salida ya guardada no se cambia', async () => {
    expect(await syncLegacyEntry(dbConfig, entry({ clockOut: new Date('2026-11-24T23:30:00Z') }))).toBe('unchanged')
    expect((await stored())[0]!.clock_out).toEqual(new Date('2026-11-24T23:00:00Z'))
  })

  it('se conserva la entrada más temprana', async () => {
    expect(await syncLegacyEntry(dbConfig, entry({ clockIn: new Date('2026-11-24T13:00:00Z') }))).toBe('updated')
    expect((await stored())[0]!.clock_in).toEqual(new Date('2026-11-24T13:00:00Z'))
  })

  it('una jornada aprobada no se toca', async () => {
    const pool = await getPool(dbConfig)
    await pool.request().input('email', sql.NVarChar(254), email).query(`
      UPDATE t SET status = 'approved' FROM time_entries t JOIN employees e ON e.id = t.employee_id WHERE e.email = @email`)
    expect(await syncLegacyEntry(dbConfig, entry({ clockIn: new Date('2026-11-24T12:00:00Z') }))).toBe('locked')
    expect((await stored())[0]!.clock_in).toEqual(new Date('2026-11-24T13:00:00Z'))
  })

  it('una analítica sin forma de código no se guarda', async () => {
    expect(await syncLegacyEntry(dbConfig, entry({ workDate: '2026-11-23', projectCode: 'NO-VALIDA' }))).toBe('bad_project')
  })
})
