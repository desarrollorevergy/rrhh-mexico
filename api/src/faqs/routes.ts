import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import { FaqError, parseFaq } from './rules.js'
import type { FaqService } from './service.js'

// Rutas de /api/faqs. Van detrás de `authenticate`: todos consultan; solo RRHH publica.

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new FaqError(404, 'Pregunta no encontrada')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof FaqError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export function faqsRouter(service: FaqService): Router {
  const router = Router()

  const viewerOf = (res: Response) => {
    const { user, roles } = getAuth(res)
    return { email: user.email, roles }
  }

  router.get('/', handle(() => service.list()))
  router.post('/', handle((req, res) => service.create(viewerOf(res), parseFaq(req.body))))
  router.put('/:id', handle((req, res) => service.update(viewerOf(res), idParam(req.params.id), parseFaq(req.body))))
  router.delete('/:id', handle((req, res) => service.remove(viewerOf(res), idParam(req.params.id))))

  return router
}
