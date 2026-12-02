import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { ERROR_BOX, messageOf } from '../admin/ui.ts'
import { profilesApi, type JobProfileDetail, type JobProfileInput } from './api.ts'
import { ProfileView } from './ProfileView.tsx'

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
  const id = Number(useParams().id)
  const location = useLocation()
  const navigate = useNavigate()
  const { roles } = useAuth()
  const isHr = hasRole(roles, 'rrhh')
  const back = (location.state as { from?: string } | null)?.from ?? '/perfiles'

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
    const question = profile.inUse
      ? `Este perfil ya tiene colaboradores o vacantes vinculadas, por lo que se desactivará sin borrar el historial. ¿Desactivar «${profile.title}»?`
      : `¿Eliminar definitivamente el perfil «${profile.title}»?`
    if (!window.confirm(question)) return

    setBusy(true)
    setActionError(null)
    try {
      const result = await profilesApi.remove(profile.id)
      if (result.outcome === 'deleted') {
        void navigate('/perfiles', { replace: true })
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

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 text-text min-[700px]:px-8">
      <div className="flex items-center gap-3">
        <Link
          to={back}
          aria-label="Volver"
          title="Volver"
          className="rounded-lg p-2 text-secondary hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
        >
          <ArrowLeft size={20} />
        </Link>
        <div>
          <p className="text-[13px] font-bold text-accent">PERFILES DE PUESTO</p>
          <h1 className="text-xl font-bold">Ficha descriptiva del puesto</h1>
        </div>
      </div>

      {error && <p className={ERROR_BOX}>{error}</p>}
      {actionError && <p role="alert" className={ERROR_BOX}>{actionError}</p>}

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
