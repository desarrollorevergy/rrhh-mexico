import { afterAll, describe, expect, it } from 'vitest'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { isHr, parseDocument, parseUrl } from './rules.js'
import { createDocumentService } from './service.js'

describe('reglas de formatos y políticas', () => {
  it('valida el documento: tipo, título y enlace obligatorios', () => {
    expect(parseDocument({ type: 'formato', title: ' Solicitud de permiso ', description: ' ', url: 'https://revergy.sharepoint.com/f' })).toEqual({
      type: 'formato',
      title: 'Solicitud de permiso',
      description: null,
      url: 'https://revergy.sharepoint.com/f',
    })
    expect(() => parseDocument({ type: 'manual', title: 'A', url: 'https://x.test' })).toThrow('formato o una política')
    expect(() => parseDocument({ type: 'politica', title: '', url: 'https://x.test' })).toThrow('título')
    expect(() => parseDocument({ type: 'politica', title: 'A', url: '' })).toThrow('enlace es obligatorio')
    expect(() => parseDocument({ type: 'politica', title: 'A', url: 'https://x.test', description: 'x'.repeat(501) })).toThrow('longitud')
  })

  it('solo admite enlaces https', () => {
    expect(() => parseUrl('javascript:alert(1)')).toThrow('https://')
    expect(() => parseUrl('http://inseguro.test')).toThrow('https://')
    expect(() => parseUrl('sin-protocolo')).toThrow('no es válido')
  })

  it('solo RRHH (y el administrador) publican', () => {
    expect(isHr(['colaborador', 'supervisor'])).toBe(false)
    expect(isHr(['colaborador', 'rrhh'])).toBe(true)
    expect(isHr(['colaborador', 'admin'])).toBe(true)
  })
})

const db = testDb()

describe.skipIf(!db)('formatos y políticas con base de datos', () => {
  const dbConfig = db!
  const tag = `d${Date.now().toString(36)}`
  const service = createDocumentService(dbConfig)
  const hr = { email: `rrhh-${tag}@example.test`, roles: ['colaborador', 'rrhh'] as const }
  const worker = { email: `col-${tag}@example.test`, roles: ['colaborador'] as const }
  const input = (title: string, type = 'formato') => parseDocument({ type, title: `${title} ${tag}`, url: 'https://revergy.sharepoint.com/doc' })

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    await pool.request().query(`DELETE FROM hr_documents WHERE title LIKE '%${tag}%'`)
    await closePool()
  })

  it('RRHH publica, edita y elimina; el colaborador solo consulta', async () => {
    await expect(service.create(worker, input('No permitido'))).rejects.toThrow('Solo RRHH')
    const policy = await service.create(hr, input('Código de conducta', 'politica'))
    const form = await service.create(hr, input('Alta de beneficiario'))
    await expect(service.update(worker, form.id, input('X'))).rejects.toThrow('Solo RRHH')
    await expect(service.remove(worker, form.id)).rejects.toThrow('Solo RRHH')

    const mine = (await service.list()).filter((doc) => doc.title.endsWith(tag))
    expect(mine.map((doc) => doc.type)).toEqual(['formato', 'politica'])

    const edited = await service.update(hr, form.id, parseDocument({ type: 'formato', title: `Alta de beneficiario v2 ${tag}`, description: 'Para el seguro', url: 'https://revergy.sharepoint.com/v2' }))
    expect(edited).toMatchObject({ description: 'Para el seguro', url: 'https://revergy.sharepoint.com/v2' })

    expect(await service.remove(hr, policy.id)).toEqual({ outcome: 'deleted' })
    await expect(service.remove(hr, policy.id)).rejects.toThrow('no encontrado')
  })
})
