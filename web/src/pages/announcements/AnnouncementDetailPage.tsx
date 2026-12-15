import { Archive, ExternalLink, Pencil, Send, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { usePageLabel } from '../../navigation/pageLabel.ts'
import { Alert, Button, buttonClasses, CARD, DetailSkeleton, formatDate, formatMoment, Page, PageHeader, SideCard, useConfirm } from '../../ui/index.ts'
import { announcementsApi, VISIBILITY_META, visibilityOf, type Announcement } from './api.ts'
import { AnnouncementBadges, ISSUER } from './parts.tsx'

/** Detalle de un comunicado: el texto completo y, para RRHH, editar, retirar o eliminar. */
export default function AnnouncementDetailPage() {
  const id = Number(useParams().id)
  const { roles } = useAuth()
  const canManage = hasRole(roles, 'rrhh')
  const location = useLocation()
  const navigate = useNavigate()
  const back = (location.state as { from?: string } | null)?.from ?? '/comunicados'
  const [confirm, confirmDialog] = useConfirm()
  const [item, setItem] = useState<Announcement | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    announcementsApi
      .get(id)
      .then((found) => {
        if (!cancelled) setItem(found)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el comunicado')
      })
    return () => {
      cancelled = true
    }
  }, [id])

  usePageLabel(item?.title)

  const act = async (action: () => Promise<void>) => {
    setBusy(true)
    setActionError(null)
    try {
      await action()
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'No se pudo completar la acción')
    } finally {
      setBusy(false)
    }
  }

  const toggleActive = async () => {
    if (!item) return
    if (item.isActive) {
      const ok = await confirm({
        title: `¿Retirar «${item.title}»?`,
        description: 'Deja de verse en el inicio y en la lista de comunicados. Se conserva y lo puedes volver a publicar.',
        confirmLabel: 'Retirar comunicado',
      })
      if (!ok) return
    }
    await act(async () => setItem(await announcementsApi.setActive(item.id, !item.isActive)))
  }

  const remove = async () => {
    if (!item) return
    const ok = await confirm({
      title: `¿Eliminar «${item.title}»?`,
      description: 'Se borra definitivamente. Si solo quieres que deje de verse, retíralo.',
      confirmLabel: 'Eliminar comunicado',
      tone: 'danger',
    })
    if (!ok) return
    await act(async () => {
      await announcementsApi.remove(item.id)
      void navigate('/comunicados', { replace: true })
    })
  }

  const visibility = item ? visibilityOf(item) : 'vigente'

  return (
    <Page>
      {confirmDialog}
      <PageHeader eyebrow="COMUNICADOS" title="Comunicado" back={back} />

      {error && <Alert tone="danger">{error}</Alert>}
      {actionError && <Alert tone="danger">{actionError}</Alert>}
      {!item && !error && <DetailSkeleton />}

      {item && (
        <div className="grid grid-cols-1 items-start gap-4 min-[1000px]:grid-cols-3">
          <article className={`${CARD} flex flex-col gap-4 p-5 min-[700px]:p-7 min-[1000px]:col-span-2`}>
            <AnnouncementBadges item={item} showVisibility={canManage} />
            <div>
              <h2 className="text-xl leading-tight font-bold min-[700px]:text-2xl">{item.title}</h2>
              <p className="mt-1.5 text-sm text-muted">
                {ISSUER} · {formatMoment(item.publishedAt)}
              </p>
            </div>
            <div className="border-t border-border pt-4 text-[0.9375rem] leading-relaxed whitespace-pre-wrap">{item.body}</div>
            {item.linkUrl && (
              <div>
                <a href={item.linkUrl} target="_blank" rel="noopener noreferrer" className={buttonClasses({ variant: 'secondary' })}>
                  <ExternalLink size={16} aria-hidden="true" />
                  Abrir enlace
                </a>
              </div>
            )}
          </article>

          {canManage && (
            <div className="flex flex-col gap-4">
              <SideCard title="Acciones">
                <div className="flex flex-col gap-2">
                  <Link to={`/comunicados/${item.id}/editar`} state={{ from: back }} className={buttonClasses({ variant: 'secondary', block: true })}>
                    <Pencil size={16} aria-hidden="true" />
                    Editar
                  </Link>
                  <Button variant="secondary" block loading={busy} onClick={() => void toggleActive()}>
                    {item.isActive ? <Archive size={16} aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
                    {item.isActive ? 'Retirar' : 'Volver a publicar'}
                  </Button>
                  <Button variant="danger-outline" block disabled={busy} onClick={() => void remove()}>
                    <Trash2 size={16} aria-hidden="true" />
                    Eliminar
                  </Button>
                </div>
              </SideCard>
              <SideCard title="Publicación">
                <dl className="flex flex-col gap-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Estado</dt>
                    <dd className="font-semibold">{VISIBILITY_META[visibility].label}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Visible hasta</dt>
                    <dd className="font-semibold">{item.visibleUntil ? formatDate(item.visibleUntil) : 'Sin fecha de fin'}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-muted">Última modificación</dt>
                    <dd className="text-right">{formatMoment(item.updatedAt)}</dd>
                  </div>
                </dl>
              </SideCard>
            </div>
          )}
        </div>
      )}
    </Page>
  )
}
