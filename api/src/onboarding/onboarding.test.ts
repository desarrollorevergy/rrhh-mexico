import sql from 'mssql'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { isHr, parseMaterial, parseMaterialUrl, parseMoveDirection } from './rules.js'
import { createOnboardingService } from './service.js'

describe('reglas de onboarding', () => {
  it('valida el material: título y enlace https obligatorios, perfil opcional', () => {
    expect(
      parseMaterial({ title: '  Reglamento interior ', url: ' https://revergy.sharepoint.com/reglamento.pdf ', description: '  ' }),
    ).toEqual({
      title: 'Reglamento interior',
      description: null,
      url: 'https://revergy.sharepoint.com/reglamento.pdf',
      jobProfileId: null,
      isActive: true,
    })
    expect(parseMaterial({ title: 'Seguridad', url: 'https://x.test/a', jobProfileId: '7', isActive: false })).toMatchObject({
      jobProfileId: 7,
      isActive: false,
    })

    expect(() => parseMaterial({ title: ' ', url: 'https://x.test' })).toThrow('título')
    expect(() => parseMaterial({ title: 'A', url: '' })).toThrow('enlace es obligatorio')
    expect(() => parseMaterial({ title: 'A', url: 'https://x.test', jobProfileId: 'abc' })).toThrow('perfil')
  })

  it('solo admite enlaces https completos', () => {
    expect(parseMaterialUrl('https://www.youtube.com/watch?v=1')).toBe('https://www.youtube.com/watch?v=1')
    expect(() => parseMaterialUrl('http://inseguro.test')).toThrow('https://')
    expect(() => parseMaterialUrl('javascript:alert(1)')).toThrow('https://')
    expect(() => parseMaterialUrl('revergy.sharepoint.com/doc')).toThrow('no es válido')
  })

  it('permisos y dirección de orden', () => {
    expect(isHr(['colaborador'])).toBe(false)
    expect(isHr(['colaborador', 'supervisor'])).toBe(false)
    expect(isHr(['colaborador', 'rrhh'])).toBe(true)
    expect(isHr(['colaborador', 'admin'])).toBe(true)
    expect(parseMoveDirection({ direction: 'up' })).toBe('up')
    expect(() => parseMoveDirection({ direction: 'left' })).toThrow('Dirección')
  })
})

const db = testDb()

describe.skipIf(!db)('catálogo de materiales con base de datos', () => {
  const dbConfig = db!
  const tag = `o${Date.now().toString(36)}`
  const service = createOnboardingService(dbConfig)
  const hr = { email: `rrhh-${tag}@example.test`, roles: ['colaborador', 'rrhh'] as const }
  const boss = { email: `jefe-${tag}@example.test`, roles: ['colaborador', 'supervisor'] as const }
  let profileId = 0
  let groupProfileId = 0
  let inactiveProfileId = 0

  beforeAll(async () => {
    const pool = await getPool(dbConfig)
    const dept = (await pool.request().query<{ id: number }>('SELECT TOP 1 id FROM departments WHERE is_active = 1 ORDER BY id'))
      .recordset[0]!.id
    const insertProfile = async (title: string, active: boolean) =>
      (
        await pool
          .request()
          .input('title', sql.NVarChar(100), title)
          .input('dept', sql.Int, dept)
          .input('active', sql.Bit, active)
          .query<{ id: number }>(`
            INSERT INTO job_profiles (title, department_id, objective, main_functions, education, experience, technical_knowledge, is_active)
            OUTPUT INSERTED.id VALUES (@title, @dept, 'o', 'f', 'e', 'x', 't', @active)`)
      ).recordset[0]!.id
    profileId = await insertProfile(`Técnico ${tag}`, true)
    // Grupo propio de la prueba para el orden: el grupo general puede tener materiales reales.
    groupProfileId = await insertProfile(`Grupo ${tag}`, true)
    inactiveProfileId = await insertProfile(`Antiguo ${tag}`, false)
  })

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    await pool.request().query(`
      DELETE FROM onboarding_materials WHERE title LIKE '%${tag}%';
      DELETE FROM job_profiles WHERE title LIKE '%${tag}%';`)
    await closePool()
  })

  const material = (title: string, jobProfileId: number | null = null) =>
    parseMaterial({ title: `${title} ${tag}`, url: 'https://revergy.sharepoint.com/doc', jobProfileId })

  it('solo RRHH administra el catálogo', async () => {
    await expect(service.listMaterials(boss)).rejects.toThrow('Solo RRHH')
    await expect(service.createMaterial(boss, material('No permitido'))).rejects.toThrow('Solo RRHH')
  })

  it('crea, ordena dentro de su grupo, edita y borra', async () => {
    const general = await service.createMaterial(hr, material('General'))
    expect(general.jobProfileId).toBeNull()
    const a = await service.createMaterial(hr, material('Grupo A', groupProfileId))
    const b = await service.createMaterial(hr, material('Grupo B', groupProfileId))
    const c = await service.createMaterial(hr, material('Puesto C', profileId))
    expect(c).toMatchObject({ jobProfileId: profileId, jobProfileTitle: `Técnico ${tag}` })
    // Cada grupo tiene su propio orden: B va después de A.
    expect(b.sortOrder).toBeGreaterThan(a.sortOrder)

    // No se asigna a un perfil inactivo.
    await expect(service.createMaterial(hr, material('Inactivo', inactiveProfileId))).rejects.toThrow('inactivo')

    const mine = (list: { id: number; title: string }[]) => list.filter((m) => m.title.includes(tag)).map((m) => m.id)

    // Los generales van primero; luego los grupos por título del perfil («Grupo…» antes que «Técnico…»).
    let list = await service.moveMaterial(hr, b.id, 'up')
    expect(mine(list)).toEqual([general.id, b.id, a.id, c.id])
    // En el extremo no cambia nada.
    list = await service.moveMaterial(hr, b.id, 'up')
    expect(mine(list)).toEqual([general.id, b.id, a.id, c.id])
    list = await service.moveMaterial(hr, b.id, 'down')
    expect(mine(list)).toEqual([general.id, a.id, b.id, c.id])

    // Pasar A a otro perfil lo coloca al final de ese grupo.
    const moved = await service.updateMaterial(hr, a.id, parseMaterial({ title: `Grupo A ${tag}`, url: 'https://x.test/nuevo', jobProfileId: profileId, isActive: false }))
    expect(moved).toMatchObject({ jobProfileId: profileId, url: 'https://x.test/nuevo', isActive: false })
    expect(moved.sortOrder).toBeGreaterThan(c.sortOrder)

    expect(await service.removeMaterial(hr, b.id)).toEqual({ outcome: 'deleted' })
    await expect(service.getMaterial(hr, b.id)).rejects.toThrow('no encontrado')
  })

  it('un material conserva su perfil aunque este se haya desactivado', async () => {
    const pool = await getPool(dbConfig)
    const created = await service.createMaterial(hr, material('Conserva', profileId))
    await pool.request().input('id', sql.Int, profileId).query('UPDATE job_profiles SET is_active = 0 WHERE id = @id')
    try {
      const updated = await service.updateMaterial(hr, created.id, material('Conserva editado', profileId))
      expect(updated.jobProfileId).toBe(profileId)
      const options = await service.materialOptions(hr)
      expect(options.jobProfiles.some((p) => p.id === profileId)).toBe(false)
    } finally {
      await pool.request().input('id', sql.Int, profileId).query('UPDATE job_profiles SET is_active = 1 WHERE id = @id')
    }
  })
})
