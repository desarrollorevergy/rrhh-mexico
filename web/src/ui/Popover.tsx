import type { ReactNode } from 'react'
import { Dialog as AriaDialog, DialogTrigger, Popover as AriaPopover, type PopoverProps } from 'react-aria-components'
import { cx } from './cx.ts'

/**
 * Panel flotante junto a un botón (menú de la cuenta, filtros, ayuda). Para elegir UNA acción de
 * una lista, más adelante: Menu. Para confirmar o rellenar un formulario: Dialog.
 *
 *   <PopoverTrigger>
 *     <AriaButton>…</AriaButton>          ← botón de react-aria-components (abre con onPress)
 *     <PopoverPanel label="Cuenta">…</PopoverPanel>
 *   </PopoverTrigger>
 *
 * Se posiciona solo (cambia de lado si no cabe), se cierra al pulsar fuera o con Esc y devuelve
 * el foco al botón.
 */
export { DialogTrigger as PopoverTrigger }

export function PopoverPanel({
  label,
  placement = 'bottom end',
  className,
  children,
}: {
  /** Nombre del panel para lectores de pantalla («Menú de la cuenta»). */
  label: string
  placement?: PopoverProps['placement']
  className?: string
  children: ReactNode | ((opts: { close: () => void }) => ReactNode)
}) {
  return (
    <AriaPopover
      placement={placement}
      offset={8}
      className={cx('rounded-card border border-border bg-surface text-text shadow-overlay outline-none', className)}
    >
      <AriaDialog aria-label={label} className="outline-none">
        {children}
      </AriaDialog>
    </AriaPopover>
  )
}
