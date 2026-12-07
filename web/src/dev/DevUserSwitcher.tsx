import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiGet, setDevUser } from '../api/client.ts'
import { useAuth } from '../auth/authContext.ts'

interface DevUser {
  id: string
  name: string
}

// SOLO DESARROLLO: cambia el usuario de prueba para ver la app con cada rol.
// Header.tsx solo lo carga si import.meta.env.DEV, así que no entra en producción.
export default function DevUserSwitcher() {
  const current = useAuth()
  const [users, setUsers] = useState<DevUser[]>([])

  useEffect(() => {
    apiGet<DevUser[]>('/api/dev/users')
      .then(setUsers)
      .catch(() => setUsers([]))
  }, [])

  if (users.length === 0) return null

  // En pantallas estrechas no cabe junto al resto de la cabecera: se prueba con la ventana ancha.
  return (
    <div className="hidden shrink-0 items-center gap-3 sm:flex">
    <Link
      to="/dev/aprobaciones"
      title="Prueba del motor de aprobaciones (solo desarrollo)"
      className="hidden shrink-0 text-sm font-semibold text-accent hover:underline xl:inline"
    >
      Aprobaciones
    </Link>
    <select
      aria-label="Usuario de prueba (solo desarrollo)"
      title="Usuario de prueba (solo desarrollo)"
      value={current.id}
      onChange={(event) => {
        setDevUser(event.target.value)
        // Recarga completa: toda la app vuelve a pedir sus datos con el nuevo usuario.
        window.location.reload()
      }}
      className="h-9 max-w-[10rem] cursor-pointer rounded-control border border-dashed border-accent bg-surface px-2 text-sm font-medium text-text focus-visible:outline-2 focus-visible:outline-accent"
    >
      {users.map((user) => (
        <option key={user.id} value={user.id}>
          {user.name}
        </option>
      ))}
    </select>
    </div>
  )
}
