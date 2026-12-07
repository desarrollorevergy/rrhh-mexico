import { useState } from 'react'
import { Dialog, Field, Textarea } from '../../ui/index.ts'

interface Props {
  initialText: string
  /** Texto bajo el título, por ejemplo el día al que pertenece. */
  subtitle?: string
  readOnly?: boolean
  saving?: boolean
  onSave: (text: string) => void
  onClose: () => void
}

// Ventana para escribir, cambiar o quitar el comentario de una jornada.
export function CommentDialog({ initialText, subtitle, readOnly = false, saving = false, onSave, onClose }: Props) {
  const [text, setText] = useState(initialText)

  return (
    <Dialog
      title="Comentario"
      description={subtitle}
      confirmLabel="Guardar"
      busy={saving}
      onConfirm={readOnly ? undefined : () => onSave(text.trim())}
      onClose={onClose}
    >
      <Field label="Observaciones de la jornada" hint={readOnly ? undefined : 'Déjalo vacío para quitar el comentario.'}>
        <Textarea
          autoFocus
          rows={4}
          maxLength={1000}
          readOnly={readOnly}
          controlSize="lg"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
    </Dialog>
  )
}
