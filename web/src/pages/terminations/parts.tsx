import type { ReactNode } from 'react'
import { Avatar } from '../admin/EmployeesTab.tsx'
import { ListRow as SharedListRow } from '../shared/requests.tsx'
import { STAGE_LABELS, STAGE_STYLES, type TerminationStage } from './api.ts'

// Piezas de Solicitudes de Baja. Las comunes a todas las solicitudes están en ../shared/requests.tsx.

export { CARD, ProgressSteps, ProgressTimeline, Row, Section } from '../shared/requests.tsx'

export const PAGE = 'mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 text-text min-[700px]:px-8'

export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[13px] font-bold text-accent">SOLICITUDES DE BAJA</p>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

export function StageBadge({ stage }: { stage: TerminationStage }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STAGE_STYLES[stage]}`}>
      {STAGE_LABELS[stage]}
    </span>
  )
}

/** Fila de una lista de bajas, con las iniciales del colaborador: abre su detalle. */
export function ListRow({ id, ...props }: { id: number; title: string; subtitle: string; right: ReactNode; children?: ReactNode }) {
  return <SharedListRow to={`/bajas/${id}`} leading={<Avatar name={props.title} />} {...props} />
}

/** Encabezado de un grupo dentro de una lista («Ya validadas», «Atendidas»). */
export function GroupTitle({ children }: { children: ReactNode }) {
  return <h2 className="mt-2 text-xs font-bold tracking-wider text-secondary uppercase">{children}</h2>
}
