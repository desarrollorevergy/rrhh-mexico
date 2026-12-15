import { useEffect, useState, type ReactNode } from 'react'
import { ApiError, apiGet, getDevUser, isSigningIn, NetworkError, setDevUser, signInUrl } from '../api/client.ts'
import { AuthContext, type CurrentUser } from './authContext.ts'

const CACHED_USER_KEY = 'auth.me'

/** Usuario de la última vez que hubo red. Solo sirve para pintar la app: la API comprueba todo de nuevo. */
function cachedUser(): CurrentUser | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY)
    return raw ? (JSON.parse(raw) as CurrentUser) : null
  } catch {
    return null
  }
}

function rememberUser(user: CurrentUser): void {
  try {
    localStorage.setItem(CACHED_USER_KEY, JSON.stringify(user))
  } catch {
    // Sin almacenamiento: la app no se podrá abrir sin red.
  }
}

type State =
  | { status: 'loading' }
  | { status: 'ready'; user: CurrentUser }
  | { status: 'error'; reason: 'session' | 'server' }

/** Tras esto sin respuesta se avisa de que el servidor está arrancando. */
const SLOW_MS = 4000

// Carga el usuario al arrancar. La app no se muestra hasta saber quién es.
export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' })
  const [slow, setSlow] = useState(false)

  useEffect(() => {
    if (state.status !== 'loading') return
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [state.status])

  useEffect(() => {
    let cancelled = false

    apiGet<CurrentUser>('/api/me')
      .then((user) => {
        rememberUser(user)
        if (!cancelled) setState({ status: 'ready', user })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        // Solo en local: el usuario de prueba guardado ya no existe. Se vuelve al de por defecto.
        if (import.meta.env.DEV && error instanceof ApiError && error.status === 400 && getDevUser()) {
          setDevUser(null)
          window.location.reload()
          return
        }
        // La sesión caducó y ya se está volviendo a iniciar: se sigue esperando.
        if (isSigningIn()) return
        // Sin red: se entra con el usuario de la última vez, para poder fichar sin conexión.
        const remembered = error instanceof NetworkError ? cachedUser() : null
        if (remembered) {
          setState({ status: 'ready', user: remembered })
          return
        }
        const sessionExpired = error instanceof ApiError && error.status === 401
        setState({ status: 'error', reason: sessionExpired ? 'session' : 'server' })
      })

    return () => {
      cancelled = true
    }
  }, [])

  if (state.status === 'loading') {
    return (
      <div className="flex h-dvh items-center justify-center bg-bg px-6 text-center" aria-busy="true">
        {slow && (
          <p className="max-w-sm text-sm text-muted" role="status">
            Conectando con el servidor… Si nadie lo ha usado en un rato, puede tardar hasta un minuto.
          </p>
        )}
      </div>
    )
  }

  if (state.status === 'error') {
    return (
      <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-center text-text">
        <h1 className="text-xl font-bold">
          {state.reason === 'session' ? 'Tu sesión ha caducado' : 'No se pudo conectar con el servidor'}
        </h1>
        <p className="max-w-sm text-sm text-muted">
          {import.meta.env.DEV
            ? 'Comprueba que la API está arrancada (cd api; npm run dev) y que api/.env tiene DEV_AUTH=true.'
            : state.reason === 'session'
              ? 'Vuelve a entrar con tu cuenta de Microsoft.'
              : 'Puede que no tengas conexión o que el servidor esté arrancando. Inténtalo de nuevo en un momento.'}
        </p>
        <button
          type="button"
          onClick={() =>
            state.reason === 'session' && !import.meta.env.DEV
              ? window.location.assign(signInUrl())
              : window.location.reload()
          }
          className="h-11 cursor-pointer rounded-control bg-primary px-5 font-semibold text-on-primary hover:bg-primary-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {state.reason === 'session' ? 'Volver a entrar' : 'Reintentar'}
        </button>
      </div>
    )
  }

  return <AuthContext value={state.user}>{children}</AuthContext>
}
