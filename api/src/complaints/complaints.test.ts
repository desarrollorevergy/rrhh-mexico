import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { afterAll, describe, expect, it } from 'vitest'
import { createApp } from '../app.js'
import { DEV_USER_HEADER, VIEW_AS_HEADER } from '../auth/middleware.js'
import { loadConfig } from '../config/env.js'
import { closePool, getPool } from '../db/pool.js'
import { testDb } from '../db/testSetup.js'
import {
  canAccessComplaintsInbox,
  createGlobalWindowLimiter,
  generateFolio,
  normalizeFolio,
  parseComplaintSubmission,
  parseComplaintUpdate,
} from './rules.js'

describe('reglas del buzón de quejas', () => {
  it('genera folios no ambiguos BQ-XXXX-XXXX y normaliza la entrada del usuario', () => {
    const folio = generateFolio()
    expect(folio).toMatch(/^BQ-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/)
    expect(normalizeFolio(` ${folio.toLowerCase().replaceAll('-', '')} `)).toBe(folio)
    expect(normalizeFolio('BQ-0001')).toBeNull()
    expect(normalizeFolio('SC-0001')).toBeNull()
    expect(normalizeFolio(null)).toBeNull()
  })

  it('bandeja privada: solo RRHH y Ética; el administrador directo queda fuera', () => {
    expect(canAccessComplaintsInbox(['colaborador'])).toBe(false)
    expect(canAccessComplaintsInbox(['colaborador', 'supervisor'])).toBe(false)
    expect(canAccessComplaintsInbox(['colaborador', 'direccion'])).toBe(false)
    expect(canAccessComplaintsInbox(['colaborador', 'admin'])).toBe(false)
    expect(canAccessComplaintsInbox(['colaborador', 'admin', 'rrhh'])).toBe(false)
    expect(canAccessComplaintsInbox(['colaborador', 'rrhh'])).toBe(true)
    expect(canAccessComplaintsInbox(['colaborador', 'etica'])).toBe(true)
  })

  it('valida el envío anónimo y exige solución al marcar como atendido', () => {
    expect(
      parseComplaintSubmission({
        reportType: 'denuncia_etica',
        departmentId: '',
        description: '  Trato inadecuado reiterado en turno nocturno.  ',
      }),
    ).toEqual({
      reportType: 'denuncia_etica',
      departmentId: null,
      description: 'Trato inadecuado reiterado en turno nocturno.',
    })
    expect(() => parseComplaintSubmission({ reportType: 'otro', description: 'Texto suficientemente largo' })).toThrow('tipo')
    expect(() => parseComplaintSubmission({ reportType: 'queja', description: 'corto' })).toThrow('10 caracteres')
    expect(() => parseComplaintSubmission({ reportType: 'queja', departmentId: -3, description: 'Texto suficientemente largo' })).toThrow(
      'departamento',
    )

    expect(parseComplaintUpdate({ status: 'en_investigacion' })).toEqual({ status: 'en_investigacion', resolution: null })
    expect(() => parseComplaintUpdate({ status: 'atendido', resolution: '   ' })).toThrow('documentar la solución')
    expect(parseComplaintUpdate({ status: 'atendido', resolution: ' Se revisó y aplicó medida correctiva ' })).toEqual({
      status: 'atendido',
      resolution: 'Se revisó y aplicó medida correctiva',
    })
  })

  it('limitador global sin IP: frena ráfagas y libera al pasar la ventana', () => {
    let clock = 1000
    const limiter = createGlobalWindowLimiter(2, 60_000, () => clock)
    expect(limiter.allow()).toBe(true)
    expect(limiter.allow()).toBe(true)
    expect(limiter.allow()).toBe(false)
    clock += 60_001
    expect(limiter.allow()).toBe(true)
  })
})

const db = testDb()

describe.skipIf(!db)('Buzón de Quejas por HTTP y base de datos', () => {
  const dbConfig = db!
  const createdFolios: string[] = []

  afterAll(async () => {
    if (createdFolios.length > 0) {
      const pool = await getPool(dbConfig)
      const list = createdFolios.map((f) => `'${f.replaceAll("'", "''")}'`).join(', ')
      await pool.request().query(`
        DELETE FROM complaint_actions WHERE complaint_id IN (SELECT id FROM complaint_reports WHERE folio IN (${list}));
        DELETE FROM complaint_reports WHERE folio IN (${list});`)
    }
    await closePool()
  })

  it('permite enviar y consultar por folio SIN autenticación, sin exponer la descripción original', async () => {
    // DEV_AUTH desactivado: simula producción, sin ninguna cabecera de usuario.
    const config = { ...loadConfig({ DEV_AUTH: 'false' }), db: dbConfig }
    const server = createApp({ webDist: tmpdir() + '/no-existe', config }).listen(0)
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

    try {
      const optionsRes = await fetch(`${baseUrl}/api/public/complaints/options`)
      expect(optionsRes.status).toBe(200)
      const { departments } = (await optionsRes.json()) as { departments: { id: number; name: string }[] }
      expect(departments.length).toBeGreaterThan(0)

      // Mientras tanto, /api/complaints sin sesión responde 401.
      expect((await fetch(`${baseUrl}/api/complaints`)).status).toBe(401)

      const submitRes = await fetch(`${baseUrl}/api/public/complaints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportType: 'denuncia_seguridad',
          departmentId: departments[0]!.id,
          description: 'Falta señalización de riesgo eléctrico en el cuarto de inversores.',
        }),
      })
      expect(submitRes.status).toBe(200)
      const created = (await submitRes.json()) as { folio: string; status: string; description?: string }
      createdFolios.push(created.folio)
      expect(created.status).toBe('pendiente')
      expect(created.description).toBeUndefined()

      // Consulta pública usando minúsculas y sin guiones: funciona y no devuelve la descripción ni el id interno.
      const lookupKey = created.folio.toLowerCase().replaceAll('-', '')
      const lookupRes = await fetch(`${baseUrl}/api/public/complaints/${lookupKey}`)
      expect(lookupRes.status).toBe(200)
      const lookedUp = (await lookupRes.json()) as Record<string, unknown>
      expect(lookedUp).toMatchObject({
        folio: created.folio,
        reportType: 'denuncia_seguridad',
        departmentName: departments[0]!.name,
        status: 'pendiente',
        resolution: null,
      })
      expect(lookedUp.description).toBeUndefined()
      expect(lookedUp.id).toBeUndefined()

      expect((await fetch(`${baseUrl}/api/public/complaints/BQ-9999-9999`)).status).toBe(404)
    } finally {
      server.close()
    }
  })

  it('bloquea al administrador directo, permite «Ver como RRHH/Ética» y registra el flujo de atención', async () => {
    const config = { ...loadConfig({ DEV_AUTH: 'true' }), db: dbConfig }
    const server = createApp({ webDist: tmpdir() + '/no-existe', config }).listen(0)
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

    try {
      const submitRes = await fetch(`${baseUrl}/api/public/complaints`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportType: 'queja',
          description: 'Retraso recurrente en la entrega de equipo de protección personal.',
        }),
      })
      const { folio } = (await submitRes.json()) as { folio: string }
      createdFolios.push(folio)

      const inboxAs = (devUser: string, viewAs?: string) =>
        fetch(`${baseUrl}/api/complaints`, {
          headers: {
            [DEV_USER_HEADER]: devUser,
            ...(viewAs ? { [VIEW_AS_HEADER]: viewAs } : {}),
          },
        })

      // Sin acceso: colaborador, supervisor, Dirección y el propio Administrador sin «Ver como».
      for (const user of ['dev-colaborador', 'dev-supervisor', 'dev-direccion', 'dev-admin']) {
        expect((await inboxAs(user)).status).toBe(403)
      }
      expect((await inboxAs('dev-admin', 'direccion')).status).toBe(403)

      // Con acceso: RRHH, Comité de Ética, y el Administrador cuando elige «Ver como RRHH» o «Ver como Ética».
      expect((await inboxAs('dev-admin', 'rrhh')).status).toBe(200)
      expect((await inboxAs('dev-admin', 'etica')).status).toBe(200)

      const rrhhListRes = await inboxAs('dev-rrhh')
      expect(rrhhListRes.status).toBe(200)
      const list = (await rrhhListRes.json()) as { id: number; folio: string }[]
      const item = list.find((entry) => entry.folio === folio)!
      expect(item).toBeDefined()

      // 1. RRHH pasa a «En investigación».
      const step1 = await fetch(`${baseUrl}/api/complaints/${item.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [DEV_USER_HEADER]: 'dev-rrhh' },
        body: JSON.stringify({ status: 'en_investigacion', resolution: 'Se solicitó informe al almacén.' }),
      })
      expect(step1.status).toBe(200)

      // 2. Comité de Ética intenta marcar «Atendido» sin solución → 400; luego documenta la solución final → 200.
      const missingSol = await fetch(`${baseUrl}/api/complaints/${item.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [DEV_USER_HEADER]: 'dev-etica' },
        body: JSON.stringify({ status: 'atendido', resolution: '' }),
      })
      expect(missingSol.status).toBe(400)

      const step2 = await fetch(`${baseUrl}/api/complaints/${item.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', [DEV_USER_HEADER]: 'dev-etica' },
        body: JSON.stringify({ status: 'atendido', resolution: 'Se repuso el inventario de EPP y se fijó stock mínimo.' }),
      })
      expect(step2.status).toBe(200)
      const detail = (await step2.json()) as { status: string; resolution: string; actions: { status: string }[] }
      expect(detail).toMatchObject({
        status: 'atendido',
        resolution: 'Se repuso el inventario de EPP y se fijó stock mínimo.',
      })
      expect(detail.actions.map((a) => a.status)).toEqual(['en_investigacion', 'atendido'])

      // 3. Quien envió el caso consulta con su folio y ve el estatus «Atendido» y la respuesta.
      const publicCheck = await fetch(`${baseUrl}/api/public/complaints/${folio}`)
      expect(await publicCheck.json()).toMatchObject({
        folio,
        status: 'atendido',
        resolution: 'Se repuso el inventario de EPP y se fijó stock mínimo.',
      })
    } finally {
      server.close()
    }
  })
})
