import { describe, expect, it } from 'vitest'
import { buildStaffSql } from './importStaffSql.js'
import { matchName, parseBloodType, parseContractType, parseMaritalStatus, parseProject, parseSheetDate, planStaff } from './staffImport.js'

describe('normalización de la hoja de RRHH', () => {
  it('fechas día/mes con año de 2 o 4 cifras', () => {
    expect(parseSheetDate('09/04/26')).toBe('2026-04-09')
    expect(parseSheetDate('6/7/2026')).toBe('2026-07-06')
    expect(parseSheetDate('04/03/19')).toBe('2019-03-04')
    expect(parseSheetDate('31/02/2026')).toBeNull()
    expect(parseSheetDate('Obra')).toBeNull()
  })

  it('estado civil', () => {
    expect(parseMaritalStatus('Casado(a)')).toBe('casado')
    expect(parseMaritalStatus('SOLTERA')).toBe('soltero')
    expect(parseMaritalStatus('Unión Libre')).toBe('union_libre')
    expect(parseMaritalStatus('')).toBeNull()
    expect(parseMaritalStatus('otro')).toBeUndefined()
  })

  it('tipo de sangre', () => {
    expect(parseBloodType('O positivo (O+)')).toBe('O+')
    expect(parseBloodType('A RH Negativo')).toBe('A-')
    expect(parseBloodType('AB RH POSITIVO')).toBe('AB+')
    expect(parseBloodType('O PISITIVO')).toBe('O+')
    expect(parseBloodType('B +')).toBe('B+')
    expect(parseBloodType('')).toBeNull()
    expect(parseBloodType('no sé')).toBeUndefined()
  })

  it('tipo de contrato', () => {
    expect(parseContractType('Por Obra', 'Obra')).toBe('proyecto')
    expect(parseContractType('Indefinido', '')).toBe('indefinido')
    expect(parseContractType('Por tiempo Det', '18/11/2026')).toBe('determinado')
    expect(parseContractType('', 'Indefiniqdo')).toBe('indefinido')
    expect(parseContractType('', '02/03/2027')).toBe('determinado')
    expect(parseContractType('', '')).toBeNull()
    expect(parseContractType('MECÁNICO', '')).toBeUndefined()
  })

  it('analítica: código y nombre', () => {
    expect(parseProject('MX0069800 ∙ GASTOS PROYECTO MULTIPLE')).toEqual({ code: 'MX0069800', name: 'GASTOS PROYECTO MULTIPLE' })
    expect(parseProject('MX0078800 - TASIOTA')).toEqual({ code: 'MX0078800', name: 'TASIOTA' })
    expect(parseProject('MX0097100')).toEqual({ code: 'MX0097100', name: null })
    expect(parseProject('MX000998')).toBeUndefined()
    expect(parseProject('BII HIOXO')).toBeUndefined()
    expect(parseProject('')).toBeNull()
  })
})

describe('matchName', () => {
  const names = ['BOCOBACHI CASTILLO SEBASTIAN', 'ROBLES MANUEL ABRAHAM', 'PÉREZ LÓPEZ ANA MARÍA', 'PÉREZ LÓPEZ ANA SOFÍA']
  it('tolera acentos, orden y faltas de una letra', () => {
    expect(matchName('Bacobachi Castillo Sebastian', names)).toEqual({ index: 0, missingWords: 0 })
    expect(matchName('Robles Abraham Manuel', names)).toEqual({ index: 1, missingWords: 0 })
  })
  it('no elige si hay empate', () => {
    expect(matchName('Perez Lopez Ana', names)).toBeNull()
  })
  it('no empareja nombres distintos', () => {
    expect(matchName('Juan Gómez', names)).toBeNull()
  })
})

describe('planStaff', () => {
  const person = (number: string, name: string, extra: Record<string, string> = {}) => ({
    'Núm. Empleado': number,
    Nombre: name,
    Estatus: 'Activo',
    'Email Empresa': `${number}@empresa.test`,
    'Alta Imss Revergy': '01/02/24',
    DEPARTAMENTO: 'WIND O&M',
    Analitica: 'MX0012000 ADMINISTRACION',
    'Tipo de Contrato': 'Indefinido',
    NSS: '',
    ...extra,
  })
  const people = [
    person('1', 'GALLEGOS QUECHA JULIAN'),
    person('2', 'TOLEDO ALVAREZ JONATHAN', { NSS: '12345678901' }),
    person('3', 'PEREZ RUIZ ANA', { NSS: '12345678901', RFC: 'MAL' }),
    { ...person('4', 'BAJA DE PRUEBA'), Estatus: 'Inactivo' },
  ]
  const approvals = [
    { NOMBRE: 'Gallegos Quecha Julian', 'AUTORIZADOR 1': '' },
    { NOMBRE: 'Toledo Alvarez Jonathan', 'AUTORIZADOR 1': 'Gallegos Quecha Julian' },
    { NOMBRE: 'Perez Ruiz Ana', 'AUTORIZADOR 1': 'Toledo Alvarez Jonathan' },
  ]
  const plan = planStaff(people, approvals)

  it('carga solo activos, con supervisor del listado', () => {
    expect(plan.members.map((m) => m.employeeNumber)).toEqual(['1', '2', '3'])
    expect(plan.inactiveRows).toBe(1)
    expect(plan.members.map((m) => m.supervisorIndex)).toEqual([null, 0, 1])
    expect(plan.members[0]).toMatchObject({ hireDate: '2024-02-01', contractType: 'indefinido', contractStart: '2024-02-01', contractEnd: null, projectCode: 'MX0012000' })
  })

  it('vacía lo inválido o repetido y avisa', () => {
    expect(plan.members[1]!.nss).toBeNull()
    expect(plan.members[2]!.nss).toBeNull()
    expect(plan.members[2]!.rfc).toBeNull()
    expect(plan.issues.filter((i) => i.field === 'NSS')).toHaveLength(2)
    expect(plan.issues).toContainEqual({ who: '3', field: 'RFC', problem: 'no es válido; queda vacío' })
  })

  it('genera un script que termina en ROLLBACK y escapa comillas', () => {
    const sqlText = buildStaffSql(planStaff([person('9', "O'BRIEN ANA")], []), '2026-12-08')
    expect(sqlText).toContain("N'O''BRIEN ANA'")
    expect(sqlText.trim().endsWith('ROLLBACK TRANSACTION;')).toBe(true)
    expect(sqlText).toContain('DELETE FROM employees;')
  })
})
