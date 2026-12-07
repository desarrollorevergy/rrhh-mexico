import { useEffect, useMemo, useState } from 'react'
import {
  addDaysKey,
  formatMinutes,
  STATUS_LABELS,
  STATUS_TONES,
  teamApi,
  weekLabel,
  weekStartKey,
  type EntryStatus,
  type TeamWeekDetail as Detail,
  type TeamWeekSummary,
} from '../api.ts'
import { TeamWeekDetail } from './TeamWeekDetail.tsx'
import {
  Alert,
  Badge,
  Button,
  type Column,
  DataTable,
  FilterSelect,
  Page,
  PageHeader,
  SearchBox,
  Toolbar,
} from '../../../ui/index.ts'

const ALL = 'all'

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Ha ocurrido un error'
}

/** Hoy como AAAA-MM-DD, en la fecha local del dispositivo. */
function todayKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

// Supervisión: consolidado semanal del equipo. Por defecto, lo pendiente de la última semana cerrada.
export default function TeamPage() {
  const currentWeek = weekStartKey(todayKey())
  const lastClosedWeek = addDaysKey(currentWeek, -7)

  const [rows, setRows] = useState<TeamWeekSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState(lastClosedWeek)
  const [status, setStatus] = useState<EntryStatus | typeof ALL>('pending')
  const [detail, setDetail] = useState<Detail | null>(null)
  const [opening, setOpening] = useState(false)

  useEffect(() => {
    let cancelled = false
    teamApi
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
    const set = new Set([currentWeek, lastClosedWeek, ...(rows ?? []).map((row) => row.weekStart)])
    return [...set].sort().reverse()
  }, [rows, currentWeek, lastClosedWeek])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    return (rows ?? []).filter(
      (row) =>
        (period === ALL || row.weekStart === period) &&
        (status === ALL || row.status === status) &&
        (!term || `${row.employeeName} ${row.departmentName ?? ''} ${row.projects.join(' ')}`.toLowerCase().includes(term)),
    )
  }, [rows, search, period, status])

  const pendingCount = (rows ?? []).filter((row) => row.status === 'pending').length
  const correctedCount = (rows ?? []).filter((row) => row.corrected).length
  const filtered = search !== '' || period !== lastClosedWeek || status !== 'pending'
  const showPeriod = period === ALL

  const open = async (row: TeamWeekSummary) => {
    setOpening(true)
    setError(null)
    try {
      setDetail(await teamApi.week(row.employeeId, row.weekStart))
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setOpening(false)
    }
  }

  if (detail) {
    // Tras decidir, la siguiente semana pendiente (con los mismos período y búsqueda), para seguir sin volver a la lista.
    const term = search.trim().toLowerCase()
    const next =
      detail.status === 'pending'
        ? undefined
        : (rows ?? [])
            .filter(
              (row) =>
                row.status === 'pending' &&
                !(row.employeeId === detail.employeeId && row.weekStart === detail.weekStart) &&
                (period === ALL || row.weekStart === period) &&
                (!term || `${row.employeeName} ${row.departmentName ?? ''} ${row.projects.join(' ')}`.toLowerCase().includes(term)),
            )
            .sort((a, b) => a.employeeName.localeCompare(b.employeeName) || a.weekStart.localeCompare(b.weekStart))[0]
    return (
      <TeamWeekDetail
        key={`${detail.employeeId}:${detail.weekStart}`}
        week={detail}
        next={next && { label: `${next.employeeName} · ${weekLabel(next.weekStart)}`, open: () => void open(next) }}
        onBack={() => setDetail(null)}
        onChange={(updated) => {
          setDetail(updated)
          // El consolidado se actualiza con el nuevo estado de esa semana.
          teamApi.summary().then(setRows, () => undefined)
        }}
      />
    )
  }

  const columns: Column<TeamWeekSummary>[] = [
    ...(showPeriod
      ? [{ key: 'period', header: 'Período', sortValue: (row: TeamWeekSummary) => row.weekStart, className: 'whitespace-nowrap text-muted', cell: (row: TeamWeekSummary) => weekLabel(row.weekStart) }]
      : []),
    {
      key: 'employee',
      header: 'Empleado',
      sortValue: (row) => row.employeeName,
      cell: (row) => (
        <>
          <button
            type="button"
            disabled={opening}
            onClick={() => void open(row)}
            className="cursor-pointer text-left font-semibold text-text hover:underline focus-visible:outline-2 focus-visible:outline-accent"
            aria-label={`Revisar la semana de ${row.employeeName}`}
          >
            {row.employeeName}
          </button>
          {/* Con un estado filtrado no hay columna Estado: lo que la distingue es si fue corregida. */}
          {status !== ALL && row.corrected && (
            <Badge tone={STATUS_TONES[row.status]} className="ml-2">
              Corregida
            </Badge>
          )}
          {row.departmentName && <div className="text-xs text-muted">{row.departmentName}</div>}
        </>
      ),
    },
    { key: 'projects', header: 'Analítica', hideBelow: 'lg', cell: (row) => <span className="text-muted">{row.projects.join(', ')}</span> },
    { key: 'normal', header: 'H. Normal', align: 'right', sortValue: (row) => row.totals.normal, cell: (row) => formatMinutes(row.totals.normal) },
    { key: 'extra', header: 'H. Extra', align: 'right', sortValue: (row) => row.totals.extra, cell: (row) => formatMinutes(row.totals.extra) },
    { key: 'sunday', header: 'H. Domingo', align: 'right', sortValue: (row) => row.totals.sunday, cell: (row) => formatMinutes(row.totals.sunday) },
    { key: 'holiday', header: 'Festivo', align: 'right', sortValue: (row) => row.totals.holiday, cell: (row) => formatMinutes(row.totals.holiday) },
    { key: 'perDiems', header: 'Dietas', align: 'center', sortValue: (row) => row.totals.perDiems, cell: (row) => <span className="tabular-nums">{row.totals.perDiems}</span> },
    // Con un estado elegido en el filtro, la columna diría lo mismo en todas las filas.
    ...(status === ALL
      ? [
          {
            key: 'status',
            header: 'Estado',
            align: 'center',
            sortValue: (row) => (row.corrected ? 'Corregida' : STATUS_LABELS[row.status]),
            cell: (row) => <Badge tone={STATUS_TONES[row.status]}>{row.corrected ? 'Corregida' : STATUS_LABELS[row.status]}</Badge>,
          } satisfies Column<TeamWeekSummary>,
        ]
      : []),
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
        title="Consolidado semanal"
        subtitle={`${pendingCount} ${pendingCount === 1 ? 'semana pendiente' : 'semanas pendientes'}${correctedCount > 0 ? ` · ${correctedCount} corregida(s) por el colaborador` : ''}`}
      />

      <Toolbar>
        <SearchBox label="Buscar" placeholder="Buscar por empleado, departamento o analítica" value={search} onChange={setSearch} />
        <FilterSelect
          label="Período"
          value={period}
          onChange={setPeriod}
          options={[
            { value: ALL, label: 'Todas las semanas' },
            ...periods.map((weekStart) => ({ value: weekStart, label: `${weekLabel(weekStart)}${weekStart === currentWeek ? ' (actual)' : ''}` })),
          ]}
        />
        <FilterSelect
          label="Estado"
          value={status}
          onChange={setStatus}
          options={[
            { value: ALL, label: 'Todos los estados' },
            { value: 'pending', label: 'Pendientes' },
            { value: 'approved', label: 'Aprobados' },
            { value: 'rejected', label: 'Rechazados' },
          ]}
        />
        {filtered && (
          <Button
            variant="ghost"
            onClick={() => {
              setSearch('')
              setPeriod(lastClosedWeek)
              setStatus('pending')
            }}
          >
            Restablecer filtros
          </Button>
        )}
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}

      <DataTable
        caption="Consolidado semanal del equipo"
        rows={rows === null && !error ? null : visible}
        rowKey={(row) => `${row.employeeId}:${row.weekStart}`}
        columns={columns}
        initialSort={{ key: 'employee', direction: 'asc' }}
        onRowClick={(row) => void open(row)}
        empty="No hay semanas para los filtros seleccionados."
        countLabel={['semana', 'semanas']}
      />
    </Page>
  )
}
