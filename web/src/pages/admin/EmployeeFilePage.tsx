import { CalendarDays, EyeOff, Pencil, UserMinus } from 'lucide-react'
import { usePageLabel } from '../../navigation/pageLabel.ts'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { StatusBadge } from './EmployeesTab.tsx'
import {
  CONTRACT_TYPE_LABELS,
  employeesApi,
  formatDate,
  MARITAL_STATUS_LABELS,
  projectLabel,
  seniorityLabel,
  type EmployeeFile,
} from './employees.ts'
import { messageOf } from './ui.ts'
import { Alert, Avatar, buttonClasses, CARD, DetailRow as Row, DetailSection as Section, DetailSkeleton, Folio, PageHeader } from '../../ui/index.ts'


const date = (value: string | null) => (value ? formatDate(value) : null)

/**
 * El expediente en solo lectura. Lo usan la página de un empleado y «Mi ficha».
 * Con acceso limitado (responsable y Dirección) no hay datos sensibles que mostrar.
 */
export function EmployeeFileView({ employee, canEdit }: { employee: EmployeeFile; canEdit: boolean }) {
  const full = employee.access === 'full'
  return (
    <>
      <header className={`${CARD} flex flex-wrap items-center gap-4 p-5`}>
        <Avatar name={employee.fullName} size="lg" />
        {/* Ancho mínimo: si no cabe junto a «Editar», el botón baja a su propia línea. */}
        <div className="min-w-[12rem] flex-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Folio>{employee.employeeNumber}</Folio>
            <span className="text-xl font-bold">{employee.fullName}</span>
            <StatusBadge isActive={employee.isActive} />
          </div>
          <p className="mt-1.5 text-sm text-muted">
            {[employee.jobTitle, employee.departmentName, projectLabel(employee)].filter(Boolean).join('  ·  ') ||
              'Sin puesto ni departamento registrados'}
          </p>
        </div>
        {canEdit && (
          <Link to={`/empleados/${employee.id}/editar`} className={buttonClasses({ variant: 'secondary' })}>
            <Pencil size={16} aria-hidden="true" /> Editar
          </Link>
        )}
      </header>

      {!full && (
        <p className="mt-4 flex items-center gap-2 rounded-card border border-border bg-surface px-4 py-3 text-sm text-muted">
          <EyeOff size={16} aria-hidden="true" className="shrink-0" />
          Los datos personales sensibles (RFC, NSS, CURP, domicilio, tipo de sangre, estado civil y carta de no
          antecedentes) solo los ven Recursos Humanos y el propio empleado.
        </p>
      )}

      <div className="mt-4 grid grid-cols-1 gap-4 min-[1000px]:grid-cols-3">
        <div className={`${CARD} grid grid-cols-1 gap-x-8 gap-y-6 p-5 min-[700px]:grid-cols-2 min-[1000px]:col-span-2`}>
          <Section title="Datos laborales">
            <Row label="Puesto de trabajo" value={employee.jobTitle} />
            <Row
              label="Perfil de puesto"
              value={
                employee.jobProfileId !== null ? (
                  <Link to={`/perfiles/${employee.jobProfileId}`} className="font-semibold text-accent hover:underline">
                    {employee.jobProfileTitle ?? 'Ver perfil'}
                  </Link>
                ) : null
              }
            />
            <Row label="Departamento" value={employee.departmentName} />
            <Row label="Analítica" value={projectLabel(employee)} />
            <Row label="Supervisor" value={employee.supervisorName} />
            <Row label="Email empresa" value={employee.email} kind="email" />
            <Row label="Teléfono empresa" value={employee.workPhone} />
          </Section>

          <Section title="Contrato e IMSS">
            <Row label="Tipo de contrato" value={employee.contractType && CONTRACT_TYPE_LABELS[employee.contractType]} />
            <Row label="Inicio de contrato" value={date(employee.contractStart)} />
            <Row
              label="Fin de contrato"
              value={employee.contractType === 'indefinido' ? 'Sin fecha de fin' : date(employee.contractEnd)}
            />
            <Row label="Alta IMSS Revergy" value={date(employee.hireDate)} />
            <Row label="Antigüedad" value={employee.hireDate && seniorityLabel(employee.hireDate)} />
            <Row label="Baja IMSS" value={date(employee.imssEndDate)} />
          </Section>

          {full && (
            <Section title="Identificación">
              <Row label="RFC" value={employee.rfc} kind="mono" />
              <Row label="NSS" value={employee.nss} kind="mono" />
              <Row label="CURP" value={employee.curp} kind="mono" />
              <Row label="Carta de no antecedentes penales" value={employee.criminalRecordLetter ? 'Entregada' : 'No entregada'} />
            </Section>
          )}

          <Section title={full ? 'Datos personales' : 'Contacto personal'}>
            <Row label="Email personal" value={employee.personalEmail} kind="email" />
            <Row label="Teléfono personal" value={employee.personalPhone} />
            {full && (
              <>
                <Row label="Estado civil" value={employee.maritalStatus && MARITAL_STATUS_LABELS[employee.maritalStatus]} />
                <Row label="Tipo de sangre" value={employee.bloodType} />
                <Row label="Domicilio particular" value={employee.homeAddress} />
              </>
            )}
          </Section>
        </div>

        <div className="flex flex-col gap-4">
          <div className={`${CARD} p-5`}>
            <h2 className="text-overline text-secondary uppercase">En caso de emergencia</h2>
            <p className={`mt-3 text-base font-bold ${employee.emergencyContactName ? '' : 'text-faint'}`}>
              {employee.emergencyContactName ?? 'Sin contacto registrado'}
            </p>
            <dl className="@container mt-2 border-t border-border">
              <Row label="Teléfono" value={employee.emergencyContactPhone} />
              {full && <Row label="Tipo de sangre" value={employee.bloodType} />}
            </dl>
          </div>

          <div className={`${CARD} p-5`}>
            <Section title="Tallas">
              <Row label="Pantalón" value={employee.sizePants} />
              <Row label="Playera" value={employee.sizeTshirt} />
              <Row label="Camisa" value={employee.sizeShirt} />
              <Row label="Calzado" value={employee.sizeShoes} />
              <Row label="Rompevientos y chamarra" value={employee.sizeJacket} />
            </Section>
          </div>
        </div>
      </div>
    </>
  )
}

/** Hoy como AAAA-MM-DD en la fecha local del dispositivo. */
function todayKey(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

/**
 * Avisos y accesos del expediente para quien gestiona al empleado: contrato vencido con la ficha aún
 * activa, sus vacaciones (RRHH) y pedir su baja (RRHH o su responsable; la API comprueba el alcance).
 */
function FileNotices({ employee }: { employee: EmployeeFile }) {
  const { roles } = useAuth()
  const isHr = hasRole(roles, 'rrhh')
  const canRequestTermination = employee.isActive && hasRole(roles, 'rrhh', 'supervisor')
  const contractExpired =
    employee.isActive && employee.contractType !== 'indefinido' && employee.contractEnd !== null && employee.contractEnd < todayKey()

  return (
    <>
      {contractExpired && (
        <Alert tone="warning">
          El contrato terminó el {formatDate(employee.contractEnd!)} y la ficha sigue activa. Renueva el contrato en la ficha o solicita la baja.
        </Alert>
      )}
      {(isHr || canRequestTermination) && (
        <div className="flex flex-wrap gap-2">
          {isHr && (
            <Link to={`/vacaciones/saldos?buscar=${encodeURIComponent(employee.employeeNumber)}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              <CalendarDays size={15} aria-hidden="true" /> Saldo de vacaciones
            </Link>
          )}
          {canRequestTermination && (
            <Link to={`/bajas/nueva?colaborador=${employee.id}`} className={buttonClasses({ variant: 'secondary', size: 'sm' })}>
              <UserMinus size={15} aria-hidden="true" /> Solicitar baja
            </Link>
          )}
        </div>
      )}
    </>
  )
}

// Expediente de un empleado: RRHH lo ve completo y lo edita; el responsable y Dirección, sin
// datos sensibles. Qué se ve lo decide la API.
export default function EmployeeFilePage() {
  const id = Number(useParams().id)
  const { roles } = useAuth()
  const [loaded, setLoaded] = useState<{ id: number; employee: EmployeeFile } | null>(null)
  const [failed, setFailed] = useState<{ id: number; message: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    employeesApi
      .get(id)
      .then((employee) => {
        if (!cancelled) setLoaded({ id, employee })
      })
      .catch((cause: unknown) => {
        if (!cancelled) setFailed({ id, message: messageOf(cause) })
      })
    return () => {
      cancelled = true
    }
  }, [id])

  const employee = loaded?.id === id ? loaded.employee : null
  const error = failed?.id === id ? failed.message : null
  usePageLabel(employee?.fullName)

  return (
    <div className="mx-auto max-w-wide px-4 py-6 text-text min-[700px]:px-8">
      <PageHeader eyebrow="FICHA DE EMPLEADO" title="Expediente del empleado" back="/empleados/lista" />

      {error && <Alert tone="danger" className="mt-4">{error}</Alert>}
      {!employee && !error && <DetailSkeleton />}

      {employee && (
        <div className="mt-4 flex flex-col gap-4">
          <FileNotices employee={employee} />
          <div>
            <EmployeeFileView employee={employee} canEdit={hasRole(roles, 'rrhh')} />
          </div>
        </div>
      )}
    </div>
  )
}
