import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { readStoredSite, SITE_STORAGE_KEY, SiteContext, SITES, type Site, type SiteCode } from './sites.ts'

/** Sede elegida en esta sesión del navegador (ver sites.ts). */
export function SiteProvider({ children }: { children: ReactNode }) {
  const [site, setSite] = useState<Site | null>(readStoredSite)

  const chooseSite = useCallback((code: SiteCode) => {
    const next = SITES.find((s) => s.code === code) ?? null
    try {
      if (next) sessionStorage.setItem(SITE_STORAGE_KEY, next.code)
    } catch {
      // Sin almacenamiento disponible la sede dura hasta recargar.
    }
    setSite(next)
  }, [])

  const clearSite = useCallback(() => {
    try {
      sessionStorage.removeItem(SITE_STORAGE_KEY)
    } catch {
      // Nada que limpiar.
    }
    setSite(null)
  }, [])

  const value = useMemo(() => ({ site, chooseSite, clearSite }), [site, chooseSite, clearSite])
  return <SiteContext.Provider value={value}>{children}</SiteContext.Provider>
}
