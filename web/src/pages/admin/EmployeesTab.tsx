import { ChevronRight, Download, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { saveFile } from '../../api/client.ts'
import { BUTTON_PRIMARY, BUTTON_SECONDARY, ERROR_BOX, INPUT, messageOf } from './ui.ts'
import { employeesApi, initialsOf, type EmployeeSummary } from './employees.ts'

type StatusFilter = 'active' | 'inactive' | 'all'

const STATUS_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: 'active', label: 'Activos' },
  { id: 'inactive', label: 'Bajas' },
  { id: 'all', label: 'Todos' },
]

export function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
        isActive ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'
      }`}
    >
      <span className={`size-1.5 rounded-full ${isActive ? 'bg-green-600' : 'bg-gray-500'}`} aria-hidden="true" />
      {isActive ? 'Activo' : 'Baja'}
    </span>
  )
}

/** Avatar con las iniciales; hará de fotografía hasta que se puedan subir archivos. */
export function Avatar({ name, size = 'size-9 text-xs' }: { name: string; size?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`bg-brand-gradient flex shrink-0 items-center justify-center rounded-full font-bold text-white ${size}`}
    >
      {initialsOf(name)}
    </span>
  )
}

// Vista global de empleados: pocos datos, los más importantes. Cada renglón abre el expediente.
// `canCreate`: solo RRHH da de alta. `teamOnly`: el responsable ve solo su equipo directo activo.
export function EmployeesTab({ canCreate, teamOnly }: { canCreate: boolean; teamOnly: boolean }) {
  const navigate = useNavigate()
  const [employees, setEmployees] = useState<EmployeeSummary[] | null>(null)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<StatusFilter>('active')
  const [loadError, setLoadError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const [downloadError, setDownloadError] = useState<string | null>(null)

  async function downloadExcel() {
    setDownloading(true)
    setDownloadError(null)
    try {
      const today = new Date().toLocaleDateString('en-CA')
      saveFile(await employeesApi.exportActive(), `empleados_activos_${today}.xlsx`)
    } catch (cause) {
      setDownloadError(messageOf(cause))
    } finally {
      setDownloading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    employeesApi
      .list()
      .then((list) => {
        if (!cancelled) setEmployees(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const counts = useMemo(() => {
    const list = employees ?? []
    const active = list.filter((employee) => employee.isActive).length
    return { active, inactive: list.length - active, all: list.length }
  }, [employees])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (employees ?? []).filter((employee) => {
      if (status === 'active' && !employee.isActive) return false
      if (status === 'inactive' && employee.isActive) return false
      if (!term) return true
      return [
        employee.fullName,
        employee.email ?? '',
        employee.employeeNumber,
        employee.jobTitle ?? '',
        employee.departmentName ?? '',
        employee.projectCode ?? '',
        employee.projectName ?? '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(term)
    })
  }, [employees, search, status])

  if (loadError) return <p className={ERROR_BOX}>{loadError}</p>
  if (!employees) return null

  const emptyMessage =
    teamOnly && employees.length === 0 ? 'No tienes personas a tu cargo.' : 'Sin empleados con este filtro.'

  return (
    <>
      {/* Barra de herramientas: búsqueda a la izquierda; estatus y acciones de RRHH a la derecha. */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search
            size={16}
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-faint"
          />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por nombre, número, puesto, departamento o analítica"
            aria-label="Buscar empleado"
            className={`${INPUT} pl-9`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!teamOnly && (
            // Ancho fijo en el contenedor: INPUT trae `w-full`.
            <div className="w-40">
              <select
                aria-label="Filtrar por estatus"
                className={INPUT}
                value={status}
                onChange={(event) => setStatus(event.target.value as StatusFilter)}
              >
                {STATUS_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label} ({counts[option.id]})
                  </option>
                ))}
              </select>
            </div>
          )}
          {canCreate && (
            // Lleva datos sensibles: solo RRHH (la API también lo exige).
            <button
              type="button"
              onClick={() => void downloadExcel()}
              disabled={downloading}
              title="Descargar en Excel todos los datos de los empleados activos"
              className={`${BUTTON_SECONDARY} flex items-center gap-1.5`}
            >
              <Download size={16} aria-hidden="true" /> {downloading ? 'Generando…' : 'Excel'}
            </button>
          )}
          {canCreate && (
            <Link to="/empleados/nuevo" className={`${BUTTON_PRIMARY} flex items-center gap-1.5`}>
              <Plus size={16} aria-hidden="true" /> Nuevo empleado
            </Link>
          )}
        </div>
      </div>

      {downloadError && <p className={`${ERROR_BOX} mt-3`}>{downloadError}</p>}

      <p className="mt-4 mb-2 text-xs text-muted">
        {visible.length === 1 ? '1 empleado' : `${visible.length} empleados`}
      </p>

      {/* Móvil: lista compacta de tarjetas. */}
      <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface shadow-sm md:hidden">
        {visible.map((employee) => (
          <li key={employee.id}>
            <Link
              to={`/empleados/${employee.id}`}
              className="flex items-center gap-3 px-4 py-3 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent"
            >
              <Avatar name={employee.fullName} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-text">{employee.fullName}</span>
                  <StatusBadge isActive={employee.isActive} />
                </div>
                <div className="truncate text-xs text-muted">
                  <span className="font-mono">{employee.employeeNumber}</span>
                  {employee.jobTitle && ` · ${employee.jobTitle}`}
                </div>
                {employee.departmentName && <div className="truncate text-xs text-muted">{employee.departmentName}</div>}
              </div>
              <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
            </Link>
          </li>
        ))}
        {visible.length === 0 && <li className="px-4 py-8 text-center text-sm text-muted">{emptyMessage}</li>}
      </ul>

      {/* Escritorio: tabla. Puesto y departamento van juntos para dar aire a cada columna. */}
      <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface shadow-sm md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th className="px-4 py-3 font-semibold">Empleado</th>
              <th className="w-32 px-4 py-3 font-semibold">Núm.</th>
              <th className="px-4 py-3 font-semibold">Puesto y departamento</th>
              <th className="px-4 py-3 font-semibold max-lg:hidden">Analítica</th>
              <th className="w-28 px-4 py-3 font-semibold">Estatus</th>
              <th className="w-10 px-2 py-3" aria-label="Abrir" />
            </tr>
          </thead>
          <tbody>
            {visible.map((employee) => (
              <tr
                key={employee.id}
                className="cursor-pointer border-b border-border last:border-0 hover:bg-accent-soft"
                onClick={() => void navigate(`/empleados/${employee.id}`)}
              >
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <Avatar name={employee.fullName} />
                    <div className="min-w-0">
                      {/* El enlace permite abrir el expediente también con el teclado. */}
                      <Link
                        to={`/empleados/${employee.id}`}
                        className="block truncate font-semibold text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
                        onClick={(event) => event.stopPropagation()}
                      >
                        {employee.fullName}
                      </Link>
                      <div className="truncate text-xs text-muted">{employee.email ?? 'Sin correo de empresa'}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 font-mono text-xs text-secondary">{employee.employeeNumber}</td>
                <td className="px-4 py-3">
                  <div className={employee.jobTitle ? 'font-medium' : 'text-faint'}>{employee.jobTitle ?? 'Sin puesto'}</div>
                  <div className="text-xs text-muted">{employee.departmentName ?? 'Sin departamento'}</div>
                </td>
                <td className="px-4 py-3 max-lg:hidden">
                  {employee.projectCode ? (
                    <>
                      <div className="font-mono text-xs">{employee.projectCode}</div>
                      {employee.projectName && <div className="text-xs text-muted">{employee.projectName}</div>}
                    </>
                  ) : (
                    <span className="text-faint">—</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge isActive={employee.isActive} />
                </td>
                <td className="px-2 py-3 text-muted">
                  <ChevronRight size={18} aria-hidden="true" />
                </td>
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-muted">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
