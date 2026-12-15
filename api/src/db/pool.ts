import sql from 'mssql'
import type { DbConfig } from '../config/env.js'

let poolPromise: Promise<sql.ConnectionPool> | undefined

/**
 * Tiempos de espera pensados para Azure SQL sin servidor: la base se pausa sola tras un rato
 * sin uso y, al reanudarse, tarda del orden de un minuto en aceptar conexiones. Mientras tanto
 * responde con un error transitorio (40613) que el driver reintenta. Con los valores por
 * defecto (3 reintentos cada 0,5 s y 15 s por intento) la primera petición fallaba.
 */
const CONNECT_TIMEOUT_MS = 30_000 // Por intento.
const TRANSIENT_RETRIES = 12
const TRANSIENT_RETRY_INTERVAL_MS = 5_000 // 12 × 5 s: cubre algo más de un minuto de reanudación.
/** Lo que puede tardar en abrirse una conexión nueva, reintentos incluidos. */
const CREATE_TIMEOUT_MS = 120_000
/**
 * Una petición espera a tener conexión del pool lo de siempre (30 s): una espera más larga
 * dejaría colgadas las peticiones si el pool se agota. Para la reanudación de la base se usa
 * `waitForDatabase`, que vuelve a pedir la conexión mientras la nueva se sigue abriendo.
 */
const WAKE_ATTEMPTS = 3

function poolConfig(config: DbConfig): sql.config {
  return {
    server: config.server,
    port: config.port,
    database: config.database,
    user: config.user,
    password: config.password,
    connectionTimeout: CONNECT_TIMEOUT_MS,
    options: {
      encrypt: config.encrypt,
      trustServerCertificate: config.trustServerCertificate,
      maxRetriesOnTransientErrors: TRANSIENT_RETRIES,
      connectionRetryInterval: TRANSIENT_RETRY_INTERVAL_MS,
    },
    // min 0 (por defecto): sin conexiones abiertas la base puede pausarse y no gasta
    // los segundos gratuitos del mes.
    pool: { createTimeoutMillis: CREATE_TIMEOUT_MS },
  }
}

/** Conexión compartida a la base de datos. Se abre la primera vez que se pide. */
export function getPool(config: DbConfig): Promise<sql.ConnectionPool> {
  poolPromise ??= new sql.ConnectionPool(poolConfig(config))
    .connect()
    .catch((error: unknown) => {
      // Si falla, el siguiente intento vuelve a conectar en lugar de repetir el error.
      poolPromise = undefined
      throw error
    })
  return poolPromise
}

export async function closePool(): Promise<void> {
  const current = poolPromise
  poolPromise = undefined
  if (current) await (await current).close()
}

/** No se pudo conectar (base pausada o reanudándose), a diferencia de un error de la consulta. */
function isConnectionFailure(error: unknown): boolean {
  if (error instanceof sql.ConnectionError) return true
  // tarn (el pool de mssql) lanza TimeoutError al no conseguir conexión a tiempo.
  return error instanceof Error && error.name === 'TimeoutError'
}

/**
 * Ejecuta la primera consulta de una petición dando tiempo a que la base se reanude: si falla
 * por no poder conectar, lo vuelve a intentar (hasta ~90 s en total). Un error de la propia
 * consulta no se reintenta.
 */
export async function waitForDatabase<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run()
    } catch (error) {
      if (attempt >= WAKE_ATTEMPTS || !isConnectionFailure(error)) throw error
    }
  }
}
