import { ModuleLayout } from '../../layout/ModuleLayout.tsx'

// Ficha de Empleado: sus pantallas y quién ve cada una están en navigation/modules.ts (sections).
export default function EmployeesLayout() {
  return <ModuleLayout path="/empleados" />
}
