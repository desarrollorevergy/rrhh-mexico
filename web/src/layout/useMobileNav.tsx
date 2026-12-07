import { X } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { Button } from '../ui/index.ts'
import { NavTree } from './NavTree.tsx'

/**
 * Menú deslizante para móvil y tableta (<1024 px). Usa <dialog> nativo: bloquea el fondo, atrapa el
 * foco y se cierra con Esc, al pulsar fuera o al elegir un destino.
 */
export function useMobileNav() {
  const ref = useRef<HTMLDialogElement>(null)
  const { pathname } = useLocation()

  const open = useCallback(() => ref.current?.showModal(), [])
  const close = useCallback(() => ref.current?.close(), [])

  // Si cambia la ruta por otro camino (atrás del navegador), se cierra.
  useEffect(() => {
    close()
  }, [pathname, close])

  const drawer = (
    <dialog
      ref={ref}
      aria-label="Menú de navegación"
      onClick={(event) => {
        // Clic en el fondo (fuera del panel): el propio <dialog> es el destino.
        if (event.target === event.currentTarget) close()
      }}
      className="m-0 h-dvh max-h-none w-72 max-w-[85vw] border-r border-border bg-surface p-0 text-text shadow-overlay backdrop:bg-black/50 lg:hidden"
    >
      <div className="flex h-14 items-center justify-between border-b border-border px-4">
        <span className="text-overline text-muted uppercase">Menú</span>
        <Button variant="ghost" square aria-label="Cerrar menú" onClick={close}>
          <X size={20} aria-hidden="true" />
        </Button>
      </div>
      <NavTree onNavigate={close} />
    </dialog>
  )

  return { open, drawer }
}
