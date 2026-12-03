import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import { OnboardingError, parseMaterial, parseMoveDirection } from './rules.js'
import type { OnboardingService } from './service.js'

// Rutas de /api/onboarding (módulo 05). Van detrás de `authenticate`.

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new OnboardingError(404, 'Material no encontrado')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof OnboardingError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export function onboardingRouter(service: OnboardingService): Router {
  const router = Router()

  const viewerOf = (res: Response) => {
    const { user, roles } = getAuth(res)
    return { email: user.email, roles }
  }

  // Catálogo de materiales (etapa 1).
  router.get('/materials', handle((_req, res) => service.listMaterials(viewerOf(res))))
  router.get('/materials/options', handle((_req, res) => service.materialOptions(viewerOf(res))))
  router.post('/materials', handle((req, res) => service.createMaterial(viewerOf(res), parseMaterial(req.body))))
  router.get('/materials/:id', handle((req, res) => service.getMaterial(viewerOf(res), idParam(req.params.id))))
  router.put(
    '/materials/:id',
    handle((req, res) => service.updateMaterial(viewerOf(res), idParam(req.params.id), parseMaterial(req.body))),
  )
  router.post(
    '/materials/:id/move',
    handle((req, res) => service.moveMaterial(viewerOf(res), idParam(req.params.id), parseMoveDirection(req.body))),
  )
  router.delete('/materials/:id', handle((req, res) => service.removeMaterial(viewerOf(res), idParam(req.params.id))))

  return router
}
