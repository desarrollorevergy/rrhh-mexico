import { isAdmin } from '../auth/roles.js'
import type { Role } from '../auth/types.js'

// Organigrama. Funciones puras: sin base de datos ni Express.
// Decisión del usuario (2026-12-15): se dibuja con el responsable (`supervisor_id`) de cada ficha
// activa; lo ven todos y solo RRHH lo edita. Cambiar el responsable aquí es lo mismo que cambiarlo
// en la Ficha de Empleado: decide quién valida su parte de horas y sus vacaciones.

export class OrgChartError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'OrgChartError'
    this.status = status
  }
}

/** RRHH edita. El administrador actúa como RRHH, como en el resto de módulos. */
export const isHr = (roles: readonly Role[]): boolean => isAdmin(roles) || roles.includes('rrhh')

/** Cuerpo de «cambiar responsable»: un id de empleado o null (sin responsable). */
export function parseSupervisorChange(body: unknown): number | null {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  const value = data.supervisorId
  if (value === null) return null
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) throw new OrgChartError(400, 'El responsable no es válido')
  return value
}

/**
 * ¿Poner a `supervisorId` como responsable de `employeeId` crearía un ciclo? Ocurre si es él mismo o
 * si el empleado ya está por encima de ese responsable. `supervisorOf` da el responsable de cada ficha.
 */
export function wouldCreateCycle(supervisorOf: ReadonlyMap<number, number | null>, employeeId: number, supervisorId: number): boolean {
  const seen = new Set<number>()
  let current: number | null | undefined = supervisorId
  while (current !== null && current !== undefined && !seen.has(current)) {
    if (current === employeeId) return true
    seen.add(current)
    current = supervisorOf.get(current)
  }
  return false
}
