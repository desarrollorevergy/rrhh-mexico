import { Building2, ChevronRight } from 'lucide-react'
import { SITES, useSite } from '../site/sites.tsx'

const CARD_CLASS =
  'group flex min-h-[110px] w-full cursor-pointer items-center gap-4 rounded-[14px] border border-border bg-surface py-3.5 pr-3 pl-5 text-left shadow-sm hover:border-brand-green hover:bg-green-soft active:bg-green-soft-strong focus-visible:outline-2 focus-visible:outline-brand-green'

// Primera pantalla tras iniciar sesión: elegir la sede. Después se muestra el panel de módulos.
export function SitePickerPage() {
  const { chooseSite } = useSite()

  return (
    <div className="mx-auto max-w-5xl px-2 py-6 min-[700px]:px-8">
      <div className="px-2">
        <p className="text-[13px] leading-6 font-bold text-green-ink">RECURSOS HUMANOS</p>
        <h1 className="mt-1 text-[27px] leading-tight font-bold text-text min-[700px]:text-[32px]">Selecciona tu sede</h1>
        <p className="mt-2 pb-3 text-[15px] text-muted">Elige el país con el que quieres trabajar.</p>
      </div>

      <ul aria-label="Sedes" className="grid grid-cols-1 gap-4 p-2 min-[700px]:grid-cols-2">
        {SITES.map((site) => (
          <li key={site.code}>
            <button type="button" onClick={() => chooseSite(site.code)} className={CARD_CLASS}>
              <span className="bg-brand-gradient flex size-[60px] shrink-0 items-center justify-center rounded-2xl text-white">
                <Building2 size={30} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[17px] leading-7 font-bold text-text">{site.name}</span>
                <span className="truncate text-[13px] font-semibold text-green-ink">Recursos Humanos {site.name}</span>
              </span>
              <ChevronRight size={20} className="shrink-0 text-green-ink transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
