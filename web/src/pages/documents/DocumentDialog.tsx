import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, Dialog, Field, Input, SegmentedControl, Textarea, useConfirm } from '../../ui/index.ts'
import { documentsApi, TYPE_OPTIONS, type DocumentType, type HrDocument } from './api.ts'

/** Alta o edición de un formato o una política (solo RRHH). Con `item`, edita y permite eliminar. */
export function DocumentDialog({ item, onClose, onSaved }: { item?: HrDocument; onClose: () => void; onSaved: () => void }) {
  const [confirm, confirmDialog] = useConfirm()
  const [type, setType] = useState<DocumentType | ''>(item?.type ?? '')
  const [title, setTitle] = useState(item?.title ?? '')
  const [description, setDescription] = useState(item?.description ?? '')
  const [url, setUrl] = useState(item?.url ?? '')
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const missing = {
    type: !type ? 'Elige si es un formato o una política' : null,
    title: !title.trim() ? 'Escribe el título' : null,
    url: !url.trim() ? 'Pega el enlace al documento' : null,
  }

  const save = async () => {
    setSubmitted(true)
    if (missing.type || missing.title || missing.url || !type) {
      setError('Completa los campos marcados.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const body = { type, title, description, url }
      if (item) await documentsApi.update(item.id, body)
      else await documentsApi.create(body)
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar')
      setBusy(false)
    }
  }

  const remove = async () => {
    if (!item) return
    const ok = await confirm({
      title: `¿Eliminar «${item.title}»?`,
      description: 'Deja de aparecer para todos los colaboradores. El archivo original no se borra.',
      confirmLabel: 'Eliminar documento',
      tone: 'danger',
    })
    if (!ok) return
    setBusy(true)
    setError(null)
    try {
      await documentsApi.remove(item.id)
      onSaved()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo eliminar')
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={item ? 'Editar documento' : 'Nuevo documento'}
      description="Lo ven todos los colaboradores en «Formatos y políticas»."
      confirmLabel={item ? 'Guardar cambios' : 'Publicar documento'}
      busy={busy}
      error={error}
      noValidate
      onConfirm={() => void save()}
      onClose={onClose}
    >
      {confirmDialog}
      <div className="flex flex-col gap-4">
        <Field label="Tipo" required error={submitted ? missing.type : null} hint="Formato: para llenar y entregar. Política: para consultar.">
          <SegmentedControl options={TYPE_OPTIONS} value={type} onChange={setType} />
        </Field>
        <Field label="Título" required error={submitted ? missing.title : null}>
          <Input value={title} maxLength={150} placeholder="Ej. Solicitud de permiso sin goce de sueldo" onChange={(event) => setTitle(event.target.value)} />
        </Field>
        <Field
          label="Enlace"
          required
          error={submitted ? missing.url : null}
          hint="Documento de SharePoint u OneDrive con permiso de lectura para todos. Debe empezar por https://."
        >
          <Input type="url" value={url} maxLength={1000} placeholder="https://…" onChange={(event) => setUrl(event.target.value)} />
        </Field>
        <Field label="Descripción" optional hint="Para qué sirve o cuándo se usa.">
          <Textarea value={description} maxLength={500} rows={2} onChange={(event) => setDescription(event.target.value)} />
        </Field>
        {item && (
          <div>
            <Button variant="danger-outline" size="sm" onClick={() => void remove()} disabled={busy}>
              <Trash2 size={16} aria-hidden="true" />
              Eliminar documento
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}
