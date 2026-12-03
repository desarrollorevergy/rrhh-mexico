import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import { JobProfileError, parseJobProfile } from './rules.js'
import type { JobProfileService } from './service.js'

// Rutas de /api/job-profiles (módulo 09). Van detrás de `authenticate`.

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new JobProfileError(404, 'Perfil de puesto no encontrado')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof JobProfileError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export function jobProfilesRouter(service: JobProfileService): Router {
  const router = Router()

  const viewerOf = (res: Response) => {
    const { user, roles } = getAuth(res)
    return { email: user.email, roles }
  }

  router.get('/', handle((_req, res) => service.list(viewerOf(res))))
  router.get('/options', handle((_req, res) => service.options(viewerOf(res))))
  router.get('/mine', handle((_req, res) => service.mine(viewerOf(res))))
  router.post('/', handle((req, res) => service.create(viewerOf(res), parseJobProfile(req.body))))
  router.get('/:id', handle((req, res) => service.get(viewerOf(res), idParam(req.params.id))))
  router.put('/:id', handle((req, res) => service.update(viewerOf(res), idParam(req.params.id), parseJobProfile(req.body))))
  router.delete('/:id', handle((req, res) => service.remove(viewerOf(res), idParam(req.params.id))))

  return router
}
