import { useEffect, useState } from 'react'
import { usePageLabel } from '../../navigation/pageLabel.ts'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { messageOf } from '../admin/ui.ts'
import { profilesApi, type JobProfileDetail, type JobProfileInput } from './api.ts'
import { ProfileView } from './ProfileView.tsx'
import { Alert, DetailSkeleton, PageHeader, useConfirm } from '../../ui/index.ts'

function toInput(profile: JobProfileDetail, isActive: boolean): JobProfileInput {
  return {
    title: profile.title,
    departmentId: profile.departmentId,
    area: profile.area ?? '',
    reportsTo: profile.reportsTo ?? '',
    hierarchyLevel: profile.hierarchyLevel ?? '',
    objective: profile.objective,
    mainFunctions: profile.mainFunctions,
    education: profile.education,
    experience: profile.experience,
    technicalKnowledge: profile.technicalKnowledge,
    languages: profile.languages ?? '',
    competencies: profile.competencies ?? '',
    workSchedule: profile.workSchedule ?? '',
    location: profile.location ?? '',
    travelRequired: profile.travelRequired ?? '',
    occupationalRisks: profile.occupationalRisks ?? '',
    isActive,
  }
}

// Detalle de un perfil de puesto: RRHH lo edita, desactiva o elimina; los demás lo ven en solo lectura.
export default function ProfileDetailPage() {
  const [confirm, confirmDialog] = useConfirm()
  const id = Number(useParams().id)
  const location = useLocation()
  const navigate = useNavigate()
  const { roles } = useAuth()
  const isHr = hasRole(roles, 'rrhh')
  const back = (location.state as { from?: string } | null)?.from ?? '/perfiles/catalogo'

  const [profile, setProfile] = useState<JobProfileDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    profilesApi
      .get(id)
      .then((item) => {
        if (!cancelled) setProfile(item)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const removeOrDeactivate = async () => {
    if (!profile) return
    const ok = await confirm(
      profile.inUse
        ? {
            title: `¿Desactivar «${profile.title}»?`,
            description: 'Tiene colaboradores o vacantes vinculadas: se desactivará sin borrar el historial y dejará de ofrecerse en nuevas vacantes.',
            confirmLabel: 'Desactivar perfil',
          }
        : {
            title: `¿Eliminar el perfil «${profile.title}»?`,
            description: 'Se borra definitivamente del catálogo. No se puede deshacer.',
            confirmLabel: 'Eliminar perfil',
            tone: 'danger',
          },
    )
    if (!ok) return

    setBusy(true)
    setActionError(null)
    try {
      const result = await profilesApi.remove(profile.id)
      if (result.outcome === 'deleted') {
        void navigate('/perfiles/catalogo', { replace: true })
        return
      }
      setProfile(result.profile)
    } catch (cause) {
      setActionError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const reactivate = async () => {
    if (!profile) return
    setBusy(true)
    setActionError(null)
    try {
      setProfile(await profilesApi.update(profile.id, toInput(profile, true)))
    } catch (cause) {
      setActionError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  usePageLabel(profile?.title)

  return (
    <div className="mx-auto flex max-w-wide flex-col gap-4 px-4 py-6 text-text min-[700px]:px-8">
      {confirmDialog}
      <PageHeader eyebrow="PERFILES DE PUESTO" title="Ficha descriptiva del puesto" back={back} />

      {error && <Alert tone="danger">{error}</Alert>}
      {actionError && <Alert tone="danger">{actionError}</Alert>}
      {!profile && !error && <DetailSkeleton />}

      {profile && (
        <ProfileView
          profile={profile}
          canManage={isHr}
          busy={busy}
          onDeleteOrDeactivate={() => void removeOrDeactivate()}
          onReactivate={() => void reactivate()}
        />
      )}
    </div>
  )
}
