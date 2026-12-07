import { Building2 } from 'lucide-react'
import { BrandLogo } from '../layout/BrandLogo.tsx'
import { SITES, useSite } from '../site/sites.ts'
import { Tile } from './home/Tile.tsx'

/**
 * Elección de sede: lo primero que se ve tras iniciar sesión mientras el dispositivo no tenga una
 * guardada. Pantalla completa, sin cabecera ni barra lateral: solo el logo y las sedes (decisión del
 * usuario, 2026-12-07). Después se cambia desde la cabecera o el menú de la cuenta.
 */
export function SitePickerPage() {
  const { chooseSite } = useSite()

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-bg px-4 py-10 text-text">
      <div className="flex w-full max-w-form flex-col gap-8">
        <div className="flex justify-center">
          <BrandLogo size="lg" />
        </div>

        <div className="text-center">
          <h1 className="text-page-title">Selecciona tu sede</h1>
          <p className="mt-1 text-sm text-muted">Elige el país con el que quieres trabajar. Podrás cambiarla después desde la cabecera.</p>
        </div>

        <ul aria-label="Sedes" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SITES.map((site) => (
            <li key={site.code}>
              <Tile icon={Building2} title={site.name} description={`Recursos Humanos ${site.name}`} onClick={() => chooseSite(site.code)} />
            </li>
          ))}
        </ul>
      </div>
    </main>
  )
}
