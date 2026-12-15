import { Megaphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { announcementsApi, type Announcement } from '../announcements/api.ts'
import { AnnouncementRow } from '../announcements/parts.tsx'
import { CARD, cx, Skeleton } from '../../ui/index.ts'
import { SummaryHeader } from './CalendarSummary.tsx'

/** Comunicados que caben en el inicio; el resto, en /comunicados. */
const HOME_COUNT = 4

/** Inicio: los comunicados vigentes más importantes (fijados primero, luego lo más reciente), en filas. */
export function AnnouncementsSummary({ titleClass }: { titleClass: string }) {
  const [items, setItems] = useState<Announcement[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    announcementsApi
      .list()
      .then((list) => {
        if (!cancelled) setItems(list)
      })
      .catch(() => {
        if (!cancelled) {
          setItems([])
          setFailed(true)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const shown = (items ?? []).slice(0, HOME_COUNT)

  return (
    <section aria-labelledby="announcements-title" className="flex flex-col gap-3">
      <SummaryHeader id="announcements-title" title="Comunicados" titleClass={titleClass} to="/comunicados" link="Ver todos" />
      <div className={cx(CARD, 'p-1.5')}>
        {items === null ? (
          <div className="flex flex-col gap-3 p-2" aria-busy="true">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-9" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <p className="flex items-center gap-3 px-3 py-3 text-sm text-muted">
            <Megaphone size={18} aria-hidden="true" className="shrink-0" />
            {failed ? 'No se pudieron cargar los comunicados.' : 'No hay comunicados por ahora.'}
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-border">
            {shown.map((item) => (
              <li key={item.id}>
                <AnnouncementRow item={item} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
