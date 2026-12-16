import { ChevronsDownUp, ChevronsUpDown, Minus, Plus } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode, type RefObject } from 'react'
import { apiGet } from '../../api/client.ts'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Alert, Avatar, Button, ComboBox, cx, EmptyState, Field, ListSkeleton, Page, PageHeader, type ComboBoxOption } from '../../ui/index.ts'
import { PersonDialog } from './PersonDialog.tsx'
import { indexPeople, type OrgIndex, type OrgPerson } from './tree.ts'
import './orgchart.css'

// Organigrama de la empresa (decisión del usuario, 2026-12-15): se dibuja con el responsable de cada
// ficha activa; lo consultan todos y RRHH cambia el responsable desde la ficha de cada persona.

const ZOOM_STEPS = [0.5, 0.65, 0.8, 1, 1.15]

export default function OrgChartPage() {
  const { roles } = useAuth()
  const canManage = hasRole(roles, 'rrhh')
  const [people, setPeople] = useState<OrgPerson[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  /** Personas con su rama plegada. */
  const [folded, setFolded] = useState<Set<number>>(() => new Set())
  const [zoom, setZoom] = useState(1)
  const [highlight, setHighlight] = useState<number | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const viewport = useRef<HTMLDivElement>(null)
  /** Persona que hay que mostrar en cuanto se redibuje el árbol (tras guardar un cambio). */
  const [pendingReveal, setPendingReveal] = useState<number | null>(null)
  /** Punto que se está mirando (fracción del ancho y del alto), para conservarlo al hacer zoom. */
  const focusPoint = useRef<{ x: number; y: number } | null>(null)
  const centered = useRef(false)

  useEffect(() => {
    let cancelled = false
    apiGet<OrgPerson[]>('/api/org-chart')
      .then((list) => {
        if (!cancelled) setPeople(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudo cargar el organigrama')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const index = useMemo(() => (people ? indexPeople(people) : null), [people])

  // Al cargar, el árbol empieza centrado en horizontal (solo la primera vez).
  useEffect(() => {
    const box = viewport.current
    if (!box || !index || centered.current) return
    centered.current = true
    box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2
  }, [index])

  // Al cambiar el zoom, sigue viéndose el mismo punto.
  useLayoutEffect(() => {
    const box = viewport.current
    const point = focusPoint.current
    if (!box || !point) return
    box.scrollLeft = point.x * box.scrollWidth - box.clientWidth / 2
    box.scrollTop = point.y * box.scrollHeight - box.clientHeight / 2
    focusPoint.current = null
  }, [zoom])

  const changeZoom = (next: number) => {
    const box = viewport.current
    if (box) {
      focusPoint.current = {
        x: (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth,
        y: (box.scrollTop + box.clientHeight / 2) / box.scrollHeight,
      }
    }
    setZoom(next)
  }

  const options = useMemo<ComboBoxOption<number>[]>(
    () => (people ?? []).map((person) => ({ id: person.id, label: person.fullName, description: [person.jobTitle, person.department].filter(Boolean).join(' · ') })),
    [people],
  )

  /** Despliega la rama de la persona, la resalta y la lleva al centro de la vista. */
  const reveal = useCallback(
    (id: number) => {
      if (!index) return
      setFolded((current) => {
        const next = new Set(current)
        let boss = index.byId.get(id)?.supervisorId ?? null
        while (boss !== null && next.size > 0) {
          next.delete(boss)
          boss = index.byId.get(boss)?.supervisorId ?? null
        }
        return next
      })
      setHighlight(id)
      requestAnimationFrame(() =>
        document.getElementById(`org-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' }),
      )
    },
    [index],
  )

  useEffect(() => {
    if (pendingReveal === null || !index) return
    setPendingReveal(null)
    reveal(pendingReveal)
  }, [pendingReveal, index, reveal])

  const toggle = (id: number) =>
    setFolded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const zoomIndex = ZOOM_STEPS.indexOf(zoom)
  const managers = index ? [...index.reportsOf.keys()] : []

  return (
    <Page>
      <PageHeader
        eyebrow="ORGANIGRAMA"
        title="Organigrama"
        subtitle={
          canManage
            ? 'Estructura de responsables de Revergy. Pulsa una persona para ver su cadena de responsabilidad o cambiar su responsable.'
            : 'Estructura de responsables de Revergy. Pulsa una persona para ver su cadena de responsabilidad.'
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {people === null && !error && <ListSkeleton />}

      {index && people && (
        <>
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Buscar persona" className="w-full sm:w-80">
              <ComboBox options={options} value={highlight} onChange={(id) => (id === null ? setHighlight(null) : reveal(id))} placeholder="Nombre, puesto o departamento…" />
            </Field>
            <div className="flex items-center gap-1 sm:ml-auto">
              <Button variant="ghost" size="sm" onClick={() => setFolded(new Set())} disabled={folded.size === 0}>
                <ChevronsUpDown size={16} aria-hidden="true" />
                Desplegar todo
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setFolded(new Set(managers))} disabled={folded.size === managers.length}>
                <ChevronsDownUp size={16} aria-hidden="true" />
                Plegar todo
              </Button>
              <span className="mx-1 h-6 border-l border-border" aria-hidden="true" />
              <Button variant="secondary" size="sm" square aria-label="Alejar" title="Alejar" disabled={zoomIndex <= 0} onClick={() => changeZoom(ZOOM_STEPS[zoomIndex - 1]!)}>
                <Minus size={16} aria-hidden="true" />
              </Button>
              <button
                type="button"
                onClick={() => changeZoom(1)}
                title="Tamaño normal"
                className="min-w-12 cursor-pointer rounded-control px-1 text-center text-xs text-secondary tabular-nums hover:text-text focus-visible:outline-2 focus-visible:outline-accent"
              >
                {Math.round(zoom * 100)} %
              </button>
              <Button
                variant="secondary"
                size="sm"
                square
                aria-label="Acercar"
                title="Acercar"
                disabled={zoomIndex >= ZOOM_STEPS.length - 1}
                onClick={() => changeZoom(ZOOM_STEPS[zoomIndex + 1]!)}
              >
                <Plus size={16} aria-hidden="true" />
              </Button>
            </div>
          </div>

          {index.roots.length === 0 ? (
            <EmptyState>Aún no hay responsables asignados: el organigrama se forma con el responsable de cada ficha de empleado.</EmptyState>
          ) : (
            <PanSurface viewportRef={viewport}>
              <div className="org-chart w-max min-w-full p-6" style={{ zoom }}>
                <ul className="flex items-start justify-center gap-10">
                  {index.roots.map((root) => (
                    <li key={root.id} className="flex flex-col items-center">
                      <Branch person={root} index={index} folded={folded} highlight={highlight} onToggle={toggle} onOpen={setOpenId} />
                    </li>
                  ))}
                </ul>
              </div>
            </PanSurface>
          )}

          {index.loose.length > 0 && (
            <section aria-labelledby="org-loose" className="flex flex-col gap-2">
              <h2 id="org-loose" className="text-overline text-muted uppercase">
                Sin responsable ni personas a cargo ({index.loose.length})
              </h2>
              {canManage && <p className="-mt-1 text-xs text-muted">Pulsa una persona para asignarle un responsable y que entre en el organigrama.</p>}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-2">
                {index.loose.map((person) => (
                  <li key={person.id}>
                    <PersonCard person={person} highlighted={highlight === person.id} onOpen={setOpenId} className="w-full" />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {openId !== null && index?.byId.has(openId) && (
        <PersonDialog
          key={openId}
          person={index.byId.get(openId)!}
          index={index}
          canManage={canManage}
          onSelect={(id) => {
            setOpenId(null)
            reveal(id)
          }}
          onSaved={(list) => {
            setPeople(list)
            setPendingReveal(openId)
            setOpenId(null)
          }}
          onClose={() => setOpenId(null)}
        />
      )}
    </Page>
  )
}

/** Caja desplazable del árbol: además de las barras, se arrastra con el ratón por el fondo. */
function PanSurface({ viewportRef, children }: { viewportRef: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null)
  const [dragging, setDragging] = useState(false)

  const start = (event: PointerEvent<HTMLDivElement>) => {
    const box = viewportRef.current
    if (!box || event.pointerType !== 'mouse' || event.button !== 0 || (event.target as HTMLElement).closest('button')) return
    drag.current = { x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop }
    box.setPointerCapture(event.pointerId)
    setDragging(true)
  }
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = viewportRef.current
    if (!box || !drag.current) return
    box.scrollLeft = drag.current.left - (event.clientX - drag.current.x)
    box.scrollTop = drag.current.top - (event.clientY - drag.current.y)
  }
  const end = () => {
    drag.current = null
    setDragging(false)
  }

  return (
    <div
      ref={viewportRef}
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      className={cx(
        'max-h-[calc(100dvh-16rem)] min-h-80 overflow-auto rounded-card border border-border bg-bg select-none',
        dragging ? 'cursor-grabbing' : 'cursor-grab',
      )}
    >
      {children}
    </div>
  )
}

function Branch({
  person,
  index,
  folded,
  highlight,
  onToggle,
  onOpen,
}: {
  person: OrgPerson
  index: OrgIndex
  folded: Set<number>
  highlight: number | null
  onToggle: (id: number) => void
  onOpen: (id: number) => void
}) {
  const reports = index.reportsOf.get(person.id) ?? []
  const open = reports.length > 0 && !folded.has(person.id)
  // Con gente a cargo, rama propia; sin nadie, a la pila (si son al menos dos).
  const managers = reports.filter((report) => index.reportsOf.has(report.id))
  const leaves = reports.filter((report) => !index.reportsOf.has(report.id))
  const stacked = leaves.length >= 2

  const branch = (report: OrgPerson) => (
    <li key={report.id} className="org-branch">
      <Branch person={report} index={index} folded={folded} highlight={highlight} onToggle={onToggle} onOpen={onOpen} />
    </li>
  )

  return (
    <>
      <div className="relative">
        <PersonCard person={person} highlighted={highlight === person.id} onOpen={onOpen} />
        {reports.length > 0 && (
          <button
            type="button"
            onClick={() => onToggle(person.id)}
            aria-expanded={open}
            aria-label={open ? `Plegar el equipo de ${person.fullName}` : `Desplegar el equipo de ${person.fullName} (${reports.length})`}
            title={open ? 'Plegar equipo' : 'Desplegar equipo'}
            className={cx(
              'absolute -bottom-2.5 left-1/2 z-10 flex h-5 min-w-7 -translate-x-1/2 cursor-pointer items-center justify-center gap-0.5 rounded-full border px-1.5 text-[0.6875rem] font-semibold tabular-nums focus-visible:outline-2 focus-visible:outline-accent',
              open ? 'border-border-strong bg-surface text-secondary hover:text-text' : 'border-accent bg-accent text-on-primary',
            )}
          >
            {open ? <Minus size={12} aria-hidden="true" /> : <Plus size={12} aria-hidden="true" />}
            {reports.length}
          </button>
        )}
      </div>
      {open && (
        <ul className="org-children">
          {managers.map(branch)}
          {stacked ? (
            <li className="org-branch">
              <ul className={cx('org-stack', leaves.length === 1 && 'grid-cols-1')}>
                {leaves.map((leaf) => (
                  <li key={leaf.id}>
                    <PersonCard person={leaf} highlighted={highlight === leaf.id} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
            </li>
          ) : (
            leaves.map(branch)
          )}
        </ul>
      )}
    </>
  )
}

function PersonCard({
  person,
  highlighted,
  onOpen,
  className,
}: {
  person: OrgPerson
  highlighted: boolean
  onOpen: (id: number) => void
  className?: string
}) {
  const detail = [person.jobTitle, person.department].filter(Boolean).join(' · ')
  return (
    <button
      type="button"
      id={`org-${person.id}`}
      onClick={() => onOpen(person.id)}
      title={detail ? `${person.fullName}\n${detail}` : person.fullName}
      className={cx(
        'relative flex h-16 w-56 cursor-pointer items-center gap-2.5 rounded-card border bg-surface px-3 text-left shadow-sm transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent',
        highlighted ? 'border-accent ring-2 ring-accent' : 'border-border',
        className,
      )}
    >
      <Avatar name={person.fullName} size="xs" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold text-text">{person.fullName}</span>
        <span className="block truncate text-xs text-secondary">{person.jobTitle ?? 'Sin puesto'}</span>
        {person.department && <span className="block truncate text-[0.6875rem] text-muted">{person.department}</span>}
      </span>
    </button>
  )
}
