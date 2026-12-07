import { ChevronRight, Download, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { saveFile } from '../../api/client.ts'
import { messageOf } from './ui.ts'
import { employeesApi, type EmployeeSummary } from './employees.ts'
import { Alert, Avatar, Badge, Button, buttonClasses, type Column, controlClasses, cx, DataTable } from '../../ui/index.ts'

type StatusFilter = 'active' | 'inactive' | 'all'

const STATUS_OPTIONS: { id: StatusFilter; label: string }[] = [
  { id: 'active', label: 'Activos' },
  { id: 'inactive', label: 'Bajas' },
  { id: 'all', label: 'Todos' },
]

/**
 * Columnas de la tabla de empleados. Una línea por dato (los textos largos se cortan con «…» y se leen
 * completos al pasar el ratón): así caben el doble de filas en pantalla. Puesto y departamento van juntos.
 */
const COLUMNS: Column<EmployeeSummary>[] = [
  {
    key: 'name',
    header: 'Empleado',
    sortValue: (employee) => employee.fullName,
    cell: (employee) => (
      <div className="flex max-w-80 items-center gap-3">
        <Avatar name={employee.fullName} size="xs" />
        <div className="min-w-0">
          {/* El enlace permite abrir el expediente también con el teclado. */}
          <Link
            to={`/empleados/${employee.id}`}
            title={employee.fullName}
            className="block truncate font-semibold text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
          >
            {employee.fullName}
          </Link>
          <div className="truncate text-xs text-muted">{employee.email ?? 'Sin correo de empresa'}</div>
        </div>
      </div>
    ),
  },
  {
    key: 'number',
    header: 'Núm.',
    className: 'w-32',
    sortValue: (employee) => employee.employeeNumber,
    cell: (employee) => <span className="font-mono text-xs text-secondary">{employee.employeeNumber}</span>,
  },
  {
    key: 'job',
    header: 'Puesto y departamento',
    sortValue: (employee) => employee.jobTitle,
    cell: (employee) => (
      <div className="max-w-72">
        <div title={employee.jobTitle ?? undefined} className={cx('truncate', employee.jobTitle ? 'font-medium' : 'text-muted')}>
          {employee.jobTitle ?? 'Sin puesto'}
        </div>
        <div title={employee.departmentName ?? undefined} className="truncate text-xs text-muted">
          {employee.departmentName ?? 'Sin departamento'}
        </div>
      </div>
    ),
  },
  {
    key: 'project',
    header: 'Analítica',
    hideBelow: 'lg',
    sortValue: (employee) => employee.projectCode,
    cell: (employee) =>
      employee.projectCode ? (
        <div className="max-w-60">
          <div className="font-mono text-xs">{employee.projectCode}</div>
          {employee.projectName && (
            <div title={employee.projectName} className="truncate text-xs text-muted">
              {employee.projectName}
            </div>
          )}
        </div>
      ) : (
        <span className="text-faint">—</span>
      ),
  },
  {
    key: 'status',
    header: 'Estatus',
    className: 'w-28',
    sortValue: (employee) => (employee.isActive ? 0 : 1),
    cell: (employee) => <StatusBadge isActive={employee.isActive} />,
  },
  {
    key: 'open',
    header: 'Abrir expediente',
    headerHidden: true,
    className: 'w-10 px-2 text-muted',
    cell: () => <ChevronRight size={18} aria-hidden="true" />,
  },
]

/** Móvil: fila compacta que abre el expediente. La insignia solo marca las bajas: «activo» es lo normal. */
function EmployeeCard({ employee }: { employee: EmployeeSummary }) {
  return (
    <Link
      to={`/empleados/${employee.id}`}
      className="flex items-center gap-3 px-4 py-3 hover:bg-accent-soft focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
    >
      <Avatar name={employee.fullName} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold text-text">{employee.fullName}</span>
          {!employee.isActive && <StatusBadge isActive={false} />}
        </div>
        <div className="truncate text-xs text-muted">
          <span className="font-mono">{employee.employeeNumber}</span>
          {employee.jobTitle && ` · ${employee.jobTitle}`}
        </div>
        {employee.departmentName && <div className="truncate text-xs text-muted">{employee.departmentName}</div>}
      </div>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted" />
    </Link>
  )
}

export function StatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <Badge tone={isActive ? 'success' : 'neutral'} dot>
      {isActive ? 'Activo' : 'Baja'}
    </Badge>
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

  if (loadError) return <Alert tone="danger">{loadError}</Alert>

  // Con el filtro en «Activos» o «Bajas», la columna de estatus diría lo mismo en todas las filas.
  const columns = status === 'all' ? COLUMNS : COLUMNS.filter((column) => column.key !== 'status')

  const emptyMessage =
    teamOnly && employees?.length === 0 ? 'No tienes personas a tu cargo.' : 'Sin empleados con este filtro.'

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
            className={`${controlClasses()} h-10 pl-9`}
          />
        </div>

        {/* El responsable no tiene filtro ni acciones: sin contenedor vacío que deje hueco en el móvil. */}
        {(!teamOnly || canCreate) && (
        <div className="flex flex-wrap items-center gap-2">
          {!teamOnly && (
            // Ancho fijo en el contenedor: el control trae `w-full`.
            <div className="w-40">
              <select
                aria-label="Filtrar por estatus"
                className={`${controlClasses()} h-10`}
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
            <Button
              variant="secondary"
              onClick={() => void downloadExcel()}
              loading={downloading}
              title="Descargar en Excel todos los datos de los empleados activos"
            >
              {!downloading && <Download size={16} aria-hidden="true" />} Excel
            </Button>
          )}
          {canCreate && (
            <Link to="/empleados/nuevo" className={buttonClasses()}>
              <Plus size={16} aria-hidden="true" /> Nuevo empleado
            </Link>
          )}
        </div>
        )}
      </div>

      {downloadError && <Alert tone="danger">{downloadError}</Alert>}

      <div>
        <DataTable
          caption={teamOnly ? 'Personas a tu cargo' : 'Empleados'}
          rows={employees ? visible : null}
          rowKey={(employee) => employee.id}
          columns={columns}
          initialSort={{ key: 'name', direction: 'asc' }}
          onRowClick={(employee) => void navigate(`/empleados/${employee.id}`)}
          mobileCard={(employee) => <EmployeeCard employee={employee} />}
          empty={emptyMessage}
          countLabel={['empleado', 'empleados']}
        />
      </div>
    </>
  )
}
