import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Page, PageHeader } from '../../ui/index.ts'
import { EmployeesTab } from './EmployeesTab.tsx'

// Lista de empleados según el rol (la API vuelve a comprobarlo):
// - RRHH: todos, con alta, edición y descarga en Excel.
// - Dirección: todos, sin datos sensibles.
// - Responsable: su equipo directo, sin datos sensibles.
export default function EmployeesListPage() {
  const { roles } = useAuth()
  const isHr = hasRole(roles, 'rrhh')
  const seesAll = isHr || hasRole(roles, 'direccion')
  return (
    <Page width="table">
      <PageHeader eyebrow="FICHA DE EMPLEADO" title={seesAll ? 'Empleados' : 'Mi equipo'} />
      <EmployeesTab canCreate={isHr} teamOnly={!seesAll} />
    </Page>
  )
}
