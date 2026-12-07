import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Page, PageHeader } from '../../ui/index.ts'
import { HolidaysTab } from './HolidaysTab.tsx'

// Calendario de festivos (Configuración, solo RRHH). Lo usan el cálculo de horas y el de días de vacaciones.
export default function HolidaysPage() {
  const { roles } = useAuth()
  if (!hasRole(roles, 'rrhh')) {
    return (
      <Page>
        <PageHeader eyebrow="CONFIGURACIÓN" title="Sin acceso" subtitle="El calendario de festivos lo mantiene Recursos Humanos." />
      </Page>
    )
  }
  return (
    <Page>
      <PageHeader
        eyebrow="CONFIGURACIÓN"
        title="Festivos"
        subtitle="Las horas de estos días cuentan como festivo en el Parte de Horas y no se descuentan de las vacaciones."
      />
      <div>
        <HolidaysTab />
      </div>
    </Page>
  )
}
