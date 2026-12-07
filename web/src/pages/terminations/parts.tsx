import type { ReactNode } from 'react'
import { Avatar, ListRow as SharedListRow } from '../../ui/index.ts'

// Piezas de Solicitudes de Baja. Las comunes a todas las solicitudes (lista, seguimiento, detalle)
// están en ../../ui.

/** Fila de una lista de bajas, con las iniciales del colaborador: abre su detalle. */
export function ListRow({ id, ...props }: { id: number; title: string; subtitle: string; right: ReactNode; children?: ReactNode }) {
  return <SharedListRow to={`/bajas/${id}`} leading={<Avatar name={props.title} />} {...props} />
}
