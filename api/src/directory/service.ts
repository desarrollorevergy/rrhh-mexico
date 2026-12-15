import type { DbConfig } from '../config/env.js'
import { getPool } from '../db/pool.js'

// Directorio de empleados: solo datos laborales de los activos (decisión del usuario, 2026-12-15).
// Nada personal ni sensible (LFPDPPP): ni correo o teléfono personal, ni RFC, NSS, CURP o domicilio.

export interface DirectoryEntry {
  id: number
  fullName: string
  jobTitle: string | null
  department: string | null
  /** Correo de empresa. */
  email: string | null
  /** Teléfono de empresa. */
  workPhone: string | null
  supervisorName: string | null
}

export function createDirectoryService(db: DbConfig) {
  return {
    async list(): Promise<DirectoryEntry[]> {
      const pool = await getPool(db)
      const result = await pool.request().query<DirectoryEntry>(`
        SELECT e.id, e.full_name AS fullName, e.job_title AS jobTitle, d.name AS department,
               e.email, e.work_phone AS workPhone, s.full_name AS supervisorName
        FROM employees e
        LEFT JOIN departments d ON d.id = e.department_id
        LEFT JOIN employees s ON s.id = e.supervisor_id AND s.is_active = 1
        WHERE e.is_active = 1
        ORDER BY e.full_name, e.id`)
      return result.recordset
    },
  }
}

export type DirectoryService = ReturnType<typeof createDirectoryService>
