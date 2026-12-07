import { setViewAsRole } from '../api/client.ts'
import { ROLE_LABELS, useAuth, type Role } from '../auth/authContext.ts'
import { Field, Select } from '../ui/index.ts'

// Roles que el administrador puede elegir. La API valida la lista por su cuenta.
const VIEW_AS_ROLES: Role[] = ['colaborador', 'supervisor', 'rrhh', 'direccion', 'controlling', 'almacen', 'it', 'etica']

/**
 * Selector «Ver como», solo para administradores: la app pasa a comportarse como con
 * cualquier persona del rol elegido. Los permisos los recorta la API, no esta pantalla.
 * Vive en el menú de la cuenta (UserMenu).
 */
export function RoleSwitcher() {
  const { isAdmin, viewAs } = useAuth()
  if (!isAdmin) return null

  return (
    <Field label="Ver la plataforma como" hint="Vuelve al inicio con los permisos del rol elegido.">
      <Select
        value={viewAs ?? ''}
        onChange={(event) => {
          setViewAsRole(event.target.value || null)
          // Vuelve al inicio con recarga completa: la pantalla actual puede no existir para el nuevo rol.
          window.location.assign('/')
        }}
      >
        <option value="">{ROLE_LABELS.admin} (todos los permisos)</option>
        {VIEW_AS_ROLES.map((role) => (
          <option key={role} value={role}>
            {ROLE_LABELS[role]}
          </option>
        ))}
      </Select>
    </Field>
  )
}
