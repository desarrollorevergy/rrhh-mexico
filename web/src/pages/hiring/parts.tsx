import { BriefcaseBusiness } from 'lucide-react'
import { positionsLabel, STAGE_LABELS, STAGE_TONES, summaryLabel, type Hiring } from './api.ts'
import { Badge, formatDate, ListRow, ProgressSteps } from '../../ui/index.ts'

// Piezas de Contratación. Las comunes a todas las solicitudes (lista, seguimiento, detalle) están en ../../ui.
// y los componentes visuales en ../../ui.

/** Fila de una lista de vacantes: abre su detalle. En las autorizadas, cómo van los candidatos. */
export function HiringRow({
  item,
  showRequester = false,
  hideStage = false,
}: {
  item: Hiring
  showRequester?: boolean
  /** En una lista de un solo estado (vacantes abiertas) la etiqueta diría lo mismo en todas las filas. */
  hideStage?: boolean
}) {
  return (
    <ListRow
      to={`/contratacion/${item.id}`}
      leading={
        <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
          <BriefcaseBusiness size={18} />
        </span>
      }
      title={`${item.jobTitle} · ${positionsLabel(item.positions)}`}
      subtitle={[
        item.folio,
        item.departmentName,
        `ingreso ${formatDate(item.startDate)}`,
        showRequester ? `pidió ${item.requestedByName}` : null,
      ]
        .filter(Boolean)
        .join(' · ')}
      right={hideStage ? undefined : <Badge tone={STAGE_TONES[item.stage]}>{STAGE_LABELS[item.stage]}</Badge>}
    >
      {item.stage === 'authorized' || item.stage === 'filled' ? (
        <p className="text-xs font-medium text-muted">{summaryLabel(item.candidateSummary, item.positions)}</p>
      ) : (
        <ProgressSteps progress={item.progress} />
      )}
    </ListRow>
  )
}
