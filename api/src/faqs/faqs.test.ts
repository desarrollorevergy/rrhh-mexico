import { afterAll, describe, expect, it } from 'vitest'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import { createDirectoryService } from '../directory/service.js'
import { parseFaq } from './rules.js'
import { createFaqService } from './service.js'

describe('reglas de preguntas frecuentes', () => {
  it('pregunta y respuesta obligatorias, con longitud máxima', () => {
    expect(parseFaq({ question: ' ¿Cuándo pagan? ', answer: ' Los días 15 y 30. ' })).toEqual({ question: '¿Cuándo pagan?', answer: 'Los días 15 y 30.' })
    expect(() => parseFaq({ question: '', answer: 'A' })).toThrow('pregunta')
    expect(() => parseFaq({ question: 'P', answer: ' ' })).toThrow('respuesta')
    expect(() => parseFaq({ question: 'x'.repeat(301), answer: 'A' })).toThrow('longitud')
  })
})

const db = testDb()

describe.skipIf(!db)('preguntas frecuentes y directorio con base de datos', () => {
  const dbConfig = db!
  const tag = `f${Date.now().toString(36)}`
  const faqs = createFaqService(dbConfig)
  const hr = { email: `rrhh-${tag}@example.test`, roles: ['colaborador', 'rrhh'] as const }
  const worker = { email: `col-${tag}@example.test`, roles: ['colaborador'] as const }

  afterAll(async () => {
    const pool = await getPool(dbConfig)
    await pool.request().query(`DELETE FROM faqs WHERE question LIKE '%${tag}%'`)
    await pool.request().query(`DELETE FROM employees WHERE email LIKE '%${tag}@example.test'`)
    await closePool()
  })

  it('RRHH publica, edita y elimina; el colaborador solo consulta', async () => {
    await expect(faqs.create(worker, parseFaq({ question: `No ${tag}`, answer: 'A' }))).rejects.toThrow('Solo RRHH')
    const first = await faqs.create(hr, parseFaq({ question: `¿Primera? ${tag}`, answer: 'Sí' }))
    const second = await faqs.create(hr, parseFaq({ question: `¿Segunda? ${tag}`, answer: 'También' }))
    const mine = (await faqs.list()).filter((faq) => faq.question.endsWith(tag))
    expect(mine.map((faq) => faq.id)).toEqual([first.id, second.id])
    expect((await faqs.update(hr, first.id, parseFaq({ question: `¿Primera editada? ${tag}`, answer: 'No' }))).answer).toBe('No')
    await expect(faqs.remove(worker, second.id)).rejects.toThrow('Solo RRHH')
    expect(await faqs.remove(hr, second.id)).toEqual({ outcome: 'deleted' })
  })

  it('el directorio muestra solo activos y solo datos laborales', async () => {
    const pool = await getPool(dbConfig)
    await pool.request().query(`
      INSERT INTO employees (employee_number, full_name, email, job_title, work_phone, personal_phone, rfc, is_active)
      VALUES ('${tag}-1', 'Activa ${tag}', 'activa-${tag}@example.test', 'Analista', '555 100', '555 999', NULL, 1),
             ('${tag}-2', 'Baja ${tag}', 'baja-${tag}@example.test', 'Técnico', NULL, NULL, NULL, 0)`)
    const entries = (await createDirectoryService(dbConfig).list()).filter((entry) => entry.fullName.endsWith(tag))
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ fullName: `Activa ${tag}`, jobTitle: 'Analista', workPhone: '555 100' })
    expect(Object.keys(entries[0]!).sort()).toEqual(['department', 'email', 'fullName', 'id', 'jobTitle', 'supervisorName', 'workPhone'])
  })
})
