import { Building2 } from 'lucide-react'
import { SITES, useSite } from '../site/sites.ts'
import { Page, PageHeader } from '../ui/index.ts'
import { Tile } from './home/Tile.tsx'

// Primera pantalla tras iniciar sesión: elegir la sede. Después se muestra el inicio.
// Mismas tarjetas que los módulos del inicio, para que la entrada y el panel se lean como una sola pieza.
export function SitePickerPage() {
  const { chooseSite } = useSite()

  return (
    <Page width="page">
      <PageHeader eyebrow="RECURSOS HUMANOS" title="Selecciona tu sede" subtitle="Elige el país con el que quieres trabajar. Puedes cambiarla cuando quieras." />

      <ul aria-label="Sedes" className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {SITES.map((site) => (
          <li key={site.code}>
            <Tile icon={Building2} title={site.name} description={`Recursos Humanos ${site.name}`} onClick={() => chooseSite(site.code)} />
          </li>
        ))}
      </ul>
    </Page>
  )
}
