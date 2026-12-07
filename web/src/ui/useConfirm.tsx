import { useCallback, useState, type ReactNode } from 'react'
import { Dialog } from './Dialog.tsx'

export interface ConfirmOptions {
  /** La pregunta con el objeto concreto: «¿Cancelar la solicitud SC-0277?». */
  title: string
  /** La consecuencia: qué pasa y si se puede deshacer. */
  description?: ReactNode
  /** El verbo de la acción: «Cancelar solicitud», nunca «Aceptar». */
  confirmLabel: string
  tone?: 'primary' | 'danger'
}

/**
 * Sustituto de window.confirm con el diálogo del sistema:
 *   const [confirm, confirmDialog] = useConfirm()
 *   if (!(await confirm({ title, description, confirmLabel, tone: 'danger' }))) return
 *   …y renderiza {confirmDialog} en el componente.
 */
export function useConfirm(): [(options: ConfirmOptions) => Promise<boolean>, ReactNode] {
  const [pending, setPending] = useState<(ConfirmOptions & { resolve: (ok: boolean) => void }) | null>(null)

  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setPending({ ...options, resolve })),
    [],
  )

  const settle = (ok: boolean) => {
    pending?.resolve(ok)
    setPending(null)
  }

  const dialog = (
    <Dialog
      open={pending !== null}
      title={pending?.title ?? ''}
      description={pending?.description}
      confirmLabel={pending?.confirmLabel ?? ''}
      tone={pending?.tone}
      onConfirm={() => settle(true)}
      onClose={() => settle(false)}
    />
  )

  return [confirm, dialog]
}
