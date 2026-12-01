import { createHash, timingSafeEqual } from 'node:crypto'
import { Router } from 'express'
import type { DbConfig } from '../config/env.js'
import { parseLegacyRecord, syncLegacyEntry } from './legacyEntries.js'

/** Cabecera con la clave compartida que envía la Edge Function de Supabase. */
export const SYNC_KEY_HEADER = 'x-sync-key'

/** Compara en tiempo constante (los resúmenes igualan la longitud). */
function keyMatches(received: string | undefined, secret: string): boolean {
  if (!received) return false
  const digest = (value: string) => createHash('sha256').update(value).digest()
  return timingSafeEqual(digest(received), digest(secret))
}

/**
 * Rutas de /api/sync: las llama la app anterior (Supabase), no una persona, así que no pasan
 * por la autenticación de usuarios. Se protegen con una clave compartida (SYNC_SECRET).
 * En App Service la ruta tiene que estar excluida de Easy Auth (docs/sincronizacion-supabase.md).
 */
export function syncRouter(db: DbConfig, secret: string): Router {
  const router = Router()

  router.use((req, res, next) => {
    if (!keyMatches(req.get(SYNC_KEY_HEADER), secret)) {
      res.status(401).json({ error: 'No autorizado' })
      return
    }
    next()
  })

  // Una fila de registros_tiempos de Supabase. Responde qué se hizo con ella.
  router.post('/fichajes', async (req, res) => {
    const parsed = parseLegacyRecord(req.body)
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error })
      return
    }
    const result = await syncLegacyEntry(db, parsed.entry)
    // 422: la petición es correcta pero no se puede guardar; repetirla no cambia nada.
    res.status(result === 'no_employee' || result === 'bad_project' ? 422 : 200).json({ result })
  })

  return router
}
