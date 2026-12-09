import { describe, expect, it } from 'vitest'
import {
  anniversary,
  checkVacationRequest,
  earliestVacationStart,
  entitlementDays,
  isWorkingDay,
  serviceYearOf,
  vacationBalance,
  workingDays,
  type BalanceInput,
} from './balance.js'

const NO_HOLIDAYS = new Set<string>()

describe('entitlementDays (tabla LFT 2023+, por años cumplidos)', () => {
  it.each([
    [1, 12],
    [2, 14],
    [3, 16],
    [4, 18],
    [5, 20],
    [6, 22],
    [10, 22],
    [11, 24],
    [15, 24],
    [16, 26],
    [20, 26],
    [21, 28],
    [25, 28],
    [26, 30],
    [30, 30],
    [31, 32],
  ])('al cumplir %i año(s): %i días', (year, days) => {
    expect(entitlementDays(year)).toBe(days)
  })

  it('no da días sin haber cumplido un año', () => {
    expect(entitlementDays(0)).toBe(0)
    expect(entitlementDays(1.5)).toBe(0)
  })
})

describe('serviceYearOf (año por aniversario)', () => {
  it('el año 1 va del ingreso a la víspera del primer aniversario', () => {
    expect(serviceYearOf('2026-03-10', '2026-03-10')).toEqual({ number: 1, start: '2026-03-10', end: '2027-03-09' })
    expect(serviceYearOf('2026-03-10', '2027-03-09')?.number).toBe(1)
  })

  it('el día del aniversario empieza el año siguiente', () => {
    expect(serviceYearOf('2026-03-10', '2027-03-10')).toEqual({ number: 2, start: '2027-03-10', end: '2028-03-09' })
    expect(serviceYearOf('2019-03-04', '2026-11-16')).toEqual({ number: 8, start: '2026-03-04', end: '2027-03-03' })
  })

  it('no hay año de servicio antes del ingreso', () => {
    expect(serviceYearOf('2026-03-10', '2026-03-09')).toBeNull()
  })

  it('quien ingresó un 29 de febrero cumple el 28 en años no bisiestos', () => {
    expect(anniversary('2024-02-29', 1)).toBe('2025-02-28')
    expect(anniversary('2024-02-29', 4)).toBe('2028-02-29')
    expect(serviceYearOf('2024-02-29', '2025-02-27')?.number).toBe(1)
    expect(serviceYearOf('2024-02-29', '2025-02-28')).toEqual({ number: 2, start: '2025-02-28', end: '2026-02-27' })
  })
})

describe('días laborables', () => {
  // 2026-11-16 es lunes.
  it('cuenta de lunes a sábado y deja fuera el domingo', () => {
    expect(workingDays('2026-11-16', '2026-11-22', NO_HOLIDAYS)).toEqual([
      '2026-11-16',
      '2026-11-17',
      '2026-11-18',
      '2026-11-19',
      '2026-11-20',
      '2026-11-21',
    ])
    expect(isWorkingDay('2026-11-21', NO_HOLIDAYS)).toBe(true)
    expect(isWorkingDay('2026-11-22', NO_HOLIDAYS)).toBe(false)
  })

  it('deja fuera los festivos', () => {
    const holidays = new Set(['2026-11-16'])
    expect(workingDays('2026-11-14', '2026-11-17', holidays)).toEqual(['2026-11-14', '2026-11-17'])
  })

  it('un rango al revés no tiene días', () => {
    expect(workingDays('2026-11-17', '2026-11-16', NO_HOLIDAYS)).toEqual([])
  })
})

describe('vacationBalance', () => {
  // Ingreso el 2025-03-10: año 1 hasta el 2026-03-09; año 2 desde el 2026-03-10, con días de ley hasta el 2026-09-09.
  const base: BalanceInput = { hireDate: '2025-03-10', usedDays: [], reservedDays: [], adjustments: [] }

  it('el primer año no da días y avisa de cuándo llegan', () => {
    expect(vacationBalance(base, '2025-03-10')).toMatchObject({
      number: 1,
      entitlement: 0,
      available: 0,
      next: { date: '2026-03-10', days: 12 },
    })
  })

  it('al cumplir el año llegan 12 días, que se usan en los 6 meses siguientes', () => {
    expect(vacationBalance(base, '2026-03-10')).toMatchObject({ number: 2, entitlement: 12, legalUntil: '2026-09-09', available: 12 })
    expect(vacationBalance(base, '2026-09-09')).toMatchObject({ available: 12 })
    expect(vacationBalance(base, '2026-09-10')).toMatchObject({ number: 2, entitlement: 12, available: 0 })
  })

  it('descuenta los días aprobados y reserva los pendientes', () => {
    const balance = vacationBalance(
      { ...base, usedDays: ['2026-06-01', '2026-06-02'], reservedDays: ['2026-08-03'] },
      '2026-07-01',
    )
    expect(balance).toMatchObject({ used: 2, reserved: 1, available: 9 })
  })

  it('el año siguiente da los días de la fila siguiente de la tabla', () => {
    expect(vacationBalance(base, '2027-03-10')).toMatchObject({ number: 3, entitlement: 14, available: 14, next: { days: 16 } })
  })

  it('el ajuste de RRHH vale todo el año de servicio, también el primero', () => {
    const input = { ...base, adjustments: [{ serviceYear: 1, days: 5 }, { serviceYear: 2, days: 3 }] }
    expect(vacationBalance(input, '2025-05-01')).toMatchObject({ number: 1, adjustment: 5, available: 5 })
    expect(vacationBalance(input, '2026-01-10')).toMatchObject({ number: 1, available: 5 })
    expect(vacationBalance(input, '2026-04-01')).toMatchObject({ number: 2, adjustment: 3, available: 15 })
    expect(vacationBalance(input, '2026-10-01')).toMatchObject({ number: 2, available: 3 })
  })

  it('un ajuste negativo resta de los días de ley', () => {
    expect(vacationBalance({ ...base, adjustments: [{ serviceYear: 2, days: -2 }] }, '2026-04-01')).toMatchObject({ available: 10 })
  })

  it('el plazo de 6 meses termina el último día del mes si el mes es más corto', () => {
    expect(vacationBalance({ ...base, hireDate: '2025-08-31' }, '2026-08-31')).toMatchObject({ legalUntil: '2027-02-27' })
  })

  it('no hay saldo antes del ingreso', () => {
    expect(vacationBalance(base, '2025-01-01')).toBeNull()
  })
})

describe('checkVacationRequest', () => {
  const base: BalanceInput = { hireDate: '2025-03-10', usedDays: [], reservedDays: [], adjustments: [] }
  const inWindow = workingDays('2026-06-15', '2026-06-20', NO_HOLIDAYS) // 6 días del año 2, dentro del plazo
  const outsideWindow = workingDays('2026-11-16', '2026-11-21', NO_HOLIDAYS) // 6 días del año 2, fuera del plazo

  it('acepta si el saldo alcanza', () => {
    const check = checkVacationRequest(base, inWindow)
    expect(check.ok).toBe(true)
    expect(check.years).toHaveLength(1)
    expect(check.years[0]).toMatchObject({ requested: 6, shortage: 0 })
  })

  it('el primer año no se pueden pedir, salvo con ajuste de RRHH', () => {
    const days = workingDays('2025-11-17', '2025-11-20', NO_HOLIDAYS) // 4 días
    expect(checkVacationRequest(base, days)).toMatchObject({ ok: false, reason: 'insufficient', years: [{ requested: 4, shortage: 4 }] })
    expect(checkVacationRequest({ ...base, adjustments: [{ serviceYear: 1, days: 4 }] }, days).ok).toBe(true)
  })

  it('rechaza si no alcanza, contando lo reservado', () => {
    const reservedDays = workingDays('2026-05-04', '2026-05-13', NO_HOLIDAYS) // 9 días
    const days = workingDays('2026-06-15', '2026-06-18', NO_HOLIDAYS) // 4 días; quedan 3
    const check = checkVacationRequest({ ...base, reservedDays }, days)
    expect(check).toMatchObject({ ok: false, reason: 'insufficient' })
    expect(check.years[0]).toMatchObject({ requested: 4, shortage: 1, outsideWindow: 0 })
  })

  it('pasado el plazo de 6 meses los días de ley ya no sirven; el ajuste sí', () => {
    expect(checkVacationRequest(base, outsideWindow).years[0]).toMatchObject({ requested: 6, shortage: 6, outsideWindow: 6 })
    const withAdjustment = checkVacationRequest({ ...base, adjustments: [{ serviceYear: 2, days: 5 }] }, outsideWindow)
    expect(withAdjustment.years[0]).toMatchObject({ shortage: 1, outsideWindow: 1 })
  })

  it('una solicitud que cruza el aniversario se carga a los dos años', () => {
    // Aniversario el miércoles 2027-03-10: lunes y martes del año 2 (ya fuera de plazo), miércoles a sábado del año 3.
    const days = workingDays('2027-03-08', '2027-03-13', NO_HOLIDAYS)
    const check = checkVacationRequest(base, days)
    expect(check.years.map((year) => [year.balance.number, year.requested, year.shortage])).toEqual([
      [2, 2, 2],
      [3, 4, 0],
    ])
  })

  it('rechaza días anteriores al ingreso, repetidos o un rango sin días laborables', () => {
    expect(checkVacationRequest(base, ['2025-03-09'])).toMatchObject({ ok: false, reason: 'before_hire' })
    expect(checkVacationRequest({ ...base, usedDays: ['2026-06-01'] }, ['2026-06-01'])).toMatchObject({
      ok: false,
      reason: 'overlap',
    })
    expect(checkVacationRequest(base, [])).toMatchObject({ ok: false, reason: 'no_days' })
  })
})

describe('antelación y mínimo de días (2026-12-09)', () => {
  it('deja 3 días laborables completos entre la solicitud y el inicio', () => {
    // 2026-11-20 es viernes: sábado, lunes y martes → desde el miércoles.
    expect(earliestVacationStart('2026-11-20', NO_HOLIDAYS)).toBe('2026-11-25')
    // Lunes: martes, miércoles y jueves → desde el viernes.
    expect(earliestVacationStart('2026-11-16', NO_HOLIDAYS)).toBe('2026-11-20')
    // Miércoles: jueves, viernes y sábado → desde el lunes (no el domingo).
    expect(earliestVacationStart('2026-12-09', NO_HOLIDAYS)).toBe('2026-12-14')
    // Un festivo no cuenta como día de antelación.
    expect(earliestVacationStart('2026-11-16', new Set(['2026-11-17']))).toBe('2026-11-21')
  })

  const base: BalanceInput = { hireDate: '2025-03-10', usedDays: [], reservedDays: [], adjustments: [] }

  it('pide al menos 6 días laborables', () => {
    const five = workingDays('2026-06-15', '2026-06-19', NO_HOLIDAYS)
    expect(checkVacationRequest(base, five)).toMatchObject({ ok: false, reason: 'too_short', minimum: 6 })
    expect(checkVacationRequest(base, workingDays('2026-06-15', '2026-06-20', NO_HOLIDAYS)).ok).toBe(true)
  })

  it('si quedan menos de 6, hay que pedir todo lo que queda', () => {
    const usedDays = workingDays('2026-04-06', '2026-04-13', NO_HOLIDAYS) // 7 días; quedan 5
    const input = { ...base, usedDays }
    expect(checkVacationRequest(input, workingDays('2026-06-15', '2026-06-18', NO_HOLIDAYS))).toMatchObject({ reason: 'too_short', minimum: 5 })
    expect(checkVacationRequest(input, workingDays('2026-06-15', '2026-06-19', NO_HOLIDAYS)).ok).toBe(true)
  })
})
