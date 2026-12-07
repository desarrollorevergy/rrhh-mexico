import { MapPin } from 'lucide-react'
import { SITES, useSite, type SiteCode } from '../site/sites.ts'
import { controlClasses, cx } from '../ui/index.ts'

/**
 * Sede activa, siempre visible en la cabecera y cambiable sin volver al inicio. Sin sede elegida no
 * se muestra: el inicio ya pide elegirla.
 */
export function SiteSwitcher() {
  const { site, chooseSite } = useSite()
  if (!site) return null

  return (
    <div className="relative shrink-0">
      <MapPin size={16} aria-hidden="true" className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-accent" />
      <select
        aria-label="Sede"
        title="Sede con la que trabajas"
        value={site.code}
        onChange={(event) => chooseSite(event.target.value as SiteCode)}
        className={cx(controlClasses(), 'h-9 w-auto cursor-pointer pr-2 pl-8 font-semibold')}
      >
        {SITES.map((item) => (
          <option key={item.code} value={item.code}>
            {item.name}
          </option>
        ))}
      </select>
    </div>
  )
}
