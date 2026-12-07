import { useEffect, useSyncExternalStore } from 'react'
import { useLocation } from 'react-router-dom'

/*
 * Nombre de la página de detalle para las migas de pan. Las migas salen de modules.ts y de la ruta,
 * así que de «/contratacion/275» solo saben que es un detalle. La página, cuando ya tiene los datos,
 * dice cómo se llama ese registro (folio o persona): «Contratación › Revisión › SC-0275».
 */

let current: { pathname: string; label: string } | null = null
const listeners = new Set<() => void>()

function publish(next: typeof current) {
  current = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Lo llama la página de detalle con el folio o el nombre del registro (null mientras carga). */
export function usePageLabel(label: string | null | undefined): void {
  const { pathname } = useLocation()
  useEffect(() => {
    if (!label) return
    publish({ pathname, label })
    return () => {
      if (current?.pathname === pathname) publish(null)
    }
  }, [pathname, label])
}

/** Nombre que dio la página actual, si lo dio. Lo leen las migas de pan. */
export function usePublishedPageLabel(pathname: string): string | null {
  const value = useSyncExternalStore(subscribe, () => current)
  return value && value.pathname === pathname ? value.label : null
}
