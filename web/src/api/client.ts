// Único punto por el que el front habla con la API.

const DEV_USER_KEY = 'devUser'

/** Usuario de prueba elegido en el selector. Solo tiene efecto en desarrollo. */
export function getDevUser(): string | null {
  try {
    return localStorage.getItem(DEV_USER_KEY)
  } catch {
    return null
  }
}

export function setDevUser(id: string | null): void {
  try {
    if (id) localStorage.setItem(DEV_USER_KEY, id)
    else localStorage.removeItem(DEV_USER_KEY)
  } catch {
    // Sin almacenamiento: se queda el usuario de prueba por defecto.
  }
}

const VIEW_AS_KEY = 'viewAsRole'

/** Rol elegido por el administrador en el selector «Ver como». La API lo ignora si no lo es. */
export function getViewAsRole(): string | null {
  try {
    return localStorage.getItem(VIEW_AS_KEY)
  } catch {
    return null
  }
}

export function setViewAsRole(role: string | null): void {
  try {
    if (role) localStorage.setItem(VIEW_AS_KEY, role)
    else localStorage.removeItem(VIEW_AS_KEY)
  } catch {
    // Sin almacenamiento: se queda como administrador.
  }
}

const SIGN_IN_KEY = 'auth.signInAt'
/** Si se volvió a iniciar sesión hace menos de esto y sigue sin sesión, no se insiste (evita un bucle). */
const SIGN_IN_GAP_MS = 60_000

let signingIn = false

/** Ya se está yendo a iniciar sesión: la pantalla no debe mostrar el error mientras tanto. */
export function isSigningIn(): boolean {
  return signingIn
}

/** Dirección del inicio de sesión de App Service que vuelve a la pantalla actual. */
export function signInUrl(): string {
  const back = window.location.pathname + window.location.search + window.location.hash
  return `/.auth/login/aad?post_login_redirect_uri=${encodeURIComponent(back)}`
}

/**
 * Cierra la sesión: borra la de App Service (Easy Auth) y la de Microsoft, que pregunta de qué cuenta
 * salir, y vuelve al inicio, donde se pedirá entrar de nuevo. Olvida el rol elegido en «Ver como».
 * Solo en producción: en desarrollo no hay Easy Auth (el usuario se cambia con el selector de pruebas).
 */
export function signOut(): void {
  setViewAsRole(null)
  window.location.assign(`/.auth/logout?post_logout_redirect_uri=${encodeURIComponent('/')}`)
}

/**
 * La sesión de App Service (Easy Auth) caducó: se vuelve a iniciar sesión con Microsoft y se
 * regresa a la misma pantalla. Con la cuenta de Microsoft 365 ya abierta no pide nada.
 * Devuelve false si no lo intenta (en desarrollo o si acaba de intentarlo).
 */
export function signInAgain(): boolean {
  if (import.meta.env.DEV) return false
  try {
    const last = Number(sessionStorage.getItem(SIGN_IN_KEY) ?? 0)
    if (Date.now() - last < SIGN_IN_GAP_MS) return false
    sessionStorage.setItem(SIGN_IN_KEY, String(Date.now()))
  } catch {
    return false
  }
  signingIn = true
  window.location.assign(signInUrl())
  return true
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/** No se pudo llegar al servidor: el dispositivo no tiene red (o la tiene sin datos). */
export class NetworkError extends Error {
  constructor() {
    super('Sin conexión. Inténtalo de nuevo cuando tengas red.')
    this.name = 'NetworkError'
  }
}

export function apiGet<T>(path: string): Promise<T> {
  return apiRequest<T>('GET', path)
}

export function apiPost<T>(path: string, body: unknown = {}): Promise<T> {
  return apiRequest<T>('POST', path, body)
}

export function apiPut<T>(path: string, body: unknown): Promise<T> {
  return apiRequest<T>('PUT', path, body)
}

export function apiDelete<T>(path: string): Promise<T> {
  return apiRequest<T>('DELETE', path)
}

/**
 * Devuelve la respuesta como archivo (el CSV de nómina, el Excel de empleados).
 * Con `body` la petición es POST; sin él, GET.
 */
export async function apiDownload(path: string, body?: unknown): Promise<Blob> {
  return (await send(body === undefined ? 'GET' : 'POST', path, body)).blob()
}

/** Entrega el archivo al navegador como una descarga. */
export function saveFile(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

async function apiRequest<T>(method: string, path: string, body?: unknown): Promise<T> {
  return (await (await send(method, path, body)).json()) as T
}

async function send(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'

  const viewAsRole = getViewAsRole()
  if (viewAsRole) headers['X-View-As-Role'] = viewAsRole

  // En producción este bloque no existe: la identidad la pone App Service.
  if (import.meta.env.DEV) {
    const devUser = getDevUser()
    if (devUser) headers['X-Dev-User'] = devUser
  }

  let res: Response
  try {
    res = await fetch(path, {
      method,
      headers,
      // La API nunca redirige: una redirección es App Service mandando a iniciar sesión.
      redirect: 'manual',
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch {
    throw new NetworkError()
  }
  if (res.type === 'opaqueredirect') {
    // Al leer datos se vuelve a iniciar sesión sin preguntar. Al guardar no: el fichaje necesita
    // el error para quedarse en el dispositivo y subirse después.
    if (method === 'GET') signInAgain()
    throw new ApiError(401, 'Tu sesión ha caducado. Vuelve a entrar.')
  }
  if (!res.ok) {
    let message = `Error ${res.status}`
    try {
      const body: unknown = await res.json()
      if (typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string') {
        message = body.error
      }
    } catch {
      // La respuesta no era JSON: se deja el mensaje genérico.
    }
    throw new ApiError(res.status, message)
  }
  return res
}
