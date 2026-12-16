import { ChevronDown, LogOut, Moon, Sun } from 'lucide-react'
import { Button as AriaButton } from 'react-aria-components'
import { signOut } from '../api/client.ts'
import { ROLE_LABELS, useAuth } from '../auth/authContext.ts'
import { SITES, useSite, type SiteCode } from '../site/sites.ts'
import { useTheme } from '../theme/useTheme.ts'
import { Avatar, cx, Field, PopoverPanel, PopoverTrigger, Select } from '../ui/index.ts'
import { RoleSwitcher } from './RoleSwitcher.tsx'

/**
 * Menú de la cuenta: quién soy, con qué roles actúo, sede (solo <480 px, donde no cabe en la
 * cabecera), «Ver como» (administradores), tema y cerrar sesión (solo en producción).
 * Agrupa en un solo botón lo que antes ocupaba la cabecera y no cabía en móvil. El panel es un
 * PopoverPanel: se coloca solo, se cierra al pulsar fuera o con Esc y devuelve el foco al botón.
 */
export function UserMenu() {
  const user = useAuth()
  const { theme, toggleTheme } = useTheme()
  const { site, chooseSite } = useSite()
  const roles = user.roles.map((role) => ROLE_LABELS[role]).join(' · ')

  return (
    <PopoverTrigger>
      <AriaButton
        aria-label={`Cuenta de ${user.name}`}
        className="group flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-control pr-1.5 pl-1 outline-none hover:bg-accent-soft data-focus-visible:outline-2 data-focus-visible:outline-accent"
      >
        <Avatar name={user.name} size="xs" />
        <span className="hidden max-w-40 truncate text-sm font-semibold text-text xl:inline">{user.name}</span>
        <ChevronDown size={16} aria-hidden="true" className="text-muted transition-transform group-aria-expanded:rotate-180" />
      </AriaButton>

      <PopoverPanel label="Menú de la cuenta" className="w-72 max-w-[calc(100vw-1rem)] p-2">
        <div className="flex items-center gap-3 px-2 py-2">
          <Avatar name={user.name} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
        </div>
        <p className="px-2 pb-2 text-xs text-secondary">
          <span className="font-semibold">Roles:</span> {roles}
        </p>

        {site && (
          <div className="border-t border-border px-2 pt-3 pb-2 min-[480px]:hidden">
            <Field label="Sede">
              <Select value={site.code} onChange={(event) => chooseSite(event.target.value as SiteCode)}>
                {SITES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        )}

        {user.isAdmin && (
          <div className="border-t border-border px-2 pt-3 pb-2">
            <RoleSwitcher />
          </div>
        )}

        <div className="border-t border-border pt-1">
          <button
            type="button"
            onClick={toggleTheme}
            className={cx(
              'flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-control px-2 text-sm text-secondary',
              'hover:bg-accent-soft hover:text-text focus-visible:outline-2 focus-visible:outline-accent',
            )}
          >
            {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            {theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          </button>
          {!import.meta.env.DEV && (
            <button
              type="button"
              onClick={signOut}
              className={cx(
                'flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-control px-2 text-sm text-secondary',
                'hover:bg-danger-soft hover:text-danger-ink focus-visible:outline-2 focus-visible:outline-accent',
              )}
            >
              <LogOut size={18} aria-hidden="true" />
              Cerrar sesión
            </button>
          )}
        </div>
      </PopoverPanel>
    </PopoverTrigger>
  )
}
