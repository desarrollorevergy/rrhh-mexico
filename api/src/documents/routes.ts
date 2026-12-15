import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import { DocumentError, parseDocument } from './rules.js'
import type { DocumentService } from './service.js'

// Rutas de /api/documents. Van detrás de `authenticate`: todos consultan; solo RRHH publica.

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new DocumentError(404, 'Documento no encontrado')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof DocumentError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export function documentsRouter(service: DocumentService): Router {
  const router = Router()

  const viewerOf = (res: Response) => {
    const { user, roles } = getAuth(res)
    return { email: user.email, roles }
  }

  router.get('/', handle(() => service.list()))
  router.post('/', handle((req, res) => service.create(viewerOf(res), parseDocument(req.body))))
  router.put('/:id', handle((req, res) => service.update(viewerOf(res), idParam(req.params.id), parseDocument(req.body))))
  router.delete('/:id', handle((req, res) => service.remove(viewerOf(res), idParam(req.params.id))))

  return router
}
