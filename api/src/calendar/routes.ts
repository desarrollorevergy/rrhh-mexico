import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import { CalendarError, parseEvent, parseRange } from './rules.js'
import type { CalendarService } from './service.js'

// Rutas de /api/calendar. Van detrás de `authenticate`: cualquier empleado consulta; solo RRHH edita.

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new CalendarError(404, 'Fecha no encontrada')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof CalendarError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export function calendarRouter(service: CalendarService): Router {
  const router = Router()

  const viewerOf = (res: Response) => {
    const { user, roles } = getAuth(res)
    return { email: user.email, roles }
  }

  // ?from=AAAA-MM-DD&to=AAAA-MM-DD. El día de hoy lo pone el dispositivo (su zona horaria).
  router.get('/', handle(async (req) => service.list(parseRange(req.query))))
  router.post('/events', handle((req, res) => service.create(viewerOf(res), parseEvent(req.body))))
  router.put('/events/:id', handle((req, res) => service.update(viewerOf(res), idParam(req.params.id), parseEvent(req.body))))
  router.delete('/events/:id', handle((req, res) => service.remove(viewerOf(res), idParam(req.params.id))))

  return router
}
