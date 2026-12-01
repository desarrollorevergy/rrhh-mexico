import { Router, type Request, type RequestHandler } from 'express'
import { timeZoneOrDefault } from '../absences/service.js'
import { getActor, requireEmployee, type Actor } from '../auth/employee.js'
import { getAuth } from '../auth/middleware.js'
import type { DbConfig } from '../config/env.js'
import {
  canUseModule,
  HiringError,
  optionalText,
  parseAddCandidate,
  parseEvaluation,
  parseFormUrl,
  parseHiring,
  requiredText,
} from './rules.js'
import type { HiringService } from './service.js'

/**
 * Rutas de /api/hiring: solicitudes de contratación. Van detrás de `authenticate`.
 * El colaborador sin otro rol no tiene acceso al módulo. Quien actúa sale siempre de la sesión.
 */
export function hiringRouter(db: DbConfig, service: HiringService): Router {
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
        if (!(error instanceof HiringError)) throw error
        res.status(error.status).json({ error: error.message })
      }
    }

  const idOf = (req: Request): number => {
    const id = Number(req.params.id)
    if (!Number.isInteger(id) || id <= 0) throw new HiringError(404, 'Solicitud no encontrada')
    return id
  }
  const bodyOf = (req: Request) => (req.body ?? {}) as Record<string, unknown>
  const linkIdOf = (req: Request): number => {
    const id = Number(req.params.linkId)
    if (!Number.isInteger(id) || id <= 0) throw new HiringError(404, 'Candidato no encontrado en esta vacante')
    return id
  }

  router.get('/options', handle((actor, req) => service.options(actor, timeZoneOrDefault(req.query.timeZone))))
  router.post('/', handle((actor, req) => service.create(actor, parseHiring(req.body), timeZoneOrDefault(bodyOf(req).timeZone))))
  router.get('/mine', handle((actor) => service.listMine(actor)))
  router.get('/all', handle((actor) => service.listAll(actor)))
  router.post('/:id/approve', handle((actor, req) => service.approve(actor, idOf(req), optionalText(bodyOf(req).comment, 1000))))
  router.post(
    '/:id/reject',
    handle((actor, req) => service.reject(actor, idOf(req), requiredText(bodyOf(req).reason, 'El motivo del rechazo es obligatorio', 1000))),
  )
  router.post('/:id/cancel', handle((actor, req) => service.cancel(actor, idOf(req))))
  // Candidatos (etapa 2).
  router.get(
    '/:id/talent',
    handle((actor, req) => service.searchTalent(actor, idOf(req), typeof req.query.q === 'string' ? req.query.q : '')),
  )
  router.post('/:id/candidates', handle((actor, req) => service.addCandidate(actor, idOf(req), parseAddCandidate(req.body))))
  router.post('/:id/candidates/:linkId/remove', handle((actor, req) => service.removeCandidate(actor, idOf(req), linkIdOf(req))))
  router.post('/:id/candidates/:linkId/shortlist', handle((actor, req) => service.shortlist(actor, idOf(req), linkIdOf(req))))
  router.post(
    '/:id/candidates/:linkId/discard',
    handle((actor, req) =>
      service.discard(actor, idOf(req), linkIdOf(req), requiredText(bodyOf(req).reason, 'El motivo del descarte es obligatorio', 1000)),
    ),
  )
  // Evaluación técnica (etapa 3) y contratación (etapa 4).
  router.post('/:id/form-url', handle((actor, req) => service.setFormUrl(actor, idOf(req), parseFormUrl(req.body))))
  router.post(
    '/:id/candidates/:linkId/evaluate',
    handle((actor, req) => service.evaluate(actor, idOf(req), linkIdOf(req), parseEvaluation(req.body))),
  )
  router.post('/:id/candidates/:linkId/select', handle((actor, req) => service.selectCandidate(actor, idOf(req), linkIdOf(req))))
  router.post('/:id/candidates/:linkId/hire', handle((actor, req) => service.hireCandidate(actor, idOf(req), linkIdOf(req), req.body)))
  router.post('/:id/candidates/:linkId/undo', handle((actor, req) => service.undoChoice(actor, idOf(req), linkIdOf(req))))
  // Al final, para que no tape las rutas de arriba.
  router.get('/:id', handle((actor, req) => service.get(actor, idOf(req))))

  return router
}
