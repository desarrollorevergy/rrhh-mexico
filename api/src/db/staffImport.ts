import { readFileSync } from 'node:fs'
import { parseCsv, PROJECT_CODE } from './importLegacy.js'

// Carga del personal real desde la base de datos de RRHH (decisiones del usuario, 2026-12-08):
// - Origen: el CSV «BDPersonalContratado» exportado de Excel (data/personal.csv) y el listado de
//   autorizaciones del parte de horas (data/autorizaciones.csv). Datos personales: nunca al repositorio.
// - Solo el personal con estatus «Activo».
// - Supervisor = «Autorizador 1» del listado (el «Autorizador 2» es el jefe de ese supervisor). El
//   listado va por nombre: se empareja tolerando faltas de ortografía y se informa de cada caso dudoso.
// - Contrato: indefinido, por obra («proyecto») o por tiempo determinado (migración 019).
// - Un dato que no es válido o que se repite entre personas (RFC, NSS, CURP, correo) se carga vacío
//   y sale en el informe para que RRHH lo corrija en la Ficha.
// - Las analíticas con código válido que no estén en el catálogo se dan de alta con el nombre del archivo.
// Este módulo solo decide qué se carga (funciones puras); el script SQL lo escribe importStaffSql.ts.

export type MaritalStatus = 'soltero' | 'casado' | 'union_libre' | 'divorciado' | 'viudo'
export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-'
export type ContractType = 'indefinido' | 'proyecto' | 'determinado'

export interface StaffMember {
  /** Número de empleado; null si el archivo no lo trae (se asigna AUTO-<id>). */
  employeeNumber: string | null
  fullName: string
  email: string | null
  department: string | null
  projectCode: string | null
  jobTitle: string | null
  hireDate: string | null
  rfc: string | null
  nss: string | null
  curp: string | null
  personalEmail: string | null
  personalPhone: string | null
  workPhone: string | null
  maritalStatus: MaritalStatus | null
  emergencyContactName: string | null
  emergencyContactPhone: string | null
  bloodType: BloodType | null
  homeAddress: string | null
  sizePants: string | null
  sizeTshirt: string | null
  sizeShoes: string | null
  sizeJacket: string | null
  sizeShirt: string | null
  contractType: ContractType | null
  contractStart: string | null
  contractEnd: string | null
  criminalRecordLetter: boolean
  /** Posición (en `members`) de su supervisor; null si no tiene. */
  supervisorIndex: number | null
}

export interface StaffIssue {
  /** Quién: número de empleado o, si no lo tiene, «fila N» del archivo. */
  who: string
  field: string
  problem: string
}

/** Emparejamiento del listado de autorizaciones que no fue exacto: para revisarlo a mano. */
export interface FuzzyMatch {
  listed: string
  matched: string
  employeeNumber: string | null
  /** Palabras del nombre del listado que no aparecen en la ficha. */
  missingWords: number
}

export interface StaffPlan {
  members: StaffMember[]
  departments: string[]
  /** Analíticas con código válido citadas en el archivo (se dan de alta si faltan). */
  projects: { code: string; name: string | null }[]
  issues: StaffIssue[]
  fuzzyMatches: FuzzyMatch[]
  inactiveRows: number
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RFC = /^[A-ZÑ&]{4}\d{6}[A-Z0-9]{3}$/
const CURP = /^[A-Z]{4}\d{6}[HMX][A-Z]{5}[A-Z0-9]\d$/
const NSS = /^\d{11}$/
const PHONE = /^[0-9+()\-. ]{7,30}$/

/**
 * Lee un CSV exportado de Excel. Excel deja cientos de miles de filas vacías (solo comas):
 * se quitan antes de analizarlo. Las cabeceras se recortan («Analitica » → «Analitica»).
 */
export function readExcelCsv(file: string): Record<string, string>[] {
  const text = readFileSync(file, 'utf8')
    .split('\n')
    .filter((line) => !/^[,;\s]*$/.test(line))
    .join('\n')
  return parseCsv(text).map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key.trim(), value])))
}

const clean = (value: string | undefined): string => (value ?? '').replace(/\s+/g, ' ').trim()
const plain = (value: string): string => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()

/** Fecha del archivo (d/m/aa, d/m/aaaa o aaaa-mm-dd) como «aaaa-mm-dd»; null si no se entiende. */
export function parseSheetDate(value: string): string | null {
  const text = clean(value)
  let year: number, month: number, day: number
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(text)
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (dmy) {
    day = Number(dmy[1])
    month = Number(dmy[2])
    year = Number(dmy[3])
    if (dmy[3]!.length === 2) year += year <= 69 ? 2000 : 1900
  } else if (iso) {
    year = Number(iso[1])
    month = Number(iso[2])
    day = Number(iso[3])
  } else return null
  const date = new Date(Date.UTC(year, month - 1, day))
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null
  return date.toISOString().slice(0, 10)
}

export function parseMaritalStatus(value: string): MaritalStatus | null | undefined {
  const text = plain(clean(value))
  if (!text) return null
  if (text.startsWith('CASAD')) return 'casado'
  if (/^SOLTER|^SOLER/.test(text)) return 'soltero'
  if (/UNION LIBRE|CONCUBIN|COMCUBIN/.test(text)) return 'union_libre'
  if (text.startsWith('DIVORCIAD')) return 'divorciado'
  if (text.startsWith('VIUD')) return 'viudo'
  return undefined
}

export function parseBloodType(value: string): BloodType | null | undefined {
  const text = plain(clean(value))
  if (!text) return null
  const group = /^(AB|A|B|O)(?![A-Z])/.exec(text)?.[1]
  const sign = /\+|POSITIV|PISITIV/.test(text) ? '+' : /-|NEGATIV/.test(text) ? '-' : null
  return group && sign ? (`${group}${sign}` as BloodType) : undefined
}

/** Tipo de contrato a partir de «Tipo de Contrato» y, si viene vacío, de «Duración de Contrato». */
export function parseContractType(type: string, duration: string): ContractType | null | undefined {
  const fromText = (text: string): ContractType | undefined =>
    /INDEFINI/.test(text) ? 'indefinido' : /OBRA/.test(text) ? 'proyecto' : /DETERMINAD|TIEMPO DET/.test(text) ? 'determinado' : undefined
  const typeText = plain(clean(type))
  const durationText = plain(clean(duration))
  const found = (typeText && fromText(typeText)) || (durationText && fromText(durationText))
  if (found) return found
  if (parseSheetDate(duration)) return 'determinado'
  return typeText || durationText ? undefined : null
}

/** Analítica del archivo («MX0078800 O&M CANADIAN…», «MX0069800 ∙ GASTOS…»): código y nombre. */
export function parseProject(value: string): { code: string; name: string | null } | null | undefined {
  const text = clean(value)
  if (!text) return null
  const match = /^(MX[\d-]+)\s*[∙·|\-–]?\s*(.*)$/i.exec(text)
  if (!match || !PROJECT_CODE.test(match[1]!.toUpperCase())) return undefined
  return { code: match[1]!.toUpperCase(), name: match[2]!.trim().slice(0, 200) || null }
}

const SIZE_NONE = /^(NA|N\/A|-|NO APLICA)$/i

function editDistance(a: string, b: string): number {
  const previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diagonal = previous[0]!
    previous[0] = i
    for (let j = 1; j <= b.length; j++) {
      const above = previous[j]!
      previous[j] = Math.min(previous[j]! + 1, previous[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1))
      diagonal = above
    }
  }
  return previous[b.length]!
}

const nameWords = (name: string): string[] => plain(name).replace(/[^A-ZÑ ]/g, ' ').split(' ').filter(Boolean)
const sameWord = (a: string, b: string): boolean => editDistance(a, b) <= (Math.min(a.length, b.length) >= 6 ? 2 : 1)

/**
 * Busca a la persona del listado entre las fichas: cada palabra del nombre del listado debe estar en
 * la ficha (en cualquier orden, con una o dos letras de diferencia). Se admite que falte una palabra
 * si coinciden al menos tres. Si hay empate entre dos fichas, no se elige ninguna.
 */
export function matchName(listed: string, names: string[]): { index: number; missingWords: number } | null {
  const words = nameWords(listed)
  if (words.length === 0) return null
  let best: { index: number; missingWords: number; matched: number } | null = null
  let tie = false
  names.forEach((name, index) => {
    const candidate = nameWords(name)
    const matched = words.filter((word) => candidate.some((other) => sameWord(word, other))).length
    const missingWords = words.length - matched
    if (missingWords > 1 || (missingWords === 1 && matched < 3)) return
    if (!best || missingWords < best.missingWords) {
      best = { index, missingWords, matched }
      tie = false
    } else if (missingWords === best.missingWords) tie = true
  })
  if (!best || tie) return null
  const { index, missingWords } = best
  return { index, missingWords }
}

/** Decide qué se carga. `people` es el CSV de personal y `approvals` el listado de autorizaciones. */
export function planStaff(people: Record<string, string>[], approvals: Record<string, string>[]): StaffPlan {
  const issues: StaffIssue[] = []
  const members: StaffMember[] = []
  const projects = new Map<string, string | null>()
  const active = people
    .map((row, index) => ({ row, line: index + 2 }))
    .filter(({ row }) => plain(clean(row['Estatus'])) === 'ACTIVO')

  for (const { row, line } of active) {
    const employeeNumber = clean(row['Núm. Empleado']).slice(0, 20) || null
    const who = employeeNumber ?? `fila ${line}`
    const issue = (field: string, problem: string) => issues.push({ who, field, problem })
    const text = (column: string, max: number, field: string): string | null => {
      const value = clean(row[column])
      if (value.length > max) issue(field, `más de ${max} caracteres; se recorta`)
      return value.slice(0, max) || null
    }
    const code = (column: string, pattern: RegExp, field: string): string | null => {
      const value = clean(row[column]).toUpperCase().replace(/[\s-]/g, '')
      if (!value) return null
      if (pattern.test(value)) return value
      issue(field, 'no es válido; queda vacío')
      return null
    }
    const email = (column: string, field: string): string | null => {
      const value = clean(row[column]).toLowerCase()
      if (!value) return null
      if (EMAIL.test(value) && value.length <= 254) return value
      issue(field, 'no es válido; queda vacío')
      return null
    }
    const phone = (column: string, field: string): string | null => {
      const value = clean(row[column])
      if (!value) return null
      if (PHONE.test(value)) return value
      issue(field, 'no es válido; queda vacío')
      return null
    }
    const size = (column: string): string | null => {
      const value = clean(row[column])
      return !value || SIZE_NONE.test(value) ? null : value.slice(0, 20)
    }

    const fullName = clean(row['Nombre']).slice(0, 200)
    if (!fullName) {
      issue('Nombre', 'vacío; no se carga')
      continue
    }
    if (!employeeNumber) issue('Núm. Empleado', 'vacío; se asigna AUTO-<id>')

    const companyEmail = email('Email Empresa', 'Email empresa')
    if (!companyEmail) issue('Email empresa', 'sin correo de empresa: no podrá entrar a la app hasta que RRHH lo capture')

    const hireRaw = clean(row['Alta Imss Revergy'])
    const hireDate = parseSheetDate(hireRaw)
    if (hireRaw && !hireDate) issue('Alta IMSS', 'fecha no válida; queda vacía')
    if (!hireRaw) issue('Alta IMSS', 'vacía: sin saldo de vacaciones')

    const projectRaw = clean(row['Analitica'])
    const project = parseProject(projectRaw)
    if (project === undefined) issue('Analítica', `«${projectRaw}» no tiene un código válido; queda vacía`)
    else if (project) {
      if (!projects.has(project.code) || (projects.get(project.code) === null && project.name)) projects.set(project.code, project.name)
    }

    const marital = parseMaritalStatus(row['Estado civil'] ?? '')
    if (marital === undefined) issue('Estado civil', 'no reconocido; queda vacío')
    const blood = parseBloodType(row['Tipo de sangre'] ?? '')
    if (blood === undefined) issue('Tipo de sangre', 'no reconocido; queda vacío')

    const contractType = parseContractType(row['Tipo de Contrato'] ?? '', row['Duración de Contrato'] ?? '')
    if (contractType === undefined) issue('Tipo de contrato', 'no reconocido; queda vacío')
    const durationDate = parseSheetDate(row['Duración de Contrato'] ?? '')
    let contractEnd: string | null = null
    if (contractType === 'indefinido' && durationDate) issue('Contrato', 'indefinido con fecha de fin; se ignora la fecha')
    else if (contractType && durationDate) contractEnd = durationDate
    if (contractType === 'determinado' && !contractEnd) issue('Contrato', 'por tiempo determinado sin fecha de fin')
    if (contractEnd && hireDate && contractEnd < hireDate) {
      issue('Contrato', 'la fecha de fin es anterior al alta; queda vacía')
      contractEnd = null
    }

    members.push({
      employeeNumber,
      fullName,
      email: companyEmail,
      department: text('DEPARTAMENTO', 100, 'Departamento'),
      projectCode: project ? project.code : null,
      jobTitle: text('Puesto de Trabajo', 100, 'Puesto'),
      hireDate,
      rfc: code('RFC', RFC, 'RFC'),
      nss: code('NSS', NSS, 'NSS'),
      curp: code('CURP', CURP, 'CURP'),
      personalEmail: email('Email Personal', 'Email personal'),
      personalPhone: phone('Teléfono Personal', 'Teléfono personal'),
      workPhone: phone('Teléfono Empresa', 'Teléfono empresa'),
      maritalStatus: marital ?? null,
      emergencyContactName: text('En caso de emergencia', 200, 'Contacto de emergencia'),
      emergencyContactPhone: phone('Contacto de emergencia', 'Teléfono de emergencia'),
      bloodType: blood ?? null,
      homeAddress: text('Domicilio Particular', 500, 'Domicilio'),
      sizePants: size('Talla de Pantalón'),
      sizeTshirt: size('Talla de Playera'),
      sizeShoes: size('Talla Calzado'),
      sizeJacket: size('Talla Rompe vientos y Chamarra frio'),
      sizeShirt: size('Talla Camisa'),
      contractType: contractType ?? null,
      contractStart: contractType ? hireDate : null,
      contractEnd,
      criminalRecordLetter: /^S[IÍ]\b/i.test(clean(row['Carta de NO Antecedentes Penales'])),
      supervisorIndex: null,
    })
  }

  // Identificadores que no se pueden repetir: si dos personas traen el mismo, se queda vacío en las dos.
  const unique: [keyof StaffMember, string][] = [['employeeNumber', 'Núm. Empleado'], ['email', 'Email empresa'], ['rfc', 'RFC'], ['nss', 'NSS'], ['curp', 'CURP']]
  for (const [key, field] of unique) {
    const groups = new Map<string, StaffMember[]>()
    for (const member of members) {
      const value = member[key]
      if (typeof value === 'string') groups.set(value, [...(groups.get(value) ?? []), member])
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue
      const whos = group.map((member) => member.employeeNumber ?? member.fullName)
      for (const member of group) {
        issues.push({ who: member.employeeNumber ?? 'sin número', field, problem: `repetido (${whos.join(', ')}); queda vacío` })
        ;(member as unknown as Record<string, unknown>)[key] = null
      }
    }
  }

  // Supervisores, desde el listado de autorizaciones.
  const fuzzyMatches: FuzzyMatch[] = []
  const names = members.map((member) => member.fullName)
  const find = (listed: string): number | null => {
    const found = matchName(listed, names)
    if (!found) return null
    if (plain(clean(listed)) !== plain(names[found.index]!)) {
      if (!fuzzyMatches.some((match) => match.listed === clean(listed))) {
        fuzzyMatches.push({ listed: clean(listed), matched: names[found.index]!, employeeNumber: members[found.index]!.employeeNumber, missingWords: found.missingWords })
      }
    }
    return found.index
  }
  const listed = new Set<number>()
  for (const row of approvals) {
    const person = clean(row['NOMBRE'])
    if (!person) continue
    const index = find(person)
    if (index === null) {
      issues.push({ who: person, field: 'Listado de autorizaciones', problem: 'no se encuentra entre el personal activo' })
      continue
    }
    listed.add(index)
    const boss = clean(row['AUTORIZADOR 1'])
    if (!boss) continue
    const bossIndex = find(boss)
    const member = members[index]!
    const who = member.employeeNumber ?? member.fullName
    if (bossIndex === null) issues.push({ who, field: 'Supervisor', problem: `el autorizador «${boss}» no se encuentra entre el personal activo` })
    else if (bossIndex === index) issues.push({ who, field: 'Supervisor', problem: 'el listado lo pone como su propio autorizador' })
    else member.supervisorIndex = bossIndex
  }
  members.forEach((member, index) => {
    if (!listed.has(index)) issues.push({ who: member.employeeNumber ?? member.fullName, field: 'Supervisor', problem: 'no está en el listado de autorizaciones: queda sin supervisor' })
  })

  return {
    members,
    departments: [...new Set(members.map((member) => member.department).filter((name): name is string => name !== null))].sort(),
    projects: [...projects.entries()].map(([code, name]) => ({ code, name })),
    issues,
    fuzzyMatches,
    inactiveRows: people.length - active.length,
  }
}
