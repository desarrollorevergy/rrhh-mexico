import { Router, type Request, type RequestHandler } from 'express'
import { timeZoneOrDefault } from '../absences/service.js'
import { getActor, requireEmployee, type Actor } from '../auth/employee.js'
import { getAuth } from '../auth/middleware.js'
import type { DbConfig } from '../config/env.js'
import { canUseModule, DEBT_AREAS, parseDebtCheck, parseTermination, requiredText, TerminationError, type DebtArea } from './rules.js'
import type { TerminationService } from './service.js'

/**
 * Rutas de /api/terminations: solicitudes de baja. Van detrás de `authenticate`.
 * El colaborador sin otro rol no tiene acceso al módulo. Quien actúa sale siempre de la sesión.
 */
export function terminationsRouter(db: DbConfig, service: TerminationService): Router {
  const router = Router()

  router.use((_req, res, next) => {
    if (!canUseModule(getAuth(res).roles)) {
      res.status(403).json({ error: 'Este módulo no está disponible para tu perfil' })
      return
    }
    next()
  })
  router.use(requireEmployee(db))

  const handle =
    (action: (actor: Actor, req: Request) => Promise<unknown>): RequestHandler =>
    async (req, res) => {
      try {
        res.json(await action(getActor(res), req))
      } catch (error) {
        if (!(error instanceof TerminationError)) throw error
        res.status(error.status).json({ error: error.message })
      }
    }

  const idOf = (req: Request): number => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) throw new TerminationError(404, 'Solicitud no encontrada')
    return id
  }
  const bodyOf = (req: Request) => (req.body ?? {}) as Record<string, unknown>

  // --- Responsable y RRHH: crear y seguir las suyas ---
  router.get('/candidates', handle((actor, req) => service.candidates(actor, timeZoneOrDefault(req.query.timeZone))))
  router.post('/', handle((actor, req) => service.create(actor, parseTermination(req.body), timeZoneOrDefault(bodyOf(req).timeZone))))
  router.get('/mine', handle((actor) => service.listMine(actor)))
  router.post('/:id/cancel', handle((actor, req) => service.cancel(actor, idOf(req))))

  // --- RRHH (todas) y Dirección (despidos) ---
  router.get('/review', handle((actor) => service.listReview(actor)))
  router.post('/:id/direction/approve', handle((actor, req) => service.decideDirection(actor, idOf(req), 'approve')))
  router.post(
    '/:id/direction/reject',
    handle((actor, req) =>
      service.decideDirection(actor, idOf(req), 'reject', requiredText(bodyOf(req).reason, 'El motivo del rechazo es obligatorio')),
    ),
  )
  router.post(
    '/:id/process',
    handle((actor, req) => {
      const resolution = bodyOf(req).resolution
      return service.process(
        actor,
        idOf(req),
        typeof resolution === 'string' && resolution.trim() ? requiredText(resolution, '') : null,
      )
    }),
  )
  router.post(
    '/:id/reject',
    handle((actor, req) => service.reject(actor, idOf(req), requiredText(bodyOf(req).reason, 'El motivo del rechazo es obligatorio'))),
  )

  // --- Controlling y Almacén ---
  router.get('/debts', handle((actor) => service.listDebtTasks(actor)))
  router.post(
    '/:id/debts/:area',
    handle((actor, req) => {
      const area = String(req.params.area)
      if (!DEBT_AREAS.includes(area as DebtArea)) throw new TerminationError(404, 'Área no válida')
      return service.checkDebt(actor, idOf(req), area as DebtArea, parseDebtCheck(req.body))
    }),
  )

  // --- IT ---
  router.get('/it', handle((actor) => service.listItTasks(actor)))
  router.post('/:id/it-done', handle((actor, req) => service.markItDone(actor, idOf(req))))

  // Detalle de una solicitud: al final, para que no tape las rutas de arriba.
  router.get('/:id', handle((actor, req) => service.get(actor, idOf(req))))

  return router
}
