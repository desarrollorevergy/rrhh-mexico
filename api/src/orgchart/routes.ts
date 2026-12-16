import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import { OrgChartError, parseSupervisorChange } from './rules.js'
import type { OrgChartService } from './service.js'

// Rutas de /api/org-chart. Van detrás de `authenticate`: todos consultan; solo RRHH edita.

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new OrgChartError(404, 'Empleado no encontrado')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof OrgChartError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export function orgChartRouter(service: OrgChartService): Router {
  const router = Router()
  router.get('/', handle(() => service.list()))
  router.put(
    '/:id/supervisor',
    handle((req, res) => service.setSupervisor({ roles: getAuth(res).roles }, idParam(req.params.id), parseSupervisorChange(req.body))),
  )
  return router
}
