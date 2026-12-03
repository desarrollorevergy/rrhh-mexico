import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'

// Sedes de Revergy. Tras iniciar sesión se elige una y el panel muestra «Recursos Humanos <sede>».
// Por ahora todas ven los mismos módulos; más adelante algunas herramientas tendrán lógica propia
// por sede (idea del usuario, 2026-12-03; reglas aún sin definir).

export type SiteCode = 'es' | 'mx' | 'cl' | 'co'

export interface Site {
  code: SiteCode
  name: string
}

export const SITES: Site[] = [
  { code: 'es', name: 'España' },
  { code: 'mx', name: 'México' },
  { code: 'cl', name: 'Chile' },
  { code: 'co', name: 'Colombia' },
]

const STORAGE_KEY = 'site'

/** La sede se recuerda solo durante la sesión del navegador: al volver a entrar se elige de nuevo. */
function readStored(): Site | null {
  try {
    const code = sessionStorage.getItem(STORAGE_KEY)
    return SITES.find((site) => site.code === code) ?? null
  } catch {
    return null
  }
}

interface SiteContextValue {
  site: Site | null
  chooseSite: (code: SiteCode) => void
  clearSite: () => void
}

const SiteContext = createContext<SiteContextValue | null>(null)

export function SiteProvider({ children }: { children: ReactNode }) {
  const [site, setSite] = useState<Site | null>(readStored)

  const chooseSite = useCallback((code: SiteCode) => {
    const next = SITES.find((s) => s.code === code) ?? null
    try {
      if (next) sessionStorage.setItem(STORAGE_KEY, next.code)
    } catch {
      // Sin almacenamiento disponible la sede dura hasta recargar.
    }
    setSite(next)
  }, [])

  const clearSite = useCallback(() => {
    try {
      sessionStorage.removeItem(STORAGE_KEY)
    } catch {
      // Nada que limpiar.
    }
    setSite(null)
  }, [])

  const value = useMemo(() => ({ site, chooseSite, clearSite }), [site, chooseSite, clearSite])
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>
}

export function useSite(): SiteContextValue {
  const value = useContext(SiteContext)
  if (!value) throw new Error('useSite debe usarse dentro de <SiteProvider>')
  return value
}
