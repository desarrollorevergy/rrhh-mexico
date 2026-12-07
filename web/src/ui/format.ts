// Formatos de fecha comunes de la plataforma (listas, detalles y seguimiento).

/** «23 nov 2026» a partir de AAAA-MM-DD, sin depender de la zona horaria. */
export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })
}

/** Fecha y hora de un momento guardado en UTC, en la hora del dispositivo. */
export function formatMoment(value: string): string {
  return new Date(value).toLocaleString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}
