import { Router } from 'express'
import type { DirectoryService } from './service.js'

// Rutas de /api/directory. Van detrás de `authenticate`: cualquier usuario consulta el directorio.
export function directoryRouter(service: DirectoryService): Router {
  const router = Router()
  router.get('/', async (_req, res) => {
    res.json(await service.list())
  })
  return router
}
