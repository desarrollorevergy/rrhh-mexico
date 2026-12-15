import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { apiDelete, apiPost, apiPut } from '../../api/client.ts'
import { Button, Dialog, Field, Input, Textarea, useConfirm } from '../../ui/index.ts'
import type { Faq } from './FaqPage.tsx'

/** Alta o edición de una pregunta frecuente (solo RRHH). Con `item`, edita y permite eliminar. */
export function FaqDialog({ item, onClose, onSaved }: { item?: Faq; onClose: () => void; onSaved: () => void }) {
  const [confirm, confirmDialog] = useConfirm()
  const [question, setQuestion] = useState(item?.question ?? '')
  const [answer, setAnswer] = useState(item?.answer ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const missing = {
    question: !question.trim() ? 'Escribe la pregunta' : null,
    answer: !answer.trim() ? 'Escribe la respuesta' : null,
  }

  const save = async () => {
    setSubmitted(true)
    if (missing.question || missing.answer) {
      setError('Completa los campos marcados.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const body = { question, answer }
      if (item) await apiPut(`/api/faqs/${item.id}`, body)
      else await apiPost('/api/faqs', body)
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar')
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!item) return
    const ok = await confirm({
      title: '¿Eliminar esta pregunta?',
      description: `«${item.question}» deja de aparecer para todos los colaboradores.`,
      confirmLabel: 'Eliminar pregunta',
      tone: 'danger',
    })
    if (!ok) return
    setBusy(true)
    setError(null)
    try {
      await apiDelete(`/api/faqs/${item.id}`)
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo eliminar')
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={item ? 'Editar pregunta' : 'Nueva pregunta frecuente'}
      description="La ven todos los colaboradores en «Preguntas frecuentes»."
      confirmLabel={item ? 'Guardar cambios' : 'Publicar pregunta'}
      busy={busy}
      error={error}
      noValidate
      onConfirm={() => void save()}
      onClose={onClose}
    >
      {confirmDialog}
      <div className="flex flex-col gap-4">
        <Field label="Pregunta" required error={submitted ? missing.question : null}>
          <Input value={question} maxLength={300} placeholder="Ej. ¿Cuándo se paga la nómina?" onChange={(event) => setQuestion(event.target.value)} />
        </Field>
        <Field label="Respuesta" required error={submitted ? missing.answer : null} hint="Los saltos de línea se respetan.">
          <Textarea value={answer} maxLength={4000} rows={6} onChange={(event) => setAnswer(event.target.value)} />
        </Field>
        {item && (
          <div>
            <Button variant="danger-outline" size="sm" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={16} aria-hidden="true" />
              Eliminar pregunta
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
