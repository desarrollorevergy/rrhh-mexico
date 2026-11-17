import type { ReactNode } from 'react'
import { formatDate } from '../shared/format.ts'
import { ListRow, ProgressSteps } from '../shared/requests.tsx'
import { positionsLabel, STAGE_LABELS, STAGE_STYLES, type Hiring, type HiringStage } from './api.ts'

// Piezas de Contratación. Las comunes a todas las solicitudes están en ../shared/requests.tsx.

export const PAGE = 'mx-auto flex max-w-5xl flex-col gap-3 px-3 py-4 text-text min-[700px]:px-6'

export function PageTitle({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="text-[13px] font-bold text-accent">CONTRATACIÓN</p>
        <h1 className="text-2xl font-bold">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
      </div>
      {children}
    </div>
  )
}

export function StageBadge({ stage }: { stage: HiringStage }) {
  return (
    <span className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STAGE_STYLES[stage]}`}>
      {STAGE_LABELS[stage]}
    </span>
  )
}

/** Fila de una lista de vacantes: abre su detalle. */
export function HiringRow({ item, showRequester = false }: { item: Hiring; showRequester?: boolean }) {
  return (
    <ListRow
      to={`/contratacion/${item.id}`}
      title={`${item.jobTitle} · ${positionsLabel(item.positions)}`}
      subtitle={[
        item.folio,
        item.departmentName,
        `ingreso ${formatDate(item.startDate)}`,
        showRequester ? `pidió ${item.requestedByName}` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      right={<StageBadge stage={item.stage} />}
    >
      <ProgressSteps progress={item.progress} />
    </ListRow>
  )
}
