import { useEffect, useState } from 'react'
import { hasRole, type CurrentUser, type Role } from '../../auth/authContext.ts'
import { isModuleAvailable, MODULES, type AppModule } from '../../navigation/modules.ts'
import { absencesApi } from '../absences/api.ts'
import { complaintsApi } from '../complaints/api.ts'
import { hiringApi } from '../hiring/api.ts'
import { terminationsApi } from '../terminations/api.ts'
import { teamApi } from '../timesheet/api.ts'

/** Algo que le toca hacer a quien consulta, con el número de casos y la bandeja donde se atiende. */
export interface PendingWork {
  key: string
  module: AppModule
  count: number
  /** Texto tras el número: «3 semanas de tu equipo por aprobar». [singular, plural] */
  label: [string, string]
  to: string
}

interface Source {
  key: string
  modulePath: string
  /** Quién ve esta bandeja. `exact`: el administrador no cuenta (p. ej. el buzón es confidencial). */
  roles: Role[]
  exact?: boolean
  to: string
  label: [string, string]
  count: () => Promise<number>
}

// Cada contador repite el criterio «por atender» de su bandeja, para que el número del inicio y el de
// la bandeja coincidan. Si se cambia el criterio en una bandeja, hay que cambiarlo también aquí.
const SOURCES: Source[] = [
  {
    key: 'timesheet-team',
    modulePath: '/parte-horas',
    roles: ['supervisor'],
    to: '/parte-horas/equipo',
    label: ['semana de tu equipo por aprobar', 'semanas de tu equipo por aprobar'],
    count: async () => (await teamApi.summary()).filter((row) => row.status === 'pending').length,
  },
  {
    key: 'absences',
    modulePath: '/vacaciones',
    roles: ['supervisor', 'rrhh'],
    to: '/vacaciones/solicitudes',
    label: ['solicitud de ausencia por decidir', 'solicitudes de ausencia por decidir'],
    count: async () => (await absencesApi.review()).filter((item) => item.canDecide).length,
  },
  {
    key: 'hiring',
    modulePath: '/contratacion',
    roles: ['rrhh', 'direccion'],
    to: '/contratacion/revision',
    label: ['vacante por autorizar', 'vacantes por autorizar'],
    count: async () => (await hiringApi.all()).filter((item) => item.canDecide).length,
  },
  {
    key: 'terminations',
    modulePath: '/bajas',
    roles: ['rrhh', 'direccion'],
    to: '/bajas/revision',
    label: ['solicitud de baja por atender', 'solicitudes de baja por atender'],
    count: async () => (await terminationsApi.review()).filter((item) => item.canDecideDirection || item.canProcess).length,
  },
  {
    key: 'debts',
    modulePath: '/bajas',
    roles: ['controlling', 'almacen'],
    to: '/bajas/adeudos',
    label: ['baja por validar adeudos', 'bajas por validar adeudos'],
    count: async () => (await terminationsApi.debts()).filter((task) => task.pendingAreas.length > 0).length,
  },
  {
    key: 'it',
    modulePath: '/bajas',
    roles: ['it'],
    to: '/bajas/it',
    label: ['baja con cuentas y equipos por atender', 'bajas con cuentas y equipos por atender'],
    count: async () => (await terminationsApi.it()).filter((task) => !task.itDoneAt).length,
  },
  {
    key: 'complaints',
    modulePath: '/buzon',
    roles: ['rrhh', 'etica'],
    exact: true,
    to: '/buzon',
    label: ['caso del buzón en atención', 'casos del buzón en atención'],
    count: async () =>
      (await complaintsApi.list()).filter((item) => item.status === 'pendiente' || item.status === 'en_investigacion').length,
  },
]

function sourcesFor(user: Pick<CurrentUser, 'roles' | 'hasDatabase'>): (Source & { module: AppModule })[] {
  return SOURCES.flatMap((source) => {
    const module = MODULES.find((item) => item.path === source.modulePath)
    if (!module || !isModuleAvailable(module, user)) return []
    const allowed = source.exact ? user.roles.some((role) => source.roles.includes(role)) : hasRole(user.roles, ...source.roles)
    return allowed ? [{ ...source, module }] : []
  })
}

/**
 * Pendientes de quien consulta, sumados desde las bandejas de los módulos que puede usar.
 * - `applies`: false si su rol no tiene ninguna bandeja (el inicio no muestra la sección).
 * - `items`: null mientras carga; después, solo lo que tiene casos.
 * - `failed`: alguna bandeja no respondió; lo demás se muestra igual.
 */
export function usePendingWork(user: CurrentUser) {
  // Claves primitivas: el objeto `user` puede cambiar de identidad sin cambiar de roles.
  const rolesKey = user.roles.join(',')
  const hasDatabase = user.hasDatabase
  const sources = sourcesFor(user)
  const signature = sources.map((source) => source.key).join(',')
  const [state, setState] = useState<{ signature: string; items: PendingWork[]; failed: boolean } | null>(null)

  useEffect(() => {
    let cancelled = false
    const active = sourcesFor({ roles: rolesKey.split(',').filter(Boolean) as Role[], hasDatabase })
    void Promise.allSettled(active.map((source) => source.count())).then((results) => {
      if (cancelled) return
      const items: PendingWork[] = []
      results.forEach((result, index) => {
        const source = active[index]!
        if (result.status === 'fulfilled' && result.value > 0) {
          items.push({ key: source.key, module: source.module, count: result.value, label: source.label, to: source.to })
        }
      })
      setState({ signature, items, failed: results.some((result) => result.status === 'rejected') })
    })
    return () => {
      cancelled = true
    }
  }, [rolesKey, hasDatabase, signature])

  const current = state?.signature === signature ? state : null
  return { applies: sources.length > 0, items: current?.items ?? null, failed: current?.failed ?? false }
}
