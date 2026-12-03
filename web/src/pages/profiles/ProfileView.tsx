import { Briefcase, Pencil, Power, RotateCcw, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { BUTTON_SECONDARY } from '../admin/ui.ts'
import { formatMoment } from '../shared/format.ts'
import { CARD, Row, Section, TextSection } from '../shared/requests.tsx'
import type { JobProfileDetail } from './api.ts'

export function ProfileStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        isActive ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'
      }`}
    >
      {isActive ? 'Activo' : 'Inactivo'}
    </span>
  )
}

interface ProfileViewProps {
  profile: JobProfileDetail
  canManage?: boolean
  busy?: boolean
  onDeleteOrDeactivate?: () => void
  onReactivate?: () => void
}

/** Ficha descriptiva completa del puesto, en sus 6 secciones. Reutilizada en el detalle y en «Mi perfil». */
export function ProfileView({
  profile,
  canManage = false,
  busy = false,
  onDeleteOrDeactivate,
  onReactivate,
}: ProfileViewProps) {
  return (
    <div className="flex flex-col gap-4">
      <header className={`${CARD} flex flex-wrap items-center gap-4 p-5`}>
        <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
          <Briefcase size={26} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-xl font-bold">{profile.title}</span>
            <ProfileStatusBadge isActive={profile.isActive} />
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {[profile.departmentName, profile.area, profile.hierarchyLevel].filter(Boolean).join('  ·  ')}
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/perfiles/${profile.id}/editar`} className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}>
              <Pencil size={16} aria-hidden="true" /> Editar
            </Link>
            {!profile.isActive && onReactivate && (
              <button type="button" disabled={busy} onClick={onReactivate} className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}>
                <RotateCcw size={16} aria-hidden="true" /> Reactivar
              </button>
            )}
            {profile.isActive && onDeleteOrDeactivate && (
              <button type="button" disabled={busy} onClick={onDeleteOrDeactivate} className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}>
                {profile.inUse ? <Power size={16} aria-hidden="true" /> : <Trash2 size={16} aria-hidden="true" />}
                {profile.inUse ? 'Desactivar' : 'Eliminar'}
              </button>
            )}
          </div>
        )}
      </header>

      <div className={`${CARD} grid grid-cols-1 gap-x-10 gap-y-7 p-6 min-[800px]:grid-cols-2`}>
        <Section title="1. Identificación">
          <Row label="Nombre del puesto" value={profile.title} />
          <Row label="Departamento" value={profile.departmentName} />
          <Row label="Área" value={profile.area} />
          <Row label="Reporta a" value={profile.reportsTo} />
          <Row label="Nivel jerárquico" value={profile.hierarchyLevel} />
          {canManage && <Row label="Colaboradores activos" value={profile.employeesCount} />}
        </Section>

        <Section title="6. Condiciones de trabajo">
          <Row label="Horario" value={profile.workSchedule} />
          <Row label="Ubicación" value={profile.location} />
          <Row label="Viajes requeridos" value={profile.travelRequired} />
          <Row label="Actualizado" value={formatMoment(profile.updatedAt)} />
        </Section>

        <div className="flex flex-col gap-7 min-[800px]:col-span-2">
          <TextSection title="2. Objetivo del puesto" text={profile.objective} />
          <TextSection title="3. Funciones principales" text={profile.mainFunctions} />
        </div>

        <div className="flex flex-col gap-6 min-[800px]:col-span-2">
          <h2 className="border-b border-border pb-2 text-xs font-bold tracking-wider text-secondary uppercase">4. Requisitos</h2>
          <div className="grid grid-cols-1 gap-6 min-[800px]:grid-cols-2">
            <div>
              <p className="text-xs font-semibold text-muted">Escolaridad requerida</p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{profile.education}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted">Experiencia requerida</p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{profile.experience}</p>
            </div>
            <div className="min-[800px]:col-span-2">
              <p className="text-xs font-semibold text-muted">Conocimientos técnicos</p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{profile.technicalKnowledge}</p>
            </div>
            <div>
              <p className="text-xs font-semibold text-muted">Idiomas requeridos</p>
              <p className={`mt-1 text-sm whitespace-pre-wrap ${profile.languages ? '' : 'text-faint'}`}>{profile.languages ?? '—'}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-7 min-[800px]:col-span-2">
          <TextSection title="5. Competencias" text={profile.competencies ?? '—'} />
          {profile.occupationalRisks && <TextSection title="Posibles riesgos laborales" text={profile.occupationalRisks} />}
        </div>
      </div>
    </div>
  )
}
