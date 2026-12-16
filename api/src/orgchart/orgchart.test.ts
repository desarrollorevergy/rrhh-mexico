import { afterAll, describe, expect, it } from 'vitest'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { parseSupervisorChange, wouldCreateCycle } from './rules.js'
import { createOrgChartService } from './service.js'

describe('reglas del organigrama', () => {
  it('detecta ciclos: uno mismo o alguien que depende de la persona', () => {
    // 1 ← 2 ← 3 (3 depende de 2, que depende de 1)
    const supervisorOf = new Map<number, number | null>([[1, null], [2, 1], [3, 2], [4, null]])
    expect(wouldCreateCycle(supervisorOf, 1, 1)).toBe(true)
    expect(wouldCreateCycle(supervisorOf, 1, 3)).toBe(true)
    expect(wouldCreateCycle(supervisorOf, 2, 3)).toBe(true)
    expect(wouldCreateCycle(supervisorOf, 3, 1)).toBe(false)
    expect(wouldCreateCycle(supervisorOf, 1, 4)).toBe(false)
  })

  it('el responsable es un id o null', () => {
    expect(parseSupervisorChange({ supervisorId: 7 })).toBe(7)
    expect(parseSupervisorChange({ supervisorId: null })).toBeNull()
    expect(() => parseSupervisorChange({})).toThrow('no es válido')
    expect(() => parseSupervisorChange({ supervisorId: '7' })).toThrow('no es válido')
  })
})

const db = testDb()

describe.skipIf(!db)('organigrama con base de datos', () => {
  const dbConfig = db!
  const tag = `o${Date.now().toString(36)}`
  const service = createOrgChartService(dbConfig)
  const hr = { roles: ['colaborador', 'rrhh'] as const }
  const worker = { roles: ['colaborador'] as const }

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    await pool.request().query(`UPDATE employees SET supervisor_id = NULL WHERE email LIKE '%${tag}@example.test'`)
    await pool.request().query(`DELETE FROM employees WHERE email LIKE '%${tag}@example.test'`)
    await closePool()
  })

  it('muestra activos con su responsable activo y solo RRHH lo cambia, sin ciclos', async () => {
    const pool = await getPool(dbConfig)
    const insert = async (name: string, active: number, supervisorId: number | null) =>
      (
        await pool
          .request()
          .input('supervisorId', supervisorId)
          .query<{ id: number }>(`
            INSERT INTO employees (employee_number, full_name, email, job_title, personal_phone, is_active, supervisor_id)
            OUTPUT INSERTED.id
            VALUES ('${tag}-${name}', '${name} ${tag}', '${name}-${tag}@example.test', 'Puesto', '555 999', ${active}, @supervisorId)`)
      ).recordset[0]!.id
    const boss = await insert('jefa', 1, null)
    const lead = await insert('lider', 1, boss)
    const tech = await insert('tecnico', 1, lead)
    const gone = await insert('baja', 0, null)
    const orphan = await insert('huerfano', 1, gone)

    const mine = (await service.list()).filter((person) => person.fullName.endsWith(tag))
    expect(mine.map((person) => person.id).sort()).toEqual([boss, lead, tech, orphan].sort())
    expect(mine.find((person) => person.id === orphan)!.supervisorId).toBeNull()
    expect(mine.find((person) => person.id === tech)!.supervisorId).toBe(lead)
    expect(Object.keys(mine[0]!).sort()).toEqual(['department', 'email', 'fullName', 'id', 'jobTitle', 'supervisorId', 'workPhone'])

    await expect(service.setSupervisor(worker, orphan, boss)).rejects.toThrow('Solo RRHH')
    await expect(service.setSupervisor(hr, boss, tech)).rejects.toThrow('no pueden supervisarse')
    await expect(service.setSupervisor(hr, orphan, gone)).rejects.toThrow('empleado activo')
    await expect(service.setSupervisor(hr, gone, boss)).rejects.toThrow('no encontrado')

    const updated = await service.setSupervisor(hr, orphan, boss)
    expect(updated.find((person) => person.id === orphan)!.supervisorId).toBe(boss)
    const cleared = await service.setSupervisor(hr, tech, null)
    expect(cleared.find((person) => person.id === tech)!.supervisorId).toBeNull()
  })
})
