import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { todayIso } from '../calendar/api.ts'
import {
  Alert,
  Button,
  buttonClasses,
  CARD,
  DatePicker,
  Field,
  Input,
  Page,
  PageHeader,
  PageSkeleton,
  SegmentedControl,
  Textarea,
} from '../../ui/index.ts'
import { announcementsApi, CATEGORY_OPTIONS, type Announcement, type Category } from './api.ts'

interface FormState {
  category: Category | ''
  title: string
  body: string
  linkUrl: string
  isPinned: boolean
  visibleUntil: string
}

const EMPTY: FormState = { category: '', title: '', body: '', linkUrl: '', isPinned: false, visibleUntil: '' }
const BODY_MAX = 4000

const fromItem = (item: Announcement): FormState => ({
  category: item.category,
  title: item.title,
  body: item.body,
  linkUrl: item.linkUrl ?? '',
  isPinned: item.isPinned,
  visibleUntil: item.visibleUntil ?? '',
})

/** Publicar o editar un comunicado (solo RRHH). Se publica al guardar. */
export default function AnnouncementFormPage() {
  const params = useParams()
  const id = params.id === undefined ? null : Number(params.id)
  const { roles } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const back = (location.state as { from?: string } | null)?.from ?? (id === null ? '/comunicados' : `/comunicados/${id}`)
  const [form, setForm] = useState<FormState | null>(id === null ? EMPTY : null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (id === null) return
    let cancelled = false
    announcementsApi
      .get(id)
      .then((item) => {
        if (!cancelled) setForm(fromItem(item))
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(cause instanceof Error ? cause.message : 'No se pudo cargar el comunicado')
      })
    return () => {
      cancelled = true
    }
  }, [id])

  if (!hasRole(roles, 'rrhh')) {
    return (
      <Page width="form">
        <PageHeader eyebrow="COMUNICADOS" title="Sin acceso" subtitle="Los comunicados los publica Recursos Humanos." back="/comunicados" />
      </Page>
    )
  }
  if (loadError) {
    return (
      <Page width="form">
        <Alert tone="danger">{loadError}</Alert>
      </Page>
    )
  }
  if (!form) return <PageSkeleton />

  const set = <K extends keyof FormState>(field: K, value: FormState[K]) => setForm((prev) => (prev ? { ...prev, [field]: value } : prev))
  const missing = {
    category: !form.category ? 'Elige si es un aviso o una noticia' : null,
    title: !form.title.trim() ? 'Escribe el título' : null,
    body: !form.body.trim() ? 'Escribe el texto del comunicado' : null,
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSubmitted(true)
    if (missing.category || missing.title || missing.body || !form.category) {
      setFormError('Completa los campos marcados.')
      return
    }
    setSaving(true)
    setFormError(null)
    try {
      const body = { ...form, category: form.category }
      const saved = id === null ? await announcementsApi.create(body) : await announcementsApi.update(id, body)
      void navigate(`/comunicados/${saved.id}`, { replace: true, state: { from: '/comunicados' } })
    } catch (cause) {
      setFormError(cause instanceof Error ? cause.message : 'No se pudo guardar')
      setSaving(false)
    }
  }

  return (
    <Page width="form">
      <PageHeader
        eyebrow="COMUNICADOS"
        title={id === null ? 'Nuevo comunicado' : 'Editar comunicado'}
        subtitle={id === null ? 'Se publica al guardar y lo ven todos los colaboradores.' : undefined}
        back={back}
      />

      <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
        <section className={`${CARD} flex flex-col gap-4 p-5 min-[700px]:p-6`}>
          <Field label="Tipo" required error={submitted ? missing.category : null} hint="Aviso: algo que hay que saber o hacer. Noticia: información general.">
            <SegmentedControl options={CATEGORY_OPTIONS} value={form.category} onChange={(value) => set('category', value)} />
          </Field>
          <Field label="Título" required error={submitted ? missing.title : null}>
            <Input maxLength={150} placeholder="Ej. Cambio de horario en las oficinas" value={form.title} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <Field
            label="Texto"
            required
            error={submitted ? missing.body : null}
            hint={`${form.body.length} de ${BODY_MAX} caracteres. Los saltos de línea se respetan.`}
          >
            <Textarea rows={9} maxLength={BODY_MAX} value={form.body} onChange={(e) => set('body', e.target.value)} />
          </Field>
          <Field label="Enlace" optional hint="Para saber más: documento de SharePoint, formulario… Debe empezar por https://.">
            <Input type="url" maxLength={1000} placeholder="https://…" value={form.linkUrl} onChange={(e) => set('linkUrl', e.target.value)} />
          </Field>
          <Field label="Mostrar hasta" optional hint="Último día en que se ve. Sin fecha, se ve hasta que lo retires.">
            <DatePicker value={form.visibleUntil} onChange={(value) => set('visibleUntil', value)} min={todayIso()} />
          </Field>
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-0.5 size-4" checked={form.isPinned} onChange={(e) => set('isPinned', e.target.checked)} />
            <span>
              <span className="font-semibold">Fijar arriba</span>
              <span className="block text-xs text-muted">Aparece primero en el inicio y en la lista. Úsalo para lo más importante.</span>
            </span>
          </label>
        </section>

        {formError && <Alert tone="danger">{formError}</Alert>}

        <div className="flex justify-end gap-2">
          <Link to={back} className={buttonClasses({ variant: 'secondary' })}>
            Volver
          </Link>
          <Button type="submit" loading={saving}>
            {id === null ? 'Publicar comunicado' : 'Guardar cambios'}
          </Button>
        </div>
      </form>
    </Page>
  )
}
