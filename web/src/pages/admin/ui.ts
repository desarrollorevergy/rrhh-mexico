// Las constantes de estilo que vivían aquí (INPUT, BUTTON_PRIMARY…) se sustituyeron por los
// componentes de src/ui. Solo queda el texto de error común.

/** Mensaje legible de un error de la API o de red. */
export function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : 'Ha ocurrido un error'
}
