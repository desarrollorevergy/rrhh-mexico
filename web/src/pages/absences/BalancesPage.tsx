import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Alert,
  Button,
  type Column,
  DataTable,
  Dialog,
  Field,
  Input,
  Page,
  PageHeader,
  SearchBox,
  Select,
  Textarea,
  Toolbar,
} from '../../ui/index.ts'
import { messageOf } from '../admin/ui.ts'
import { absencesApi, formatDate, type EmployeeBalance } from './api.ts'

interface AdjustForm {
  employee: EmployeeBalance
  /** «add» suma días al saldo; «remove» los quita. */
  direction: 'add' | 'remove'
  days: string
  reason: string
}

// Saldos de vacaciones de todos los empleados, con ajuste manual. Solo RRHH.
export default function BalancesPage() {
  const [rows, setRows] = useState<EmployeeBalance[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  // ?buscar= llega desde el expediente del empleado.
  const [params] = useSearchParams()
  const [search, setSearch] = useState(() => params.get('buscar') ?? '')
  const [form, setForm] = useState<AdjustForm | null>(null)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    absencesApi
      .balances()
      .then((result) => {
        if (!cancelled) setRows(result)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setLoadError(messageOf(cause))
      })
    return () => {
      cancelled = true
    }
  }, [])

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return rows ?? []
    return (rows ?? []).filter((row) =>
      `${row.employeeName} ${row.employeeNumber} ${row.departmentName ?? ''}`.toLowerCase().includes(term),
    )
  }, [rows, search])

  const openForm = (employee: EmployeeBalance) => {
    setFormError(null)
    setForm({ employee, direction: 'add', days: '1', reason: '' })
  }

  const days = form ? Number(form.days) : 0
  const daysValid = Number.isInteger(days) && days > 0 && days <= 60

  const save = async () => {
    if (!form || !daysValid) return
    setSaving(true)
    setFormError(null)
    try {
      await absencesApi.adjust(form.employee.employeeId, form.direction === 'add' ? days : -days, form.reason)
      setRows(await absencesApi.balances())
      setForm(null)
    } catch (cause) {
      setFormError(messageOf(cause))
    } finally {
      setSaving(false)
    }
  }

  if (loadError) {
    return (
      <Page>
        <Alert tone="danger">{loadError}</Alert>
      </Page>
    )
  }
  const missingHireDate = (rows ?? []).filter((row) => !row.hireDate).length

  /** Cifra del saldo, o «—» si el empleado aún no tiene saldo (sin fecha de ingreso). */
  const amount = (row: EmployeeBalance, pick: (balance: NonNullable<EmployeeBalance['balance']>) => number, signed = false) => {
    if (!row.balance) return <span className="text-faint">—</span>
    const value = pick(row.balance)
    return `${signed && value > 0 ? '+' : ''}${value}`
  }

  const columns: Column<EmployeeBalance>[] = [
    {
      key: 'name',
      header: 'Empleado',
      sortValue: (row) => row.employeeName,
      cell: (row) => (
        <>
          <div className="font-semibold">{row.employeeName}</div>
          <div className="text-xs text-muted">
            {row.employeeNumber}
            {row.departmentName && ` · ${row.departmentName}`}
          </div>
        </>
      ),
    },
    {
      key: 'hire',
      header: 'Ingreso',
      sortValue: (row) => row.hireDate,
      cell: (row) => (row.hireDate ? formatDate(row.hireDate) : <span className="text-faint">—</span>),
    },
    {
      key: 'year',
      header: 'Año de servicio',
      sortValue: (row) => row.balance?.number,
      cell: (row) =>
        row.balance ? (
          <>
            <div>{row.balance.number}</div>
            <div className="text-xs text-muted">
              {row.balance.entitlement === 0
                ? `sin días hasta el ${formatDate(row.balance.next.date)}`
                : `de ley hasta el ${formatDate(row.balance.legalUntil)}`}
            </div>
          </>
        ) : (
          <span className="text-xs text-muted">Sin saldo: falta la fecha de ingreso</span>
        ),
    },
    { key: 'entitlement', header: 'Del año', align: 'right', sortValue: (row) => row.balance?.entitlement, cell: (row) => amount(row, (b) => b.entitlement) },
    { key: 'adjustment', header: 'Ajuste', align: 'right', sortValue: (row) => row.balance?.adjustment, cell: (row) => amount(row, (b) => b.adjustment, true) },
    { key: 'used', header: 'Usados', align: 'right', sortValue: (row) => row.balance?.used, cell: (row) => amount(row, (b) => b.used) },
    { key: 'reserved', header: 'En trámite', align: 'right', sortValue: (row) => row.balance?.reserved, cell: (row) => amount(row, (b) => b.reserved) },
    {
      key: 'available',
      header: 'Disponibles',
      align: 'right',
      sortValue: (row) => row.balance?.available,
      cell: (row) => (row.balance ? <span className="font-bold text-accent">{row.balance.available}</span> : <span className="text-faint">—</span>),
    },
    {
      key: 'actions',
      header: 'Acciones',
      headerHidden: true,
      align: 'right',
      cell: (row) =>
        row.balance && (
          <Button variant="ghost" size="sm" aria-label={`Ajustar saldo de ${row.employeeName}`} onClick={() => openForm(row)}>
            Ajustar
          </Button>
        ),
    },
  ]

  return (
    <Page width="table">
      <PageHeader
        eyebrow="VACACIONES / AUSENTISMOS"
        title="Saldos de vacaciones"
        subtitle="Saldo de cada empleado en su año de servicio en curso (de aniversario a aniversario)."
      />
      {missingHireDate > 0 && (
        <Alert tone="warning">
          {missingHireDate === 1 ? '1 empleado no tiene' : `${missingHireDate} empleados no tienen`} fecha de ingreso: regístrala en
          «Ficha de Empleado» para que tengan saldo.
        </Alert>
      )}

      <Toolbar>
        <SearchBox label="Buscar empleado" placeholder="Buscar por nombre, número o departamento" value={search} onChange={setSearch} />
      </Toolbar>

      <DataTable
        caption="Saldos de vacaciones por empleado"
        rows={rows ? visible : null}
        rowKey={(row) => row.employeeId}
        columns={columns}
        initialSort={{ key: 'name', direction: 'asc' }}
        minWidth="min-w-[860px]"
        empty="Sin empleados con esta búsqueda."
        countLabel={['empleado', 'empleados']}
      />

      {form && (
        <Dialog
          title="Ajustar saldo"
          description={`${form.employee.employeeName}: ${form.employee.balance?.available} día(s) disponibles en su año de servicio ${form.employee.balance?.number}. El ajuste solo afecta a ese año y vale hasta su siguiente aniversario, aunque los días de ley ya hayan caducado.`}
          confirmLabel="Guardar ajuste"
          busy={saving}
          confirmDisabled={!daysValid || !form.reason.trim()}
          error={formError}
          onConfirm={() => void save()}
          onClose={() => setForm(null)}
        >
          <div className="grid grid-cols-2 gap-3">
            <Field label="Ajuste">
              <Select value={form.direction} onChange={(event) => setForm({ ...form, direction: event.target.value as AdjustForm['direction'] })}>
                <option value="add">Sumar días</option>
                <option value="remove">Quitar días</option>
              </Select>
            </Field>
            <Field label="Días" required error={form.days !== '' && !daysValid ? 'Entre 1 y 60 días.' : null}>
              <Input type="number" min={1} max={60} step={1} value={form.days} onChange={(event) => setForm({ ...form, days: event.target.value })} />
            </Field>
          </div>
          <Field label="Motivo" required hint="Queda en el historial del empleado.">
            <Textarea maxLength={1000} rows={2} value={form.reason} onChange={(event) => setForm({ ...form, reason: event.target.value })} />
          </Field>

          {form.employee.adjustments.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-secondary">Ajustes anteriores de este año</h3>
              <ul className="mt-1 flex flex-col gap-1 text-xs text-muted">
                {form.employee.adjustments.map((item, index) => (
                  <li key={index}>
                    <strong className="text-text">
                      {item.days > 0 ? '+' : ''}
                      {item.days}
                    </strong>{' '}
                    · {item.reason} · {item.byName}, {new Date(item.at).toLocaleDateString('es-MX')}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Dialog>
      )}
    </Page>
  )
}
