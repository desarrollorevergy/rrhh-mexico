import { existsSync } from 'node:fs'
import path from 'node:path'
import express, { type ErrorRequestHandler, type Express } from 'express'
import { absencesRouter } from './absences/routes.js'
import { createAbsenceReviewService } from './absences/review.js'
import { createAbsenceService } from './absences/service.js'
import { createAdminRepository } from './admin/repository.js'
import { adminRouter } from './admin/routes.js'
import { approvalsRouter } from './approvals/routes.js'
import { createApprovalService } from './approvals/service.js'
import { complaintsRouter, publicComplaintsRouter } from './complaints/routes.js'
import { createComplaintService } from './complaints/service.js'
import { DEV_USERS, devIsSupervisor } from './auth/devUsers.js'
import { authenticate, devAuth, getAuth, type SupervisorLookup } from './auth/middleware.js'
import { loadConfig, type AppConfig } from './config/env.js'
import { pingDb, supervisorLookupFromDb } from './db/employees.js'
import { createPayrollService } from './timesheet/payroll.js'
import { payrollRouter, timesheetRouter } from './timesheet/routes.js'
import { createTimesheetService } from './timesheet/service.js'
import { createTeamService } from './timesheet/team.js'
import { syncRouter } from './sync/routes.js'
import { hiringRouter } from './hiring/routes.js'
import { createHiringService } from './hiring/service.js'
import { announcementsRouter } from './announcements/routes.js'
import { createAnnouncementService } from './announcements/service.js'
import { calendarRouter } from './calendar/routes.js'
import { directoryRouter } from './directory/routes.js'
import { createDirectoryService } from './directory/service.js'
import { orgChartRouter } from './orgchart/routes.js'
import { createOrgChartService } from './orgchart/service.js'
import { documentsRouter } from './documents/routes.js'
import { faqsRouter } from './faqs/routes.js'
import { createFaqService } from './faqs/service.js'
import { createDocumentService } from './documents/service.js'
import { createCalendarService } from './calendar/service.js'
import { onboardingRouter } from './onboarding/routes.js'
import { createOnboardingService } from './onboarding/service.js'
import { jobProfilesRouter } from './profiles/routes.js'
import { createJobProfileService } from './profiles/service.js'
import { terminationsRouter } from './terminations/routes.js'
import { createTerminationService } from './terminations/service.js'

// Front compilado. La ruta vale igual en desarrollo (api/src, con tsx) y compilado
// (api/dist): los dos están a dos niveles de la raíz del repo.
const DEFAULT_WEB_DIST = path.resolve(import.meta.dirname, '../../web/dist')

export interface AppOptions {
  /** Carpeta del front compilado. Solo se cambia en las pruebas. */
  webDist?: string
  /** Configuración. Por defecto se lee de las variables de entorno. */
  config?: AppConfig
  /** Cómo saber si un usuario tiene gente a su cargo. */
  isSupervisor?: SupervisorLookup
}

const noSupervisors: SupervisorLookup = async () => false

// Supervisor "por datos": sale de la tabla de empleados. Sin base de datos configurada
// se usa la jerarquía de prueba en local y, fuera de local, nadie es supervisor.
function defaultSupervisorLookup(config: AppConfig): SupervisorLookup {
  if (config.db) return supervisorLookupFromDb(config.db)
  return config.devAuth ? devIsSupervisor : noSupervisors
}

// Se separa de server.ts para poder probar la app sin abrir un puerto.
export function createApp(options: AppOptions = {}): Express {
  const webDist = options.webDist ?? DEFAULT_WEB_DIST
  const config = options.config ?? loadConfig()
  const isSupervisor = options.isSupervisor ?? defaultSupervisorLookup(config)
  const app = express()

  app.disable('x-powered-by')
  app.use(express.json())

  // Las respuestas de la API no se guardan en la caché del navegador: son datos que cambian y, a
  // menudo, personales. Sin esto el navegador podía reutilizar una respuesta vieja de la misma URL.
  app.use('/api', (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })

  // Pública: la usa la comprobación de estado de App Service.
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' })
  })

  // Sincronización desde la app anterior (Supabase): la llama un servidor, no una persona.
  // Va antes de la autenticación de usuarios y se protege con SYNC_SECRET.
  if (config.db && config.syncSecret) {
    app.use('/api/sync', syncRouter(config.db, config.syncSecret))
  }

  // Buzón de Quejas: el envío y la consulta por folio son públicos y 100 % anónimos (sin login).
  const complaints = config.db ? createComplaintService({ db: config.db }) : undefined
  if (complaints) {
    app.use('/api/public/complaints', publicComplaintsRouter(complaints))
  }

  // Solo en local: usuario simulado y lista de usuarios de prueba para el selector.
  if (config.devAuth) {
    app.use('/api', devAuth(config))
    app.get('/api/dev/users', (_req, res) => {
      res.json(DEV_USERS.map(({ id, name }) => ({ id, name })))
    })
  }

  // A partir de aquí, toda la API exige un usuario autenticado.
  app.use('/api', authenticate(config, isSupervisor))

  app.get('/api/me', (_req, res) => {
    const { user, roles, isAdmin, viewAs } = getAuth(res)
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      roles,
      // Administrador de verdad: el front le muestra el selector «Ver como».
      isAdmin,
      viewAs,
      // hasDatabase: sin base de datos configurada los módulos aún no están disponibles.
      hasDatabase: Boolean(config.db),
    })
  })

  // ¿Responde la base de datos? No da detalles del error.
  app.get('/api/health/db', async (_req, res) => {
    if (!config.db) {
      res.status(503).json({ status: 'sin configurar' })
      return
    }
    try {
      await pingDb(config.db)
      res.json({ status: 'ok' })
    } catch {
      res.status(503).json({ status: 'error' })
    }
  })

  // Catálogos, administración y motor de aprobaciones. Necesitan la base de datos.
  if (config.db) {
    const approvals = createApprovalService({ db: config.db, includeDemo: config.devAuth })

    app.use('/api', adminRouter(createAdminRepository(config.db)))
    // Antes que el resto de /api/timesheet: el panel de RRHH no exige ficha de empleado.
    app.use('/api/timesheet/payroll', payrollRouter(createPayrollService({ db: config.db })))
    app.use(
      '/api/timesheet',
      timesheetRouter(
        config.db,
        createTimesheetService({ db: config.db, approvals }),
        createTeamService({ db: config.db, approvals }),
      ),
    )
    app.use(
      '/api/absences',
      absencesRouter(
        config.db,
        createAbsenceService({ db: config.db, approvals }),
        createAbsenceReviewService({ db: config.db, approvals }),
      ),
    )
    app.use('/api/hiring', hiringRouter(config.db, createHiringService({ db: config.db, approvals })))
    app.use('/api/job-profiles', jobProfilesRouter(createJobProfileService(config.db)))
    app.use('/api/onboarding', onboardingRouter(createOnboardingService(config.db)))
    app.use('/api/calendar', calendarRouter(createCalendarService(config.db)))
    app.use('/api/announcements', announcementsRouter(createAnnouncementService(config.db)))
    app.use('/api/documents', documentsRouter(createDocumentService(config.db)))
    app.use('/api/directory', directoryRouter(createDirectoryService(config.db)))
    app.use('/api/org-chart', orgChartRouter(createOrgChartService(config.db)))
    app.use('/api/faqs', faqsRouter(createFaqService(config.db)))
    app.use('/api/terminations', terminationsRouter(config.db, createTerminationService({ db: config.db, approvals })))
    if (complaints) app.use('/api/complaints', complaintsRouter(complaints))
    app.use('/api/approvals', approvalsRouter(config, config.db, approvals))
  }

  // Cualquier /api que no exista responde 404 en JSON, nunca el index.html del front.
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Recurso no encontrado' })
  })

  // En producción Express sirve también el front. En desarrollo lo sirve Vite,
  // así que si no hay compilado esta parte no se monta.
  const indexHtml = path.join(webDist, 'index.html')
  if (existsSync(indexHtml)) {
    // Los archivos de /assets llevan hash en el nombre: caché larga, y 404 si no existen.
    app.use(
      '/assets',
      express.static(path.join(webDist, 'assets'), {
        immutable: true,
        maxAge: '1y',
        fallthrough: false,
      }),
    )
    app.use(express.static(webDist, { index: false }))

    // Resto de rutas: las resuelve el router del front (sintaxis de comodín de Express 5).
    app.get('/{*splat}', (_req, res) => {
      res.set('Cache-Control', 'no-cache')
      res.sendFile(indexHtml)
    })
  }

  // Errores no controlados: respuesta genérica. No se registra la petición ni datos personales.
  const onError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) {
      next(err)
      return
    }
    const status = typeof err?.status === 'number' ? err.status : 500
    if (status >= 500) console.error('Error no controlado:', err instanceof Error ? err.name : 'desconocido')
    res.status(status).json({ error: status === 404 ? 'Recurso no encontrado' : 'Error interno' })
  }
  app.use(onError)

  return app
}
