import sql from 'mssql'
import { describe, expect, it, vi } from 'vitest'
import { waitForDatabase } from './pool.js'

function timeoutError(): Error {
  const error = new Error('operation timed out')
  error.name = 'TimeoutError'
  return error
}

describe('waitForDatabase (base sin servidor reanudándose)', () => {
  it('reintenta si no puede conectar y devuelve el resultado cuando la base responde', async () => {
    const run = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(timeoutError())
      .mockRejectedValueOnce(new sql.ConnectionError('Login failed.', 'ELOGIN'))
      .mockResolvedValueOnce('ok')
    await expect(waitForDatabase(run)).resolves.toBe('ok')
    expect(run).toHaveBeenCalledTimes(3)
  })

  it('se rinde tras tres intentos sin conexión', async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(timeoutError())
    await expect(waitForDatabase(run)).rejects.toThrow('operation timed out')
    expect(run).toHaveBeenCalledTimes(3)
  })

  it('no reintenta un error de la consulta', async () => {
    const run = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('Invalid column name'))
    await expect(waitForDatabase(run)).rejects.toThrow('Invalid column name')
    expect(run).toHaveBeenCalledTimes(1)
  })
})
