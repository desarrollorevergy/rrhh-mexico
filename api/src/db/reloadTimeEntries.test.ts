import { describe, expect, it } from 'vitest'
import { planReload } from './reloadTimeEntries.js'
import { buildReloadSql } from './reloadTimeEntriesSql.js'

// Sin base de datos: el borrado y la carga se comprueban con la simulación del script
// (deshace la transacción), porque borrar todas las jornadas chocaría con las demás pruebas.

const HEADER = 'id,titulo,tipo_jornada,analitica,dieta,hora_entrada,hora_salida,fecha,estado_validacion,validado_por,horas_corregidas'
const row = (id: string, titulo: string, fecha: string, salida = `${fecha} 23:00:00+00`) =>
  `${id},${titulo},Ordinaria,MX0097101,true,${fecha} 14:32:54.186+00,${salida},${fecha},approved,Jefe@Example.test,false`

describe('planReload', () => {
  it('convierte cada fila del CSV en una jornada', () => {
    const entries = planReload([HEADER, row('r1', 'Ana@Example.test', '2026-11-24'), row('r2', 'ana@example.test', '2026-11-25', '')].join('\n'))
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({
      email: 'ana@example.test',
      workDate: '2026-11-24',
      projectCode: 'MX0097101',
      perDiem: true,
      status: 'approved',
      reviewedByEmail: 'jefe@example.test',
      hoursEdited: false,
    })
    expect(entries[0]!.clockIn.toISOString()).toBe('2026-11-24T14:32:54.186Z')
    expect(entries[1]!.clockOut).toBeNull()
  })

  it('falla si hay dos jornadas de la misma persona el mismo día', () => {
    expect(() => planReload([HEADER, row('r1', 'ana@example.test', '2026-11-24'), row('r2', 'ANA@example.test', '2026-11-24')].join('\n')))
      .toThrow('misma persona')
  })

  it('falla si una fila no tiene correo', () => {
    expect(() => planReload([HEADER, row('r1', '', '2026-11-24')].join('\n'))).toThrow('correo no válido')
  })
})

describe('buildReloadSql', () => {
  const entries = planReload([HEADER, row('r1', 'ana@example.test', '2026-11-24')].join('\n'))

  it('escapa las comillas de los textos', () => {
    const sqlText = buildReloadSql([{ ...entries[0]!, comment: "O'Brien dijo 'hola'" }], 'x.csv')
    expect(sqlText).toContain("N'O''Brien dijo ''hola'''")
  })

  it('escribe los saltos de línea como NCHAR(10), fuera del literal', () => {
    const sqlText = buildReloadSql([{ ...entries[0]!, comment: 'línea 1\r\nlínea 2\nlínea 3' }], 'x.csv')
    expect(sqlText).toContain("N'línea 1' + NCHAR(10) + N'línea 2' + NCHAR(10) + N'línea 3'")
  })

  it('lleva las horas en UTC sin milisegundos y termina en ROLLBACK (simulación)', () => {
    const sqlText = buildReloadSql(entries, 'x.csv')
    expect(sqlText).toContain("'2026-11-24T14:32:54'")
    expect(sqlText.trimEnd().endsWith('ROLLBACK TRANSACTION;')).toBe(true)
    // Ninguna línea ejecuta COMMIT (solo el comentario que explica cómo guardar)
    expect(sqlText.split('\n').some((line) => line.trim() === 'COMMIT TRANSACTION;')).toBe(false)
  })
})
