import sql from 'mssql'
import type { Role } from '../auth/types.js'
import type { DbConfig } from '../config/env.js'
import { getPool } from '../db/pool.js'
import { isHr, OrgChartError, wouldCreateCycle } from './rules.js'

// Organigrama: empleados activos con su responsable. Solo datos laborales, como el directorio
// (LFPDPPP): nada personal ni sensible.

export interface OrgPerson {
  id: number
  fullName: string
  jobTitle: string | null
  department: string | null
  /** Correo de empresa. */
  email: string | null
  /** Teléfono de empresa. */
  workPhone: string | null
  /** Responsable activo; null si no tiene o si su responsable está de baja. */
  supervisorId: number | null
}

interface Viewer {
  roles: readonly Role[]
}

export function createOrgChartService(db: DbConfig) {
  async function list(): Promise<OrgPerson[]> {
    const pool = await getPool(db)
    const result = await pool.request().query<OrgPerson>(`
      SELECT e.id, e.full_name AS fullName, e.job_title AS jobTitle, d.name AS department,
             e.email, e.work_phone AS workPhone, s.id AS supervisorId
      FROM employees e
      LEFT JOIN departments d ON d.id = e.department_id
      LEFT JOIN employees s ON s.id = e.supervisor_id AND s.is_active = 1
      WHERE e.is_active = 1
      ORDER BY e.full_name, e.id`)
    return result.recordset
  }

  return {
    list,

    /** Cambia el responsable de un empleado activo (solo RRHH). Devuelve el organigrama actualizado. */
    async setSupervisor(viewer: Viewer, employeeId: number, supervisorId: number | null): Promise<OrgPerson[]> {
      if (!isHr(viewer.roles)) throw new OrgChartError(403, 'Solo RRHH edita el organigrama')
      const people = await list()
      if (!people.some((person) => person.id === employeeId)) throw new OrgChartError(404, 'Empleado no encontrado')
      if (supervisorId !== null) {
        if (!people.some((person) => person.id === supervisorId)) throw new OrgChartError(400, 'El responsable debe ser un empleado activo')
        const supervisorOf = new Map(people.map((person) => [person.id, person.supervisorId]))
        if (wouldCreateCycle(supervisorOf, employeeId, supervisorId)) {
          throw new OrgChartError(400, 'Ese responsable depende de esta persona: no pueden supervisarse entre sí')
        }
      }
      const pool = await getPool(db)
      await pool
        .request()
        .input('id', sql.Int, employeeId)
        .input('supervisorId', sql.Int, supervisorId)
        .query('UPDATE employees SET supervisor_id = @supervisorId WHERE id = @id AND is_active = 1')
      return list()
    },
  }
}

export type OrgChartService = ReturnType<typeof createOrgChartService>
