// Saldo de vacaciones. Funciones puras: no tocan la base de datos ni Express.
//
// Reglas (CLAUDE.md, confirmadas el 2026-11-16 y cambiadas el 2026-12-09):
//   - El saldo sale de la fecha de ingreso, con la tabla de la LFT 2023+.
//   - El año se cuenta por ANIVERSARIO de ingreso («año de servicio»). El año 1 va del
//     ingreso al primer aniversario y no da días: los días se ganan al CUMPLIR cada año
//     (al cumplir 1 año, 12 días para el año de servicio 2; al cumplir 2, 14; …).
//   - Los días de ley se usan en los 6 meses siguientes al aniversario (LFT art. 81); después
//     caducan. No se acumulan.
//   - Los ajustes manuales de RRHH valen todo el año de servicio (también el primero).
//   - Cuentan los días laborables: lunes a sábado que no sean festivos. No hay medios días.
//   - Los días de una solicitud pendiente quedan reservados.
//   - Cada día se descuenta del año de servicio en el que cae.
//   - Se piden con al menos 3 días laborables completos de antelación (hoy viernes → desde el
//     miércoles) y por al menos 6 días laborables, o todo lo que quede si es menos (2026-12-09).

/** Día en formato AAAA-MM-DD. */
export type DateKey = string

export interface ServiceYear {
  /** 1 = del ingreso al primer aniversario. */
  number: number
  /** Primer día del año de servicio (el ingreso o un aniversario). */
  start: DateKey
  /** Último día: la víspera del siguiente aniversario. */
  end: DateKey
}

/** Ajuste manual de RRHH sobre un año de servicio. */
export interface BalanceAdjustment {
  serviceYear: number
  days: number
}

export interface VacationBalance extends ServiceYear {
  /** Días de ley que se ganaron al empezar este año de servicio (0 el primer año). */
  entitlement: number
  /** Último día para usar los días de ley: 6 meses después del aniversario, menos un día. */
  legalUntil: DateKey
  /** Siguiente aniversario y días de ley que dará. */
  next: { date: DateKey; days: number }
  /** Suma de los ajustes manuales de RRHH. */
  adjustment: number
  /** Días de solicitudes aprobadas. */
  used: number
  /** Días de solicitudes aún pendientes. */
  reserved: number
  /**
   * Días que aún se pueden pedir en ese año de servicio, vistos desde la fecha consultada:
   * hasta `legalUntil`, entitlement + adjustment − used − reserved; después, solo lo que quede
   * del ajuste. Puede quedar negativo tras un ajuste.
   */
  available: number
}

export interface BalanceInput {
  hireDate: DateKey
  /** Días de vacaciones de solicitudes aprobadas. */
  usedDays: DateKey[]
  /** Días de vacaciones de solicitudes pendientes. */
  reservedDays: DateKey[]
  adjustments: BalanceAdjustment[]
}

// Las fechas AAAA-MM-DD se tratan siempre en UTC para que el resultado no dependa de la
// zona horaria del servidor.
function toUtc(date: DateKey): Date {
  return new Date(`${date}T00:00:00Z`)
}

function toKey(date: Date): DateKey {
  return date.toISOString().slice(0, 10)
}

function addDays(date: DateKey, days: number): DateKey {
  const utc = toUtc(date)
  utc.setUTCDate(utc.getUTCDate() + days)
  return toKey(utc)
}

/**
 * Días de vacaciones que se ganan al cumplir `completedYears` años (tabla LFT 2023+):
 * 12, 14, 16, 18 y 20 los cinco primeros años; después 2 más por cada cinco años
 * (6-10: 22, 11-15: 24, ... 26-30: 30). Pasados los 30 años la progresión sigue igual.
 * Se disfrutan en el año de servicio siguiente (`completedYears` + 1).
 */
export function entitlementDays(completedYears: number): number {
  if (!Number.isInteger(completedYears) || completedYears < 1) return 0
  if (completedYears <= 5) return 10 + 2 * completedYears
  return 20 + 2 * Math.ceil((completedYears - 5) / 5)
}

/** Meses que hay para usar los días de ley tras el aniversario (LFT art. 81). */
export const LEGAL_MONTHS = 6

/** Misma fecha `months` meses después; si ese mes es más corto, su último día. */
function addMonths(date: DateKey, months: number): DateKey {
  const utc = toUtc(date)
  const year = utc.getUTCFullYear()
  const month = utc.getUTCMonth() + months
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return toKey(new Date(Date.UTC(year, month, Math.min(utc.getUTCDate(), lastDayOfMonth))))
}

/**
 * Aniversario número `years` del ingreso (0 = el propio ingreso).
 * Quien ingresó un 29 de febrero cumple el 28 en los años no bisiestos.
 */
export function anniversary(hireDate: DateKey, years: number): DateKey {
  const hired = toUtc(hireDate)
  const year = hired.getUTCFullYear() + years
  const month = hired.getUTCMonth()
  const lastDayOfMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  return toKey(new Date(Date.UTC(year, month, Math.min(hired.getUTCDate(), lastDayOfMonth))))
}

/** Año de servicio en el que cae `date`, o null si es anterior al ingreso. */
export function serviceYearOf(hireDate: DateKey, date: DateKey): ServiceYear | null {
  if (date < hireDate) return null
  // Primera aproximación por diferencia de años; se corrige si aún no llegó el aniversario.
  let completed = toUtc(date).getUTCFullYear() - toUtc(hireDate).getUTCFullYear()
  if (anniversary(hireDate, completed) > date) completed -= 1
  return {
    number: completed + 1,
    start: anniversary(hireDate, completed),
    end: addDays(anniversary(hireDate, completed + 1), -1),
  }
}

/** ¿Es día laborable? Lunes a sábado que no sea festivo. */
export function isWorkingDay(date: DateKey, holidays: ReadonlySet<DateKey>): boolean {
  return toUtc(date).getUTCDay() !== 0 && !holidays.has(date)
}

/** Días laborables entre dos fechas, ambas incluidas. Vacío si el rango está al revés. */
export function workingDays(start: DateKey, end: DateKey, holidays: ReadonlySet<DateKey>): DateKey[] {
  const days: DateKey[] = []
  for (let day = start; day <= end; day = addDays(day, 1)) {
    if (isWorkingDay(day, holidays)) days.push(day)
  }
  return days
}

function countInYear(days: DateKey[], year: ServiceYear): number {
  return days.filter((day) => day >= year.start && day <= year.end).length
}

/** Días de `days` que caen en el año de servicio, separados en «dentro del plazo de ley» y «después». */
function splitByLegalWindow(days: DateKey[], year: ServiceYear, legalUntil: DateKey): { early: number; late: number } {
  const inYear = days.filter((day) => day >= year.start && day <= year.end)
  const early = inYear.filter((day) => day <= legalUntil).length
  return { early, late: inYear.length - early }
}

/**
 * Cuántos días no caben. Los días de ley solo cubren días dentro del plazo; el ajuste de RRHH,
 * cualquiera del año. Devuelve el exceso total y el de los días fuera de plazo.
 */
function excess(entitlement: number, adjustment: number, early: number, late: number): { total: number; late: number } {
  return { total: early + late - (entitlement + adjustment), late: late - Math.max(0, adjustment) }
}

function balanceOfYear(input: BalanceInput, year: ServiceYear, asOf: DateKey): VacationBalance {
  const entitlement = entitlementDays(year.number - 1)
  const legalUntil = addDays(addMonths(year.start, LEGAL_MONTHS), -1)
  const adjustment = input.adjustments
    .filter((item) => item.serviceYear === year.number)
    .reduce((sum, item) => sum + item.days, 0)
  const used = countInYear(input.usedDays, year)
  const reserved = countInYear(input.reservedDays, year)
  const taken = splitByLegalWindow([...input.usedDays, ...input.reservedDays], year, legalUntil)
  const total = entitlement + adjustment - taken.early - taken.late
  const available = asOf <= legalUntil ? total : Math.min(total, Math.max(0, adjustment) - taken.late)
  return {
    ...year,
    entitlement,
    legalUntil,
    next: { date: addDays(year.end, 1), days: entitlementDays(year.number) },
    adjustment,
    used,
    reserved,
    available,
  }
}

/** Saldo del año de servicio en el que cae `date`, visto desde ese día. null si es anterior al ingreso. */
export function vacationBalance(input: BalanceInput, date: DateKey): VacationBalance | null {
  const year = serviceYearOf(input.hireDate, date)
  return year ? balanceOfYear(input, year, date) : null
}

export interface YearCheck {
  /** Saldo del año, visto desde el primer día que se le pide. */
  balance: VacationBalance
  /** Días que la solicitud pide de ese año de servicio. */
  requested: number
  /** Días que faltan (0 si alcanza). */
  shortage: number
  /** Parte de `shortage` que se debe a días pedidos fuera del plazo de los días de ley. */
  outsideWindow: number
}

export type VacationCheck =
  | { ok: true; years: YearCheck[] }
  | { ok: false; reason: 'no_days' | 'before_hire' | 'overlap' | 'insufficient'; years: YearCheck[] }
  /** Pide menos del mínimo: `minimum` es 6 o, si le queda menos, todo lo que le queda. */
  | { ok: false; reason: 'too_short'; years: YearCheck[]; minimum: number }

/** Días laborables completos que tienen que quedar entre la solicitud y el inicio de las vacaciones. */
export const NOTICE_WORKING_DAYS = 3
/** Días laborables que hay que pedir como mínimo en cada solicitud (salvo que quede menos saldo). */
export const MIN_VACATION_DAYS = 6

/**
 * Primer día en que pueden empezar unas vacaciones pedidas `today`: deja entre medias
 * NOTICE_WORKING_DAYS días laborables completos y empieza en día laborable. Hoy viernes → miércoles
 * (sábado, lunes y martes); hoy miércoles → lunes (jueves, viernes y sábado).
 */
export function earliestVacationStart(today: DateKey, holidays: ReadonlySet<DateKey>): DateKey {
  let day = today
  for (let counted = 0; counted < NOTICE_WORKING_DAYS; ) {
    day = addDays(day, 1)
    if (isWorkingDay(day, holidays)) counted += 1
  }
  // El siguiente día laborable: pedidas un miércoles, desde el lunes (no desde el domingo).
  do day = addDays(day, 1)
  while (!isWorkingDay(day, holidays))
  return day
}

/**
 * ¿Se pueden pedir estos días de vacaciones? `requestedDays` son los días laborables de la
 * solicitud. Cada día se carga al año de servicio en el que cae, así que una solicitud que
 * cruza un aniversario se comprueba contra los dos años.
 */
export function checkVacationRequest(input: BalanceInput, requestedDays: DateKey[]): VacationCheck {
  if (requestedDays.length === 0) return { ok: false, reason: 'no_days', years: [] }
  if (requestedDays.some((day) => day < input.hireDate)) return { ok: false, reason: 'before_hire', years: [] }

  const taken = new Set([...input.usedDays, ...input.reservedDays])
  if (requestedDays.some((day) => taken.has(day))) return { ok: false, reason: 'overlap', years: [] }

  const byYear = new Map<number, { year: ServiceYear; days: DateKey[] }>()
  for (const day of [...requestedDays].sort()) {
    const year = serviceYearOf(input.hireDate, day)
    if (!year) continue
    const group = byYear.get(year.number) ?? { year, days: [] }
    group.days.push(day)
    byYear.set(year.number, group)
  }

  const years: YearCheck[] = [...byYear.values()]
    .sort((a, b) => a.year.number - b.year.number)
    .map(({ year, days }) => {
      const balance = balanceOfYear(input, year, days[0]!)
      const all = splitByLegalWindow([...input.usedDays, ...input.reservedDays, ...days], year, balance.legalUntil)
      const over = excess(balance.entitlement, balance.adjustment, all.early, all.late)
      const outsideWindow = Math.max(0, Math.min(over.late, days.filter((day) => day > balance.legalUntil).length))
      return { balance, requested: days.length, shortage: Math.min(days.length, Math.max(0, over.total, over.late)), outsideWindow }
    })
  if (years.some((check) => check.shortage > 0)) return { ok: false, reason: 'insufficient', years }
  // Mínimo por solicitud: 6 días o, si queda menos en los años que toca, todo lo que queda.
  const remaining = years.reduce((sum, check) => sum + Math.max(0, check.balance.available), 0)
  const minimum = Math.min(MIN_VACATION_DAYS, remaining)
  return requestedDays.length < minimum ? { ok: false, reason: 'too_short', years, minimum } : { ok: true, years }
}
