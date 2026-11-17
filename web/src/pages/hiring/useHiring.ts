import { useCallback, useEffect, useState } from 'react'
import { messageOf } from '../admin/ui.ts'
import { hiringApi, type Hiring } from './api.ts'

/**
 * Carga el detalle de una vacante y ofrece `run`: ejecuta una acción y vuelve a cargar el detalle,
 * también si falla, para que la pantalla nunca quede desactualizada.
 */
export function useHiring(id: number) {
  const [detail, setDetail] = useState<Hiring | null>(null)
  const [loadError, setLoadError] = useState<{ id: number; message: string } | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(
    () =>
      hiringApi.get(id).then(
        (data) => setDetail(data),
        (cause: unknown) => setLoadError({ id, message: messageOf(cause) }),
      ),
    [id],
  )

  useEffect(() => {
    let cancelled = false
    hiringApi.get(id).then(
      (data) => {
        if (!cancelled) setDetail(data)
      },
      (cause: unknown) => {
        if (!cancelled) setLoadError({ id, message: messageOf(cause) })
      },
    )
    return () => {
      cancelled = true
    }
  }, [id])

  /** Devuelve true si la acción salió bien. */
  const run = async (work: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true)
    setActionError(null)
    let ok = true
    try {
      await work()
    } catch (cause) {
      setActionError(messageOf(cause))
      ok = false
    }
    await load()
    setBusy(false)
    return ok
  }

  return {
    item: detail?.id === id ? detail : null,
    error: loadError?.id === id ? loadError.message : null,
    actionError,
    busy,
    run,
  }
}

export type Run = ReturnType<typeof useHiring>['run']
