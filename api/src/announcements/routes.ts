import { Router, type Request, type RequestHandler, type Response } from 'express'
import { getAuth } from '../auth/middleware.js'
import { AnnouncementError, parseAnnouncement, parseToday } from './rules.js'
import type { AnnouncementService } from './service.js'

// Rutas de /api/announcements. Van detrás de `authenticate`: todos leen; solo RRHH publica.

function idParam(value: unknown): number {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) throw new AnnouncementError(404, 'Comunicado no encontrado')
  return id
}

const handle =
  (action: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  async (req, res) => {
    try {
      res.json(await action(req, res))
    } catch (error) {
      if (!(error instanceof AnnouncementError)) throw error
      res.status(error.status).json({ error: error.message })
    }
  }

export function announcementsRouter(service: AnnouncementService): Router {
  const router = Router()

  const viewerOf = (res: Response) => {
    const { user, roles } = getAuth(res)
    return { email: user.email, roles }
  }

  // ?today=AAAA-MM-DD (día del dispositivo) y, para RRHH, ?all=1 (también retirados y vencidos).
  router.get(
    '/',
    handle((req, res) => service.list(viewerOf(res), { today: parseToday(req.query.today), all: req.query.all === '1' })),
  )
  router.post('/', handle((req, res) => service.create(viewerOf(res), parseAnnouncement(req.body))))
  router.get('/:id', handle((req, res) => service.get(viewerOf(res), idParam(req.params.id), parseToday(req.query.today))))
  router.put('/:id', handle((req, res) => service.update(viewerOf(res), idParam(req.params.id), parseAnnouncement(req.body))))
  router.post(
    '/:id/active',
    handle((req, res) => {
      const active = (req.body as { active?: unknown } | undefined)?.active
      if (typeof active !== 'boolean') throw new AnnouncementError(400, 'Indica si se publica o se retira')
      return service.setActive(viewerOf(res), idParam(req.params.id), active)
    }),
  )
  router.delete('/:id', handle((req, res) => service.remove(viewerOf(res), idParam(req.params.id))))

  return router
}
