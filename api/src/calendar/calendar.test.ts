import sql from 'mssql'
import { afterAll, describe, expect, it } from 'vitest'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { isHr, isIsoDate, parseEvent, parseRange } from './rules.js'
import { createCalendarService } from './service.js'

describe('reglas del calendario', () => {
  it('valida fechas AAAA-MM-DD reales', () => {
    expect(isIsoDate('2026-12-15')).toBe(true)
    expect(isIsoDate('2028-02-29')).toBe(true)
    expect(isIsoDate('2026-02-30')).toBe(false)
    expect(isIsoDate('15/12/2026')).toBe(false)
    expect(isIsoDate(20261215)).toBe(false)
  })

  it('valida el rango: ordenado y como máximo un año', () => {
    expect(parseRange({ from: '2026-12-01', to: '2026-12-31' })).toEqual({ from: '2026-12-01', to: '2026-12-31' })
    expect(parseRange({ from: '2026-12-15', to: '2026-12-15' })).toEqual({ from: '2026-12-15', to: '2026-12-15' })
    expect(() => parseRange({ from: '2026-12-31', to: '2026-12-01' })).toThrow('anterior')
    expect(() => parseRange({ from: '2026-01-01', to: '2027-06-01' })).toThrow('un año')
    expect(() => parseRange({ from: '2026-12-01' })).toThrow('AAAA-MM-DD')
  })

  it('valida la fecha de RRHH: fecha, tipo y título obligatorios', () => {
    expect(parseEvent({ date: '2026-12-15', type: 'pago_nomina', title: '  Pago 2.ª quincena ', description: ' ' })).toEqual({
      date: '2026-12-15',
      type: 'pago_nomina',
      title: 'Pago 2.ª quincena',
      description: null,
    })
    expect(() => parseEvent({ type: 'evento', title: 'A' })).toThrow('fecha es obligatoria')
    expect(() => parseEvent({ date: '2026-12-15', type: 'festivo', title: 'A' })).toThrow('tipo')
    expect(() => parseEvent({ date: '2026-12-15', type: 'evento', title: '  ' })).toThrow('título')
    expect(() => parseEvent({ date: '1990-01-01', type: 'evento', title: 'A' })).toThrow('no es válida')
    expect(() => parseEvent({ date: '2026-12-15', type: 'evento', title: 'x'.repeat(121) })).toThrow('longitud')
  })

  it('solo RRHH (y el administrador) lo mantienen', () => {
    expect(isHr(['colaborador'])).toBe(false)
    expect(isHr(['colaborador', 'supervisor', 'direccion'])).toBe(false)
    expect(isHr(['colaborador', 'rrhh'])).toBe(true)
    expect(isHr(['colaborador', 'admin'])).toBe(true)
  })
})

const db = testDb()

describe.skipIf(!db)('calendario con base de datos', () => {
  const dbConfig = db!
  const tag = `c${Date.now().toString(36)}`
  const service = createCalendarService(dbConfig)
  const hr = { email: `rrhh-${tag}@example.test`, roles: ['colaborador', 'rrhh'] as const }
  const worker = { email: `col-${tag}@example.test`, roles: ['colaborador'] as const }
  // Un año lejano para no cruzarse con fechas reales ni con otras pruebas.
  const year = 2091

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    await pool.request().query(`
      DELETE FROM calendar_events WHERE title LIKE '%${tag}%';
      DELETE FROM holidays WHERE name LIKE '%${tag}%';`)
    await closePool()
  })

  it('solo RRHH registra fechas', async () => {
    const input = parseEvent({ date: `${year}-03-15`, type: 'evento', title: `No permitido ${tag}` })
    await expect(service.create(worker, input)).rejects.toThrow('Solo RRHH')
  })

  it('lista fechas de RRHH y festivos del rango, por día; RRHH edita y borra', async () => {
    const pool = await getPool(dbConfig)
    await pool
      .request()
      .input('date', sql.Date, `${year}-03-16`)
      .input('name', sql.NVarChar(100), `Festivo ${tag}`)
      .query('INSERT INTO holidays (holiday_date, name) VALUES (@date, @name)')

    const pay = await service.create(hr, parseEvent({ date: `${year}-03-15`, type: 'pago_nomina', title: `Pago ${tag}` }))
    const cut = await service.create(hr, parseEvent({ date: `${year}-03-15`, type: 'corte_incidencias', title: `Corte ${tag}` }))
    await service.create(hr, parseEvent({ date: `${year}-04-01`, type: 'evento', title: `Fuera ${tag}` }))
    expect(pay).toMatchObject({ key: `e-${pay.eventId}`, date: `${year}-03-15`, type: 'pago_nomina', description: null })

    const march = await service.list({ from: `${year}-03-01`, to: `${year}-03-31` })
    expect(march.map((item) => [item.date, item.type, item.title])).toEqual([
      [`${year}-03-15`, 'pago_nomina', `Pago ${tag}`],
      [`${year}-03-15`, 'corte_incidencias', `Corte ${tag}`],
      [`${year}-03-16`, 'festivo', `Festivo ${tag}`],
    ])
    // Los festivos no se editan aquí.
    expect(march[2]).toMatchObject({ eventId: null })

    const moved = await service.update(
      hr,
      cut.eventId!,
      parseEvent({ date: `${year}-03-20`, type: 'corte_incidencias', title: `Corte movido ${tag}`, description: 'Hasta las 12:00' }),
    )
    expect(moved).toMatchObject({ date: `${year}-03-20`, title: `Corte movido ${tag}`, description: 'Hasta las 12:00' })
    await expect(service.update(worker, cut.eventId!, parseEvent({ date: `${year}-03-20`, type: 'evento', title: 'x' }))).rejects.toThrow('Solo RRHH')

    expect(await service.remove(hr, pay.eventId!)).toEqual({ outcome: 'deleted' })
    await expect(service.remove(hr, pay.eventId!)).rejects.toThrow('no encontrada')
    const after = await service.list({ from: `${year}-03-01`, to: `${year}-03-31` })
    expect(after.map((item) => item.title)).toEqual([`Festivo ${tag}`, `Corte movido ${tag}`])
  })
})
