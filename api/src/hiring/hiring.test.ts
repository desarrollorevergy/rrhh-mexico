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
import {
  canCreate,
  canSeeCandidates,
  canUseModule,
  folioOf,
  minStartDate,
  parseAddCandidate,
  parseCandidate,
  parseEvaluation,
  parseFormUrl,
  parseHireCandidate,
  parseHiring,
  seesAll,
  stageOf,
} from './rules.js'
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
    expect(stageOf('approved', 1, true)).toBe('filled')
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

  it('candidato: nombre, al menos un medio de contacto válido y origen', () => {
    const candidate = { fullName: ' Ana Pérez ', email: ' Ana@Example.test ', source: 'correo' }
    expect(parseCandidate(candidate)).toEqual({
      fullName: 'Ana Pérez',
      email: 'ana@example.test',
      phone: null,
      education: null,
      experience: null,
      source: 'correo',
      notes: null,
    })
    expect(parseCandidate({ fullName: 'Luis', phone: '+52 662 123 4567', source: 'otro' }).phone).toBe('+52 662 123 4567')
    expect(() => parseCandidate({ fullName: 'Luis', source: 'otro' })).toThrow('medio de contacto')
    expect(() => parseCandidate({ ...candidate, email: 'no-es-correo' })).toThrow('correo')
    expect(() => parseCandidate({ ...candidate, phone: 'abc' })).toThrow('teléfono')
    expect(() => parseCandidate({ ...candidate, source: 'portal' })).toThrow('dónde llegó')
    expect(() => parseCandidate({ ...candidate, fullName: '' })).toThrow('nombre')
    expect(parseAddCandidate({ candidateId: 4 })).toEqual({ candidateId: 4 })
    expect(() => parseAddCandidate({ candidateId: 'x' })).toThrow()
  })

  it('ven los candidatos RRHH y quien pidió la vacante; Dirección, no', () => {
    expect(canSeeCandidates(['colaborador', 'rrhh'], false)).toBe(true)
    expect(canSeeCandidates(['colaborador', 'supervisor'], true)).toBe(true)
    expect(canSeeCandidates(['colaborador', 'supervisor'], false)).toBe(false)
    expect(canSeeCandidates(['colaborador', 'direccion'], false)).toBe(false)
  })

  it('evaluación: de 0 a 100 con hasta dos decimales; enlace https', () => {
    expect(parseEvaluation({ score: 85.5, comment: ' Buen manejo de tableros ' })).toEqual({ score: 85.5, comment: 'Buen manejo de tableros' })
    expect(parseEvaluation({ score: 0 })).toEqual({ score: 0, comment: null })
    expect(() => parseEvaluation({ score: 101 })).toThrow('0 a 100')
    expect(() => parseEvaluation({ score: -1 })).toThrow('0 a 100')
    expect(() => parseEvaluation({ score: '80' })).toThrow('0 a 100')
    expect(() => parseEvaluation({ score: 80.123 })).toThrow('dos decimales')
    expect(parseFormUrl({ url: ' https://forms.office.com/r/abc ' })).toBe('https://forms.office.com/r/abc')
    expect(parseFormUrl({ url: '' })).toBeNull()
    expect(() => parseFormUrl({ url: 'http://forms.office.com/r/abc' })).toThrow('https')
    expect(() => parseFormUrl({ url: 'no es enlace' })).toThrow('no es válido')
  })

  it('contratación: fecha obligatoria; número y correo de empresa opcionales; fin solo por proyecto', () => {
    expect(parseHireCandidate({ hireDate: '2026-12-01' }, 'indefinido')).toEqual({
      hireDate: '2026-12-01',
      contractEnd: null,
      employeeNumber: null,
      email: null,
    })
    expect(
      parseHireCandidate(
        { hireDate: '2026-12-01', contractEnd: '2027-06-01', employeeNumber: ' 2050 ', email: ' Nuevo@Revergy.test ' },
        'proyecto',
      ),
    ).toEqual({
      hireDate: '2026-12-01',
      contractEnd: '2027-06-01',
      employeeNumber: '2050',
      email: 'nuevo@revergy.test',
    })
    // En indefinido no guarda fin de contrato aunque viaje.
    expect(parseHireCandidate({ hireDate: '2026-12-01', contractEnd: '2027-06-01' }, 'indefinido').contractEnd).toBeNull()
    expect(() => parseHireCandidate({ hireDate: '2026-02-30' }, 'indefinido')).toThrow('fecha de ingreso')
    expect(() => parseHireCandidate({ hireDate: '2026-12-01', contractEnd: '2026-11-30' }, 'proyecto')).toThrow('anterior al ingreso')
    expect(() => parseHireCandidate({ hireDate: '2026-12-01', email: 'mal' }, 'indefinido')).toThrow('correo de empresa')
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
      DECLARE @hired TABLE (id INT);
      INSERT INTO @hired (id)
      SELECT hired_employee_id FROM hiring_candidates
      WHERE hiring_request_id IN (SELECT id FROM hiring_requests WHERE requested_by IN (${mine}))
        AND hired_employee_id IS NOT NULL;
      DELETE FROM hiring_candidates WHERE hiring_request_id IN (SELECT id FROM hiring_requests WHERE requested_by IN (${mine}));
      DELETE FROM hiring_requests WHERE requested_by IN (${mine});
      DELETE FROM talent_candidates WHERE created_by IN (${mine});
      DELETE FROM approval_actions WHERE request_id IN (SELECT id FROM approval_requests WHERE requester_id IN (${mine}));
      DELETE FROM approval_requests WHERE requester_id IN (${mine});
      DELETE FROM employees WHERE id IN (SELECT id FROM @hired);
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
    expect(created.progress.map((step) => step.state)).toEqual(['done', 'current', 'pending', 'pending', 'pending'])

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
    expect(authorized.progress.map((step) => step.state)).toEqual(['done', 'done', 'done', 'done', 'pending'])
  })

  it('el rechazo exige motivo y es definitivo', async () => {
    const created = await service.create(actors.boss!, input, MX)
    const rejected = await service.reject(actors.hr!, created.id, 'Sin presupuesto')
    expect(rejected.stage).toBe('rejected')
    expect(rejected.progress.map((step) => step.state)).toEqual(['done', 'rejected', 'skipped', 'skipped', 'skipped'])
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

  describe('candidatos', () => {
    const authorize = async (actor: Actor) => {
      const created = await service.create(actor, input, MX)
      await service.approve(actors.hr!, created.id, null)
      await service.approve(actors.dir!, created.id, null)
      return created.id
    }
    const newCandidate = (name: string) =>
      parseAddCandidate({ candidate: { fullName: `${name} ${tag}`, email: `${name}-${tag}@example.test`, source: 'correo' } })

    it('solo se vinculan a vacantes autorizadas y solo RRHH los vincula', async () => {
      const pending = await service.create(actors.boss!, input, MX)
      await expect(service.addCandidate(actors.hr!, pending.id, newCandidate('temprano'))).rejects.toThrow('autorizada')
      const id = await authorize(actors.boss!)
      await expect(service.addCandidate(actors.boss!, id, newCandidate('jefe'))).rejects.toThrow('Solo RRHH')
    })

    it('flujo: RRHH vincula, el responsable elige, descarta con motivo y deshace', async () => {
      const id = await authorize(actors.boss!)
      const withOne = await service.addCandidate(actors.hr!, id, newCandidate('ana'))
      expect(withOne.canAddCandidates).toBe(true)
      const withTwo = await service.addCandidate(actors.hr!, id, newCandidate('luis'))
      expect(withTwo.candidateSummary).toEqual({
        total: 2,
        pending: 2,
        shortlisted: 0,
        selected: 0,
        hired: 0,
        discarded: 0,
        evaluated: 0,
      })
      const [ana, luis] = withTwo.candidates!

      // El responsable los ve en cuanto RRHH los vincula; Dirección solo ve la vacante y el resumen.
      const bossView = await service.get(actors.boss!, id)
      expect(bossView.candidates?.map((item) => item.fullName)).toEqual([`ana ${tag}`, `luis ${tag}`])
      expect(bossView.canChooseCandidates).toBe(true)
      const dirView = await service.get(actors.dir!, id)
      expect(dirView.candidates).toBeNull()
      expect(dirView.candidateSummary.total).toBe(2)

      // Solo elige quien la pidió: ni RRHH ni otro responsable.
      await expect(service.shortlist(actors.hr!, id, ana!.linkId)).rejects.toThrow('Solo quien pidió')
      await expect(service.shortlist(actors.other!, id, ana!.linkId)).rejects.toThrow('Solo quien pidió')

      await service.shortlist(actors.boss!, id, ana!.linkId)
      const discarded = await service.discard(actors.boss!, id, luis!.linkId, 'Sin experiencia en subestaciones')
      expect(discarded.candidateSummary).toEqual({
        total: 2,
        pending: 0,
        shortlisted: 1,
        selected: 0,
        hired: 0,
        discarded: 1,
        evaluated: 0,
      })
      expect(discarded.candidates![1]).toMatchObject({ status: 'discarded', discardReason: 'Sin experiencia en subestaciones' })

      // Ya revisado: RRHH no lo puede quitar; el responsable deshace y entonces sí.
      await expect(service.removeCandidate(actors.hr!, id, luis!.linkId)).rejects.toThrow('Ya se revisó')
      const undone = await service.undoChoice(actors.boss!, id, luis!.linkId)
      expect(undone.candidates![1]).toMatchObject({ status: 'pending', discardReason: null, decidedByName: null })
      const removed = await service.removeCandidate(actors.hr!, id, luis!.linkId)
      expect(removed.candidateSummary.total).toBe(1)
    })

    it('el banco no repite correos; un candidato existente se vincula a otra vacante', async () => {
      const first = await authorize(actors.boss!)
      const second = await authorize(actors.boss!)
      await service.addCandidate(actors.hr!, first, newCandidate('eva'))
      await expect(service.addCandidate(actors.hr!, second, newCandidate('eva'))).rejects.toThrow('Banco de Talentos')

      const found = await service.searchTalent(actors.hr!, second, `eva ${tag}`)
      expect(found).toHaveLength(1)
      // En la vacante donde ya está, no sale en la búsqueda.
      expect(await service.searchTalent(actors.hr!, first, `eva ${tag}`)).toHaveLength(0)
      await expect(service.searchTalent(actors.boss!, second, 'eva')).rejects.toThrow('Solo RRHH')

      const linked = await service.addCandidate(actors.hr!, second, { candidateId: found[0]!.id })
      expect(linked.candidates?.[0]?.fullName).toBe(`eva ${tag}`)
      await expect(service.addCandidate(actors.hr!, second, { candidateId: found[0]!.id })).rejects.toThrow('ya está en esta vacante')
    })

    it('un candidato de otra vacante no se puede tocar desde esta', async () => {
      const first = await authorize(actors.boss!)
      const second = await authorize(actors.boss!)
      const view = await service.addCandidate(actors.hr!, first, newCandidate('mia'))
      await expect(service.shortlist(actors.boss!, second, view.candidates![0]!.linkId)).rejects.toThrow('no encontrado')
    })

    it('evaluación técnica: RRHH la registra una vez y el responsable decide después', async () => {
      const id = await authorize(actors.boss!)
      const view = await service.addCandidate(actors.hr!, id, newCandidate('teo'))
      const linkId = view.candidates![0]!.linkId

      // Enlace del formulario: uno por vacante, lo pone RRHH; Dirección no lo ve.
      await expect(service.setFormUrl(actors.boss!, id, 'https://forms.office.com/r/x')).rejects.toThrow('Solo RRHH')
      const withForm = await service.setFormUrl(actors.hr!, id, 'https://forms.office.com/r/x')
      expect(withForm).toMatchObject({ evaluationFormUrl: 'https://forms.office.com/r/x', canEvaluate: true })
      expect((await service.get(actors.boss!, id)).evaluationFormUrl).toBe('https://forms.office.com/r/x')
      expect((await service.get(actors.dir!, id)).evaluationFormUrl).toBeNull()

      // Solo se evalúa a quien pasa a evaluación, y solo RRHH.
      const score = { score: 72.5, comment: 'Le faltó normatividad' }
      await expect(service.evaluate(actors.hr!, id, linkId, score)).rejects.toThrow('pasan a evaluación')
      await service.shortlist(actors.boss!, id, linkId)
      await expect(service.evaluate(actors.boss!, id, linkId, score)).rejects.toThrow('Solo RRHH')
      const evaluated = await service.evaluate(actors.hr!, id, linkId, score)
      expect(evaluated.candidates![0]).toMatchObject({ evaluationScore: 72.5, evaluationComment: 'Le faltó normatividad' })
      expect(evaluated.candidateSummary.evaluated).toBe(1)

      // No se corrige; ya no vuelve a «Sin revisar»; el responsable sí puede descartarlo.
      await expect(service.evaluate(actors.hr!, id, linkId, { score: 90, comment: null })).rejects.toThrow('no se puede corregir')
      await expect(service.undoChoice(actors.boss!, id, linkId)).rejects.toThrow('Ya tiene evaluación')
      await expect(service.shortlist(actors.boss!, id, linkId)).rejects.toThrow('Ya revisaste')
      const discarded = await service.discard(actors.boss!, id, linkId, 'Calificación baja')
      expect(discarded.candidates![0]).toMatchObject({ status: 'discarded', evaluationScore: 72.5 })
      await expect(service.undoChoice(actors.boss!, id, linkId)).rejects.toThrow('Ya tiene evaluación')
    })

    it('contratación: el responsable elige evaluados, RRHH crea la ficha y al cubrir las plazas se cierra la vacante', async () => {
      // Vacante de 2 plazas por proyecto.
      const id = await authorize(actors.boss!)
      await service.addCandidate(
        actors.hr!,
        id,
        parseAddCandidate({
          candidate: { fullName: `sofia ${tag}`, email: `sofia-personal-${tag}@example.test`, phone: '+52 55 1111 2222', source: 'correo' },
        }),
      )
      await service.addCandidate(actors.hr!, id, newCandidate('diego'))
      const afterAdd = await service.addCandidate(actors.hr!, id, newCandidate('elena'))
      const [sofia, diego, elena] = afterAdd.candidates!

      // No se puede elegir sin pasar a evaluación ni sin calificación registrada.
      await expect(service.selectCandidate(actors.boss!, id, sofia!.linkId)).rejects.toThrow('ya evaluado')
      await service.shortlist(actors.boss!, id, sofia!.linkId)
      await service.shortlist(actors.boss!, id, diego!.linkId)
      await service.shortlist(actors.boss!, id, elena!.linkId)
      await expect(service.selectCandidate(actors.boss!, id, sofia!.linkId)).rejects.toThrow('ya evaluado')

      await service.evaluate(actors.hr!, id, sofia!.linkId, { score: 92, comment: 'Excelente' })
      await service.evaluate(actors.hr!, id, diego!.linkId, { score: 84, comment: null })
      await service.evaluate(actors.hr!, id, elena!.linkId, { score: 78, comment: null })

      // Solo elige quien pidió la vacante, y RRHH no contrata antes de que la elijan.
      await expect(service.selectCandidate(actors.hr!, id, sofia!.linkId)).rejects.toThrow('Solo quien pidió')
      await expect(service.hireCandidate(actors.hr!, id, sofia!.linkId, { hireDate: '2026-12-01' })).rejects.toThrow('Primero debe elegirlo')

      const afterFirstSelect = await service.selectCandidate(actors.boss!, id, sofia!.linkId)
      expect(afterFirstSelect.candidates![0]).toMatchObject({ status: 'selected', selectedByName: `Contratación jefe ${tag}` })

      // No se pueden elegir más candidatos que las plazas disponibles (2).
      await service.selectCandidate(actors.boss!, id, diego!.linkId)
      await expect(service.selectCandidate(actors.boss!, id, elena!.linkId)).rejects.toThrow('todas las plazas')

      // Si un elegido rechaza la oferta, se puede descartar con motivo y elegir al siguiente.
      await service.discard(actors.boss!, id, diego!.linkId, 'Rechazó la oferta económica')
      await service.selectCandidate(actors.boss!, id, elena!.linkId)

      // Solo RRHH formaliza la contratación.
      await expect(service.hireCandidate(actors.boss!, id, sofia!.linkId, { hireDate: '2026-12-01' })).rejects.toThrow('Solo RRHH')

      // 1ª contratación: sin número ni correo de empresa → número AUTO-<id> y correo NULL; la vacante sigue abierta (1 de 2).
      const afterFirstHire = await service.hireCandidate(actors.hr!, id, sofia!.linkId, {
        hireDate: '2026-12-02',
        contractEnd: '2027-06-02',
      })
      expect(afterFirstHire.stage).toBe('authorized')
      expect(afterFirstHire.candidateSummary).toMatchObject({ selected: 1, hired: 1 })
      const hiredSofia = afterFirstHire.candidates!.find((c) => c.linkId === sofia!.linkId)!
      expect(hiredSofia).toMatchObject({ status: 'hired', hiredByName: `Contratación rrhh ${tag}` })
      expect(hiredSofia.hiredEmployeeNumber).toMatch(/^AUTO-\d+$/)

      // Comprueba los datos trasladados a la ficha del empleado recién creado.
      const pool = await getPool(dbConfig)
      const fileResult = await pool
        .request()
        .input('id', sql.Int, hiredSofia.hiredEmployeeId)
        .query<{
          fullName: string
          email: string | null
          personalEmail: string | null
          personalPhone: string | null
          jobTitle: string
          departmentId: number
          projectId: number
          supervisorId: number
          hireDate: string
          contractType: string
          contractStart: string
          contractEnd: string
        }>(`
          SELECT full_name AS fullName, email, personal_email AS personalEmail, personal_phone AS personalPhone,
                 job_title AS jobTitle, department_id AS departmentId, project_id AS projectId, supervisor_id AS supervisorId,
                 CONVERT(char(10), hire_date, 23) AS hireDate, contract_type AS contractType,
                 CONVERT(char(10), contract_start, 23) AS contractStart, CONVERT(char(10), contract_end, 23) AS contractEnd
          FROM employees WHERE id = @id`)
      expect(fileResult.recordset[0]).toEqual({
        fullName: `sofia ${tag}`,
        email: null,
        personalEmail: `sofia-personal-${tag}@example.test`,
        personalPhone: '+52 55 1111 2222',
        jobTitle: input.jobTitle,
        departmentId: input.departmentId,
        projectId: input.projectId,
        supervisorId: actors.boss!.employeeId,
        hireDate: '2026-12-02',
        contractType: 'proyecto',
        contractStart: '2026-12-02',
        contractEnd: '2027-06-02',
      })

      // Un candidato ya contratado y activo no se puede volver a elegir en otra vacante ni descartar.
      await expect(service.discard(actors.boss!, id, sofia!.linkId, 'Tarde')).rejects.toThrow('ya fue contratado')
      const otherVacancy = await authorize(actors.boss!)
      const relinked = await service.addCandidate(actors.hr!, otherVacancy, { candidateId: hiredSofia.candidateId })
      const otherLinkId = relinked.candidates![0]!.linkId
      await service.shortlist(actors.boss!, otherVacancy, otherLinkId)
      await service.evaluate(actors.hr!, otherVacancy, otherLinkId, { score: 95, comment: null })
      await expect(service.selectCandidate(actors.boss!, otherVacancy, otherLinkId)).rejects.toThrow('ficha de empleado activa')

      // 2ª contratación: con número y correo corporativo → cubre las 2 plazas y cierra sola la vacante.
      const customNumber = `EMP-${tag}`.slice(0, 20)
      const corporateEmail = `elena-corp-${tag}@example.test`
      const filled = await service.hireCandidate(actors.hr!, id, elena!.linkId, {
        hireDate: '2026-12-05',
        employeeNumber: customNumber,
        email: corporateEmail,
      })
      expect(filled.stage).toBe('filled')
      expect(filled.filledAt).not.toBeNull()
      expect(filled.progress.map((step) => step.state)).toEqual(['done', 'done', 'done', 'done', 'done'])
      expect(filled).toMatchObject({ canAddCandidates: false, canChooseCandidates: false, canEvaluate: false, canHire: false })
      expect(filled.candidates!.find((c) => c.linkId === elena!.linkId)).toMatchObject({
        status: 'hired',
        hiredEmployeeNumber: customNumber,
      })

      // Cerrada la vacante, ya no admite más candidatos ni cambios.
      await expect(service.addCandidate(actors.hr!, id, newCandidate('extra'))).rejects.toThrow('ya está cubierta')
      await expect(service.setFormUrl(actors.hr!, id, 'https://forms.office.com/r/otra')).rejects.toThrow('ya está cubierta')
    })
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
