import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useState } from 'react'
import { cx } from '../ui/index.ts'
import { NavTree } from './NavTree.tsx'

const STORAGE_KEY = 'sidebar-collapsed'

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/** Barra lateral de escritorio (≥1024 px). Se puede plegar a solo iconos; se recuerda en este navegador. */
export function Sidebar() {
  const [collapsed, setCollapsed] = useState(readCollapsed)

  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem(STORAGE_KEY, next ? '1' : '0')
    } catch {
      // Sin almacenamiento: vale para esta visita.
    }
  }

  const label = collapsed ? 'Expandir menú lateral' : 'Plegar menú lateral'

  return (
    <aside
      className={cx(
        'hidden shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-150 lg:flex',
        collapsed ? 'w-16' : 'w-72',
      )}
    >
      {/* Barra fina y con hueco reservado: al aparecer no estrecha el menú ni corta los nombres. */}
      <div className="flex-1 overflow-y-auto [scrollbar-gutter:stable] [scrollbar-width:thin]">
        <NavTree collapsed={collapsed} />
      </div>
      <div className="border-t border-border p-1.5">
        <button
          type="button"
          onClick={toggle}
          aria-label={label}
          title={label}
          aria-expanded={!collapsed}
          className={cx(
            'flex min-h-8 w-full cursor-pointer items-center gap-3 rounded-control px-3 text-sm text-secondary hover:bg-accent-soft hover:text-text focus-visible:outline-2 focus-visible:outline-accent',
            collapsed && 'justify-center px-0',
          )}
        >
          {collapsed ? <PanelLeftOpen size={18} aria-hidden="true" /> : <PanelLeftClose size={18} aria-hidden="true" />}
          {!collapsed && 'Plegar menú'}
        </button>
      </div>
    </aside>
  )
}
