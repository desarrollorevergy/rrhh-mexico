import { Mail, Phone } from 'lucide-react'
import { useMemo, useState } from 'react'
import { apiPut } from '../../api/client.ts'
import { Avatar, ComboBox, Dialog, Field, type ComboBoxOption } from '../../ui/index.ts'
import { chainOf, descendantsOf, type OrgIndex, type OrgPerson } from './tree.ts'

/**
 * Ficha de una persona en el organigrama: contacto de empresa, cadena de responsabilidad y personas a
 * cargo. RRHH puede cambiar su responsable (lo mismo que en la Ficha de Empleado).
 */
export function PersonDialog({
  person,
  index,
  canManage,
  onSelect,
  onSaved,
  onClose,
}: {
  person: OrgPerson
  index: OrgIndex
  canManage: boolean
  /** Ir a otra persona del organigrama. */
  onSelect: (id: number) => void
  onSaved: (people: OrgPerson[]) => void
  onClose: () => void
}) {
  const [supervisorId, setSupervisorId] = useState<number | null>(person.supervisorId)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const chain = useMemo(() => chainOf(index, person.id), [index, person.id])
  const reports = index.reportsOf.get(person.id) ?? []
  const below = useMemo(() => descendantsOf(index, person.id), [index, person.id])

  // No puede depender de sí misma ni de alguien que está por debajo.
  const options = useMemo<ComboBoxOption<number>[]>(
    () =>
      [...index.byId.values()]
        .filter((candidate) => candidate.id !== person.id && !below.has(candidate.id))
        .map((candidate) => ({ id: candidate.id, label: candidate.fullName, description: [candidate.jobTitle, candidate.department].filter(Boolean).join(' · ') })),
    [index, person.id, below],
  )

  const changed = supervisorId !== person.supervisorId

  const save = async () => {
    setBusy(true)
    setError(null)
    try {
      onSaved(await apiPut<OrgPerson[]>(`/api/org-chart/${person.id}/supervisor`, { supervisorId }))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar')
      setBusy(false)
    }
  }

  return (
    <Dialog
      title={person.fullName}
      description={[person.jobTitle, person.department].filter(Boolean).join(' · ') || undefined}
      confirmLabel={canManage ? 'Guardar responsable' : undefined}
      confirmDisabled={!changed}
      busy={busy}
      error={error}
      onConfirm={canManage ? () => void save() : undefined}
      onClose={onClose}
    >
      <div className="flex flex-col gap-5">
        {(person.email || person.workPhone) && (
          <div className="flex flex-col gap-1 text-sm">
            {person.email && (
              <a href={`mailto:${person.email}`} className="flex min-w-0 items-center gap-2 text-accent hover:underline">
                <Mail size={15} aria-hidden="true" className="shrink-0" />
                <span className="truncate">{person.email}</span>
              </a>
            )}
            {person.workPhone && (
              <a href={`tel:${person.workPhone.replace(/\s+/g, '')}`} className="flex items-center gap-2 text-accent hover:underline">
                <Phone size={15} aria-hidden="true" className="shrink-0" />
                {person.workPhone}
              </a>
            )}
          </div>
        )}

        <section aria-labelledby="org-chain" className="flex flex-col gap-2">
          <h3 id="org-chain" className="text-overline text-muted uppercase">
            Cadena de responsabilidad
          </h3>
          {chain.length === 0 ? (
            <p className="text-sm text-secondary">No tiene responsable asignado.</p>
          ) : (
            <ol className="flex flex-col">
              {[...chain, person].map((link, position) => {
                const self = link.id === person.id
                return (
                  <li key={link.id} className="relative flex gap-3 pb-2 last:pb-0">
                    {!self && <span aria-hidden="true" className="absolute top-8 bottom-0 left-4 border-l border-border-strong" />}
                    <Avatar name={link.fullName} size="xs" />
                    <span className="min-w-0 flex-1 py-0.5">
                      {self ? (
                        <span className="block truncate text-sm font-semibold text-text">{link.fullName}</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onSelect(link.id)}
                          className="block max-w-full cursor-pointer truncate text-left text-sm font-medium text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                        >
                          {link.fullName}
                        </button>
                      )}
                      <span className="block truncate text-xs text-muted">
                        {self ? 'Esta persona' : position === chain.length - 1 ? `Responsable directo · ${link.jobTitle ?? 'Sin puesto'}` : (link.jobTitle ?? 'Sin puesto')}
                      </span>
                    </span>
                  </li>
                )
              })}
            </ol>
          )}
        </section>

        <section aria-labelledby="org-reports" className="flex flex-col gap-2">
          <h3 id="org-reports" className="text-overline text-muted uppercase">
            Personas a cargo
          </h3>
          {reports.length === 0 ? (
            <p className="text-sm text-secondary">No tiene personas a cargo.</p>
          ) : (
            <>
              <p className="text-sm text-secondary">
                {reports.length === 1 ? '1 directa' : `${reports.length} directas`}
                {below.size > reports.length && ` · ${below.size} en total`}
              </p>
              <ul className="flex flex-wrap gap-1.5">
                {reports.map((report) => (
                  <li key={report.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(report.id)}
                      className="cursor-pointer rounded-full border border-border px-2.5 py-0.5 text-xs text-secondary hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      {report.fullName}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>

        {canManage && (
          <Field label="Responsable" hint="Cambiarlo cambia también quién valida su parte de horas y sus vacaciones. Déjalo vacío para quitarlo.">
            <ComboBox options={options} value={supervisorId} onChange={setSupervisorId} placeholder="Sin responsable" />
          </Field>
        )}
      </div>
    </Dialog>
  )
}
