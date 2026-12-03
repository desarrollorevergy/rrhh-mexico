import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import {
  canAccessComplaintsInbox,
  ComplaintError,
  createGlobalWindowLimiter,
  parseComplaintSubmission,
  parseComplaintUpdate,
} from './rules.js'
import type { ComplaintService } from './service.js'

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new ComplaintError(404, 'Registro no encontrado')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store')
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof ComplaintError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export interface PublicComplaintsRouterOptions {
  /** Tope de envíos globales por minuto. Solo se cambia en las pruebas. */
  maxSubmissionsPerMinute?: number
}

/**
 * Canal público 100 % anónimo (/api/public/complaints).
 * Se monta ANTES de `devAuth` y `authenticate`, y nunca lee cabeceras de usuario, cookies ni IP.
 */
export function publicComplaintsRouter(service: ComplaintService, options: PublicComplaintsRouterOptions = {}): Router {
  const router = Router()
  const submitLimiter = createGlobalWindowLimiter(options.maxSubmissionsPerMinute ?? 30, 60_000)
  const lookupLimiter = createGlobalWindowLimiter(120, 60_000)

  router.get('/options', handle(() => service.publicOptions()))

  router.post(
    '/',
    handle((req) => {
      if (!submitLimiter.allow()) {
        throw new ComplaintError(429, 'Demasiados envíos seguidos. Inténtalo de nuevo en un minuto.')
      }
      return service.submitAnonymous(parseComplaintSubmission(req.body))
    }),
  )

  router.get(
    '/:folio',
    handle((req) => {
      if (!lookupLimiter.allow()) {
        throw new ComplaintError(429, 'Demasiadas consultas seguidas. Inténtalo de nuevo en un minuto.')
      }
      return service.lookupByFolio(req.params.folio)
    }),
  )

  return router
}

/**
 * Bandeja privada (/api/complaints): va detrás de `authenticate`.
 * Solo entran RRHH y Comité de Ética; el administrador directo recibe 403 salvo con «Ver como».
 */
export function complaintsRouter(service: ComplaintService): Router {
  const router = Router()

  router.use((_req, res, next) => {
    if (!canAccessComplaintsInbox(getAuth(res).roles)) {
      res.status(403).json({ error: 'Solo Recursos Humanos y el Comité de Ética tienen acceso a la bandeja privada del buzón' })
      return
    }
    next()
  })

  const viewerOf = (res: Response) => {
    const { user, roles } = getAuth(res)
    return { name: user.name, email: user.email, roles }
  }

  router.get('/', handle((_req, res) => service.list(viewerOf(res))))
  router.get('/:id', handle((req, res) => service.get(viewerOf(res), idParam(req.params.id))))
  router.post('/:id/status', handle((req, res) => service.updateStatus(viewerOf(res), idParam(req.params.id), parseComplaintUpdate(req.body))))

  return router
}
