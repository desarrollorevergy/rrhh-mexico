import { Eye, X } from 'lucide-react'
import { setViewAsRole } from '../api/client.ts'
import { ROLE_LABELS, useAuth } from '../auth/authContext.ts'
import { cx } from '../ui/index.ts'

/** Vuelve a actuar como administrador. Recarga completa: la pantalla actual puede cambiar de permisos. */
function exitViewAs() {
  setViewAsRole(null)
  window.location.assign('/')
}

/**
 * Aviso de «Ver como»: dice con qué rol está viendo la plataforma el administrador y permite salir
 * con un clic. `chip` va dentro de la cabecera (≥640 px); `bar`, a lo ancho bajo la cabecera en móvil.
 */
export function ViewAsNotice({ variant }: { variant: 'chip' | 'bar' }) {
  const user = useAuth()
  if (!user.isAdmin || user.viewAs === null) return null
  const role = ROLE_LABELS[user.viewAs]

  if (variant === 'chip') {
    return (
      <span className="hidden shrink-0 items-center gap-1 rounded-full bg-warning-soft py-0.5 pr-0.5 pl-2.5 text-xs font-semibold text-warning-ink sm:inline-flex">
        <Eye size={14} aria-hidden="true" />
        Viendo como {role}
        <ExitButton className="size-6 justify-center" />
      </span>
    )
  }

  return (
    <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-warning-line bg-warning-soft px-3 text-xs font-semibold text-warning-ink sm:hidden">
      <span className="flex min-w-0 items-center gap-1.5">
        <Eye size={14} aria-hidden="true" className="shrink-0" />
        <span className="truncate">Viendo como {role}</span>
      </span>
      <ExitButton label className="h-7 px-2" />
    </div>
  )
}

function ExitButton({ label = false, className }: { label?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={exitViewAs}
      title="Salir de «Ver como» y volver a actuar como administrador"
      aria-label={label ? undefined : 'Salir de «Ver como»'}
      className={cx(
        'inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full hover:bg-warning-line/50 focus-visible:outline-2 focus-visible:outline-accent',
        className,
      )}
    >
      <X size={14} aria-hidden="true" />
      {label && 'Salir'}
    </button>
  )
}
