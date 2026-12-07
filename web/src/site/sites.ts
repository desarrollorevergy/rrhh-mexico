import { createContext, useContext } from 'react'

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

export const SITE_STORAGE_KEY = 'site'

/** La sede se recuerda en el dispositivo (decisión del usuario, 2026-12-07): solo se elige la primera vez o al cambiarla. */
export function readStoredSite(): Site | null {
  try {
    const code = localStorage.getItem(SITE_STORAGE_KEY)
    return SITES.find((site) => site.code === code) ?? null
  } catch {
    return null
  }
}

export interface SiteContextValue {
  site: Site | null
  chooseSite: (code: SiteCode) => void
  clearSite: () => void
}

export const SiteContext = createContext<SiteContextValue | null>(null)

export function useSite(): SiteContextValue {
  const value = useContext(SiteContext)
  if (!value) throw new Error('useSite debe usarse dentro de <SiteProvider>')
  return value
}
