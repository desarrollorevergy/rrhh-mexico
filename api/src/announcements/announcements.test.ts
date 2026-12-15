import { afterAll, describe, expect, it } from 'vitest'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { isHr, parseAnnouncement, parseLink, parseToday } from './rules.js'
import { createAnnouncementService } from './service.js'

describe('reglas de comunicados', () => {
  it('valida el comunicado: título, categoría y texto obligatorios', () => {
    expect(
      parseAnnouncement({ title: '  Cierre de nómina ', category: 'aviso', body: ' Texto ', linkUrl: ' ', isPinned: true, visibleUntil: '' }),
    ).toEqual({ title: 'Cierre de nómina', category: 'aviso', body: 'Texto', linkUrl: null, isPinned: true, visibleUntil: null })
    expect(parseAnnouncement({ title: 'A', category: 'noticia', body: 'B', visibleUntil: '2026-12-31', isPinned: 'sí' })).toMatchObject({
      visibleUntil: '2026-12-31',
      isPinned: false,
    })
    expect(() => parseAnnouncement({ title: 'A', category: 'evento', body: 'B' })).toThrow('aviso o una noticia')
    expect(() => parseAnnouncement({ title: ' ', category: 'aviso', body: 'B' })).toThrow('título')
    expect(() => parseAnnouncement({ title: 'A', category: 'aviso', body: '' })).toThrow('texto del comunicado')
    expect(() => parseAnnouncement({ title: 'A', category: 'aviso', body: 'B', visibleUntil: '2026-02-30' })).toThrow('fecha de fin')
    expect(() => parseAnnouncement({ title: 'A', category: 'aviso', body: 'x'.repeat(4001) })).toThrow('longitud')
  })

  it('solo admite enlaces https', () => {
    expect(parseLink('https://revergy.sharepoint.com/aviso')).toBe('https://revergy.sharepoint.com/aviso')
    expect(parseLink('')).toBeNull()
    expect(() => parseLink('javascript:alert(1)')).toThrow('https://')
    expect(() => parseLink('http://inseguro.test')).toThrow('https://')
    expect(() => parseLink('sin-protocolo')).toThrow('no es válido')
  })

  it('el día de hoy lo pone el dispositivo; sin él, el del servidor', () => {
    expect(parseToday('2026-12-15')).toBe('2026-12-15')
    expect(parseToday(undefined)).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(() => parseToday('ayer')).toThrow('hoy')
  })

  it('solo RRHH (y el administrador) publican', () => {
    expect(isHr(['colaborador', 'supervisor'])).toBe(false)
    expect(isHr(['colaborador', 'rrhh'])).toBe(true)
    expect(isHr(['colaborador', 'admin'])).toBe(true)
  })
})

const db = testDb()

describe.skipIf(!db)('comunicados con base de datos', () => {
  const dbConfig = db!
  const tag = `a${Date.now().toString(36)}`
  const service = createAnnouncementService(dbConfig)
  const hr = { email: `rrhh-${tag}@example.test`, roles: ['colaborador', 'rrhh'] as const }
  const worker = { email: `col-${tag}@example.test`, roles: ['colaborador'] as const }
  const today = '2026-12-15'
  const input = (title: string, extra: Record<string, unknown> = {}) =>
    parseAnnouncement({ title: `${title} ${tag}`, category: 'aviso', body: 'Texto', ...extra })
  const mine = (list: { title: string }[]) => list.filter((item) => item.title.endsWith(tag)).map((item) => item.title.replace(` ${tag}`, ''))

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    await pool.request().query(`DELETE FROM announcements WHERE title LIKE '%${tag}%'`)
    await closePool()
  })

  it('solo RRHH publica, edita, retira y elimina', async () => {
    await expect(service.create(worker, input('No permitido'))).rejects.toThrow('Solo RRHH')
    const created = await service.create(hr, input('Propio'))
    await expect(service.update(worker, created.id, input('X'))).rejects.toThrow('Solo RRHH')
    await expect(service.setActive(worker, created.id, false)).rejects.toThrow('Solo RRHH')
    await expect(service.remove(worker, created.id)).rejects.toThrow('Solo RRHH')
  })

  it('los colaboradores ven solo los vigentes, fijados primero; RRHH ve todos con all', async () => {
    const old = await service.create(hr, input('Antiguo'))
    await service.create(hr, input('Fijado', { isPinned: true, linkUrl: 'https://revergy.sharepoint.com/x' }))
    await service.create(hr, input('Vence hoy', { visibleUntil: today }))
    const expired = await service.create(hr, input('Vencido', { visibleUntil: '2026-12-14' }))
    const retired = await service.create(hr, input('Retirado'))
    await service.setActive(hr, retired.id, false)

    const visible = mine(await service.list(worker, { today, all: true }))
    expect(visible[0]).toBe('Fijado')
    expect(visible).toContain('Vence hoy')
    expect(visible).toContain('Antiguo')
    expect(visible).not.toContain('Vencido')
    expect(visible).not.toContain('Retirado')

    const everything = mine(await service.list(hr, { today, all: true }))
    expect(everything).toEqual(expect.arrayContaining(['Vencido', 'Retirado']))

    // Un colaborador no abre uno retirado o vencido; RRHH sí.
    await expect(service.get(worker, retired.id, today)).rejects.toThrow('no encontrado')
    await expect(service.get(worker, expired.id, today)).rejects.toThrow('no encontrado')
    expect((await service.get(hr, retired.id, today)).isActive).toBe(false)
    expect((await service.get(worker, old.id, today)).title).toBe(`Antiguo ${tag}`)

    const edited = await service.update(hr, old.id, input('Antiguo editado', { category: 'noticia', isPinned: true }))
    expect(edited).toMatchObject({ category: 'noticia', isPinned: true, isActive: true })
    expect((await service.setActive(hr, retired.id, true)).isActive).toBe(true)

    expect(await service.remove(hr, expired.id)).toEqual({ outcome: 'deleted' })
    await expect(service.get(hr, expired.id, today)).rejects.toThrow('no encontrado')
  })
})
