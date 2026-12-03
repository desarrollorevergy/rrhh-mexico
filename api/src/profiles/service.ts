import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { findEmployeeByEmail } from '../db/employees.js'
import { getPool } from '../db/pool.js'
import { canBrowseCatalog, canViewProfile, isHr, JobProfileError, type JobProfileInput } from './rules.js'

// Catálogo de Perfiles de Puesto (módulo 09): lectura según el rol, escritura solo RRHH.

export interface JobProfileSummary {
  id: number
  title: string
  departmentId: number
  departmentName: string
  area: string | null
  hierarchyLevel: string | null
  isActive: boolean
  /** Empleados activos con este perfil asignado. */
  employeesCount: number
  /** ¿Tiene empleados o solicitudes de contratación vinculadas? Si sí, al borrar se desactiva. */
  inUse: boolean
}

export interface JobProfileDetail extends JobProfileSummary {
  reportsTo: string | null
  objective: string
  mainFunctions: string
  education: string
  experience: string
  technicalKnowledge: string
  languages: string | null
  competencies: string | null
  workSchedule: string | null
  location: string | null
  travelRequired: string | null
  occupationalRisks: string | null
  createdAt: Date
  updatedAt: Date
}

export interface MyJobProfileView {
  profile: JobProfileDetail | null
  /** Puesto registrado en la ficha del colaborador, para orientarlo si aún no hay perfil. */
  jobTitle: string | null
  matchedBy: 'assigned' | 'title' | null
}

export type DeleteProfileResult =
  | { outcome: 'deleted' }
  | { outcome: 'deactivated'; profile: JobProfileDetail }

interface Viewer {
  email: string
  roles: readonly Role[]
}

const SUMMARY_COLUMNS = `
  jp.id, jp.title, jp.department_id AS departmentId, d.name AS departmentName,
  jp.area, jp.hierarchy_level AS hierarchyLevel, jp.is_active AS isActive,
  (SELECT COUNT(*) FROM employees AS e WHERE e.job_profile_id = jp.id AND e.is_active = 1) AS employeesCount,
  CAST(CASE WHEN EXISTS (SELECT 1 FROM employees AS e WHERE e.job_profile_id = jp.id)
              OR EXISTS (SELECT 1 FROM hiring_requests AS h WHERE h.job_profile_id = jp.id)
       THEN 1 ELSE 0 END AS BIT) AS inUse`

const DETAIL_COLUMNS = `
  ${SUMMARY_COLUMNS},
  jp.reports_to AS reportsTo, jp.objective, jp.main_functions AS mainFunctions,
  jp.education, jp.experience, jp.technical_knowledge AS technicalKnowledge, jp.languages,
  jp.competencies, jp.work_schedule AS workSchedule, jp.location,
  jp.travel_required AS travelRequired, jp.occupational_risks AS occupationalRisks,
  jp.created_at AS createdAt, jp.updated_at AS updatedAt`

const JOINS = `
  FROM job_profiles AS jp
  JOIN departments AS d ON d.id = jp.department_id`

const isUniqueViolation = (error: unknown): boolean =>
  error instanceof sql.RequestError && (error.number === 2601 || error.number === 2627)

function bindProfile(request: sql.Request, input: JobProfileInput): sql.Request {
  return request
    .input('title', sql.NVarChar(100), input.title)
    .input('departmentId', sql.Int, input.departmentId)
    .input('area', sql.NVarChar(100), input.area)
    .input('reportsTo', sql.NVarChar(100), input.reportsTo)
    .input('hierarchyLevel', sql.NVarChar(60), input.hierarchyLevel)
    .input('objective', sql.NVarChar(1000), input.objective)
    .input('mainFunctions', sql.NVarChar(3000), input.mainFunctions)
    .input('education', sql.NVarChar(500), input.education)
    .input('experience', sql.NVarChar(500), input.experience)
    .input('technicalKnowledge', sql.NVarChar(1000), input.technicalKnowledge)
    .input('languages', sql.NVarChar(300), input.languages)
    .input('competencies', sql.NVarChar(2000), input.competencies)
    .input('workSchedule', sql.NVarChar(300), input.workSchedule)
    .input('location', sql.NVarChar(300), input.location)
    .input('travelRequired', sql.NVarChar(300), input.travelRequired)
    .input('occupationalRisks', sql.NVarChar(1000), input.occupationalRisks)
    .input('isActive', sql.Bit, input.isActive)
}

export function createJobProfileService(db: DbConfig) {
  async function loadById(id: number): Promise<JobProfileDetail> {
    const pool = await getPool(db)
    const result = await pool
      .request()
      .input('id', sql.Int, id)
      .query<JobProfileDetail>(`SELECT ${DETAIL_COLUMNS} ${JOINS} WHERE jp.id = @id`)
    const row = result.recordset[0]
    if (!row) throw new JobProfileError(404, 'Perfil de puesto no encontrado')
    return row
  }

  async function ensureDepartmentExists(departmentId: number): Promise<void> {
    const pool = await getPool(db)
    const result = await pool
      .request()
      .input('id', sql.Int, departmentId)
      .query<{ n: number }>('SELECT COUNT(*) AS n FROM departments WHERE id = @id AND is_active = 1')
    if (!result.recordset[0]?.n) throw new JobProfileError(400, 'El departamento no existe')
  }

  /** Resuelve el perfil propio de un empleado: primero por vínculo explícito y, si no tiene, por nombre de puesto. */
  async function resolveMine(email: string): Promise<MyJobProfileView> {
    if (!email) return { profile: null, jobTitle: null, matchedBy: null }
    const pool = await getPool(db)
    const empResult = await pool.request().input('email', sql.NVarChar(254), email).query<{
      jobProfileId: number | null
      jobTitle: string | null
      departmentId: number | null
    }>(`
      SELECT job_profile_id AS jobProfileId, job_title AS jobTitle, department_id AS departmentId
      FROM employees WHERE email = @email AND is_active = 1`)
    const emp = empResult.recordset[0]
    if (!emp) return { profile: null, jobTitle: null, matchedBy: null }

    if (emp.jobProfileId !== null) {
      return { profile: await loadById(emp.jobProfileId), jobTitle: emp.jobTitle, matchedBy: 'assigned' }
    }
    const cleanTitle = emp.jobTitle?.trim() ?? ''
    if (!cleanTitle) return { profile: null, jobTitle: null, matchedBy: null }

    const byTitle = await pool
      .request()
      .input('title', sql.NVarChar(100), cleanTitle)
      .input('departmentId', sql.Int, emp.departmentId)
      .query<{ id: number }>(`
        SELECT TOP 1 jp.id
        FROM job_profiles AS jp
        WHERE jp.is_active = 1 AND LOWER(LTRIM(RTRIM(jp.title))) = LOWER(@title)
        ORDER BY CASE WHEN jp.department_id = @departmentId THEN 0 ELSE 1 END, jp.id`)
    const match = byTitle.recordset[0]
    if (!match) return { profile: null, jobTitle: emp.jobTitle, matchedBy: null }
    return { profile: await loadById(match.id), jobTitle: emp.jobTitle, matchedBy: 'title' }
  }

  function requireHr(roles: readonly Role[]): void {
    if (!isHr(roles)) throw new JobProfileError(403, 'Solo RRHH administra los perfiles de puesto')
  }

  return {
    /** Catálogo: RRHH ve todos (activos e inactivos); responsables y Dirección, los activos. */
    async list(viewer: Viewer): Promise<JobProfileSummary[]> {
      if (!canBrowseCatalog(viewer.roles)) {
        throw new JobProfileError(403, 'No tienes acceso al catálogo de perfiles de puesto')
      }
      const pool = await getPool(db)
      const where = isHr(viewer.roles) ? '' : 'WHERE jp.is_active = 1'
      const result = await pool
        .request()
        .query<JobProfileSummary>(`SELECT ${SUMMARY_COLUMNS} ${JOINS} ${where} ORDER BY d.name, jp.title`)
      return result.recordset
    },

    /** Departamentos activos para el formulario de RRHH. */
    async options(viewer: Viewer): Promise<{ departments: { id: number; name: string }[] }> {
      requireHr(viewer.roles)
      const pool = await getPool(db)
      const departments = await pool
        .request()
        .query<{ id: number; name: string }>('SELECT id, name FROM departments WHERE is_active = 1 ORDER BY name')
      return { departments: departments.recordset }
    },

    /** «Mi perfil»: disponible para cualquier empleado autenticado. */
    async mine(viewer: Viewer): Promise<MyJobProfileView> {
      return resolveMine(viewer.email)
    },

    /** Detalle: RRHH todos; responsable y Dirección los activos; el colaborador el suyo. */
    async get(viewer: Viewer, id: number): Promise<JobProfileDetail> {
      const profile = await loadById(id)
      const isOwn = isHr(viewer.roles) ? false : (await resolveMine(viewer.email)).profile?.id === id
      if (!canViewProfile(viewer.roles, profile.isActive, isOwn)) {
        throw new JobProfileError(403, 'No tienes acceso a este perfil de puesto')
      }
      return profile
    },

    async create(viewer: Viewer, input: JobProfileInput): Promise<JobProfileDetail> {
      requireHr(viewer.roles)
      await ensureDepartmentExists(input.departmentId)
      const actor = await findEmployeeByEmail(db, viewer.email)
      const pool = await getPool(db)
      try {
        const result = await bindProfile(pool.request(), input)
          .input('createdBy', sql.Int, actor?.id ?? null)
          .query<{ id: number }>(`
            INSERT INTO job_profiles (
              title, department_id, area, reports_to, hierarchy_level,
              objective, main_functions, education, experience, technical_knowledge, languages,
              competencies, work_schedule, location, travel_required, occupational_risks,
              is_active, created_by
            )
            OUTPUT INSERTED.id
            VALUES (
              @title, @departmentId, @area, @reportsTo, @hierarchyLevel,
              @objective, @mainFunctions, @education, @experience, @technicalKnowledge, @languages,
              @competencies, @workSchedule, @location, @travelRequired, @occupationalRisks,
              @isActive, @createdBy
            )`)
        return loadById(result.recordset[0]!.id)
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new JobProfileError(409, 'Ya existe un perfil con ese nombre en ese departamento')
        }
        throw error
      }
    },

    async update(viewer: Viewer, id: number, input: JobProfileInput): Promise<JobProfileDetail> {
      requireHr(viewer.roles)
      await loadById(id)
      await ensureDepartmentExists(input.departmentId)
      const pool = await getPool(db)
      try {
        await bindProfile(pool.request(), input)
          .input('id', sql.Int, id)
          .query(`
            UPDATE job_profiles
            SET title = @title, department_id = @departmentId, area = @area,
                reports_to = @reportsTo, hierarchy_level = @hierarchyLevel,
                objective = @objective, main_functions = @mainFunctions,
                education = @education, experience = @experience,
                technical_knowledge = @technicalKnowledge, languages = @languages,
                competencies = @competencies, work_schedule = @workSchedule,
                location = @location, travel_required = @travelRequired,
                occupational_risks = @occupationalRisks, is_active = @isActive,
                updated_at = SYSUTCDATETIME()
            WHERE id = @id`)
        return loadById(id)
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new JobProfileError(409, 'Ya existe un perfil con ese nombre en ese departamento')
        }
        throw error
      }
    },

    /** Borra el perfil si nadie lo usa; si ya tiene empleados o vacantes vinculadas, lo desactiva. */
    async remove(viewer: Viewer, id: number): Promise<DeleteProfileResult> {
      requireHr(viewer.roles)
      const current = await loadById(id)
      const pool = await getPool(db)
      if (current.inUse) {
        await pool
          .request()
          .input('id', sql.Int, id)
          .query('UPDATE job_profiles SET is_active = 0, updated_at = SYSUTCDATETIME() WHERE id = @id')
        return { outcome: 'deactivated', profile: await loadById(id) }
      }
      await pool.request().input('id', sql.Int, id).query('DELETE FROM job_profiles WHERE id = @id')
      return { outcome: 'deleted' }
    },
  }
}

export type JobProfileService = ReturnType<typeof createJobProfileService>
