import { Download } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { saveFile } from '../../../api/client.ts'
import {
  addDaysKey,
  formatMinutes,
  payrollApi,
  weekLabel,
  weekStartKey,
  type PayrollWeek,
  type TeamWeekDetail as Detail,
} from '../api.ts'
import { TeamWeekDetail } from '../team/TeamWeekDetail.tsx'
import { Alert, Button, type Column, DataTable, FilterSelect, Page, PageHeader, SearchBox, Toolbar } from '../../../ui/index.ts'

const ALL = 'all'

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Ha ocurrido un error'
}

/** Hoy como AAAA-MM-DD, en la fecha local del dispositivo. */
function todayKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

// Panel de RRHH: semanas ya aprobadas por el supervisor, listas para nómina. Solo lectura.
// Por defecto, la última semana cerrada.
export default function PayrollPage() {
  const lastClosedWeek = addDaysKey(weekStartKey(todayKey()), -7)

  const [rows, setRows] = useState<PayrollWeek[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState(lastClosedWeek)
  const [department, setDepartment] = useState(ALL)
  const [detail, setDetail] = useState<Detail | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let cancelled = false
    payrollApi
      .summary()
      .then((list) => {
        if (!cancelled) setRows(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const periods = useMemo(() => {
    const set = new Set([lastClosedWeek, ...(rows ?? []).map((row) => row.weekStart)])
    return [...set].sort().reverse()
  }, [rows, lastClosedWeek])

  const departments = useMemo(
    () => [...new Set((rows ?? []).flatMap((row) => (row.departmentName ? [row.departmentName] : [])))].sort(),
    [rows],
  )

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (rows ?? []).filter(
      (row) =>
        (period === ALL || row.weekStart === period) &&
        (department === ALL || row.departmentName === department) &&
        (!term ||
          `${row.employeeName} ${row.employeeNumber} ${row.email ?? ''} ${row.projects.join(' ')}`.toLowerCase().includes(term)),
    )
  }, [rows, search, period, department])

  const filtered = search !== '' || period !== lastClosedWeek || department !== ALL
  const showPeriod = period === ALL

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }

  const exportCsv = () =>
    run(async () => {
      // Se exporta exactamente lo que hay a la vista tras filtrar.
      const blob = await payrollApi.exportCsv(visible.map(({ employeeId, weekStart }) => ({ employeeId, weekStart })))
      const suffix = period === ALL ? todayKey() : `semana_${period}`
      saveFile(blob, `reporte_nomina_${suffix}.csv`)
    })

  if (detail) {
    return <TeamWeekDetail week={detail} readOnly backLabel="Volver al reporte de nómina" onBack={() => setDetail(null)} />
  }

  const openWeek = (row: PayrollWeek) => void run(async () => setDetail(await payrollApi.week(row.employeeId, row.weekStart)))

  const columns: Column<PayrollWeek>[] = [
    ...(showPeriod
      ? [{ key: 'period', header: 'Período', sortValue: (row: PayrollWeek) => row.weekStart, className: 'whitespace-nowrap text-muted', cell: (row: PayrollWeek) => weekLabel(row.weekStart) }]
      : []),
    {
      key: 'employee',
      header: 'Empleado',
      sortValue: (row) => row.employeeName,
      cell: (row) => (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => openWeek(row)}
            className="cursor-pointer text-left font-semibold text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={`Ver la semana de ${row.employeeName}`}
          >
            {row.employeeName}
          </button>
          <div className="font-mono text-xs text-muted">{row.employeeNumber}</div>
        </>
      ),
    },
    { key: 'department', header: 'Departamento', sortValue: (row) => row.departmentName, cell: (row) => <span className="text-muted">{row.departmentName ?? '—'}</span> },
    { key: 'projects', header: 'Analítica', hideBelow: 'xl', cell: (row) => <span className="text-muted">{row.projects.join(', ')}</span> },
    { key: 'normal', header: 'H. Normal', align: 'right', sortValue: (row) => row.totals.normal, cell: (row) => formatMinutes(row.totals.normal) },
    { key: 'extra', header: 'H. Extra', align: 'right', sortValue: (row) => row.totals.extra, cell: (row) => formatMinutes(row.totals.extra) },
    { key: 'sunday', header: 'H. Domingo', align: 'right', sortValue: (row) => row.totals.sunday, cell: (row) => formatMinutes(row.totals.sunday) },
    { key: 'holiday', header: 'Festivo', align: 'right', sortValue: (row) => row.totals.holiday, cell: (row) => formatMinutes(row.totals.holiday) },
    { key: 'perDiems', header: 'Dietas', align: 'center', sortValue: (row) => row.totals.perDiems, cell: (row) => <span className="tabular-nums">{row.totals.perDiems}</span> },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (row) => row.totals.total,
      cell: (row) => <span className="font-semibold">{formatMinutes(row.totals.total)}</span>,
    },
  ]

  return (
    <Page width="table">
      <PageHeader
        eyebrow="PARTE DE HORAS"
        title="Reporte de nómina semanal"
        subtitle="Semanas aprobadas por el supervisor, listas para nómina."
        actions={
          <Button disabled={busy || visible.length === 0} onClick={() => void exportCsv()}>
            <Download size={16} aria-hidden="true" /> Exportar CSV
          </Button>
        }
      />

      <Toolbar>
        <SearchBox label="Buscar" placeholder="Buscar por empleado, número, correo o analítica" value={search} onChange={setSearch} />
        <FilterSelect
          label="Departamento"
          value={department}
          onChange={setDepartment}
          options={[{ value: ALL, label: 'Todos los departamentos' }, ...departments.map((name) => ({ value: name, label: name }))]}
        />
        <FilterSelect
          label="Período"
          value={period}
          onChange={setPeriod}
          options={[
            { value: ALL, label: 'Todas las semanas' },
            ...periods.map((weekStart) => ({
              value: weekStart,
              label: `${weekLabel(weekStart)}${weekStart === lastClosedWeek ? ' (última cerrada)' : ''}`,
            })),
          ]}
        />
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch('')
              setPeriod(lastClosedWeek)
              setDepartment(ALL)
            }}
          >
            Restablecer filtros
          </Button>
        )}
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}

      <DataTable
        caption="Semanas aprobadas para nómina"
        rows={rows === null && !error ? null : visible}
        rowKey={(row) => `${row.employeeId}:${row.weekStart}`}
        columns={columns}
        initialSort={{ key: 'employee', direction: 'asc' }}
        onRowClick={openWeek}
        minWidth="min-w-[900px]"
        empty={
          <>
            No hay semanas aprobadas para los filtros seleccionados.
            {filtered || (rows ?? []).length === 0 ? '' : ' Prueba con «Todas las semanas».'}
          </>
        }
        countLabel={['semana', 'semanas']}
      />
    </Page>
  )
}
