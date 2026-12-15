import { TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { UNSAFE_PortalProvider } from 'react-aria'
import { Alert } from './Alert.tsx'
import { Button } from './Button.tsx'

/**
 * Ventana modal del sistema, para confirmar una acción o para un formulario corto (pedir vacaciones,
 * corregir una jornada, escribir el motivo de un rechazo). Usa <dialog> nativo: bloquea el fondo,
 * atrapa el foco, se cierra con Esc y devuelve el foco al botón que la abrió. En pantallas estrechas
 * sube desde abajo, al alcance del pulgar.
 *
 * Se puede montar siempre con `open`, o montar solo cuando hace falta (`open` vale true por defecto).
 *
 * Listas y calendarios flotantes (ComboBox, DatePicker) se pintan DENTRO de la ventana: un <dialog>
 * modal deja inerte todo lo que queda fuera, y una lista pintada en <body> no se podría pulsar.
 *
 * Redacción: el título nombra la acción o la pregunta con el objeto concreto («¿Cancelar la solicitud
 * SC-0277?»), la descripción dice la consecuencia y el botón repite el verbo («Cancelar solicitud»),
 * nunca «Aceptar». El foco empieza en el primer campo o, si no hay, en «Volver».
 */
export function Dialog({
  open = true,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Volver',
  tone = 'primary',
  busy = false,
  confirmDisabled = false,
  error,
  noValidate = false,
  onConfirm,
  onClose,
  children,
}: {
  open?: boolean
  title: string
  description?: ReactNode
  /** Sin `onConfirm` la ventana es de solo lectura y únicamente muestra el botón de cerrar. */
  confirmLabel?: string
  cancelLabel?: string
  tone?: 'primary' | 'danger'
  /** Mientras se guarda: el botón muestra el indicador y la ventana no se puede cerrar. */
  busy?: boolean
  confirmDisabled?: boolean
  /** Error de la acción, mostrado sobre los botones. */
  error?: string | null
  /**
   * La ventana valida sus campos ella misma (marca los que faltan con `error` en su Field, como los
   * formularios de página) en lugar de mostrar el aviso nativo del navegador.
   */
  noValidate?: boolean
  onConfirm?: () => void
  onClose: () => void
  /** Campos del formulario o contenido adicional. */
  children?: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    // En React los eventos suben por el árbol de componentes aunque haya portal: sin esto, si la
    // ventana se abre desde otro formulario, su envío dispararía también el de la página.
    event.stopPropagation()
    if (onConfirm && !busy && !confirmDisabled) onConfirm()
  }

  // Portal al <body>: la ventana puede abrirse desde dentro de un formulario sin anidar <form>.
  return createPortal(
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => {
        // Esc: no se cierra a mitad de un guardado.
        event.preventDefault()
        if (!busy) onClose()
      }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-dialog flex-col overflow-visible rounded-card open:flex border border-border bg-surface text-text shadow-overlay backdrop:bg-black/50 max-[519px]:mb-0 max-[519px]:w-full max-[519px]:max-w-full max-[519px]:rounded-b-none"
    >
      {/* Desplaza el formulario, no la ventana: así una lista flotante puede salir del borde
          de la ventana sin crear una barra de desplazamiento. */}
      <UNSAFE_PortalProvider getContainer={() => ref.current}>
      <form onSubmit={submit} noValidate={noValidate} className="min-h-0 overflow-y-auto rounded-[inherit]">
        <div className="flex gap-3 p-5">
          {tone === 'danger' && (
            <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger-ink">
              <TriangleAlert size={18} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="text-lg font-semibold">
              {title}
            </h2>
            {description && (
              <div id={descriptionId} className="mt-1 text-sm text-secondary first-letter:uppercase">
                {description}
              </div>
            )}
            {children && <div className="mt-4 flex flex-col gap-3">{children}</div>}
            {error && (
              <Alert tone="danger" size="sm" className="mt-3">
                {error}
              </Alert>
            )}
          </div>
        </div>
        <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            {onConfirm ? cancelLabel : 'Cerrar'}
          </Button>
          {onConfirm && confirmLabel && (
            <Button type="submit" variant={tone} loading={busy} disabled={confirmDisabled}>
              {confirmLabel}
            </Button>
          )}
        </div>
      </form>
      </UNSAFE_PortalProvider>
    </dialog>,
    document.body,
  )
}
