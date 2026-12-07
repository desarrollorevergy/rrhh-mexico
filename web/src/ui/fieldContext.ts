import { createContext, useContext } from 'react'

// Estado que <Field> comparte con el control de dentro (Input, Select, ComboBox, DatePicker…).

export interface FieldState {
  id: string
  /** id de la etiqueta: los controles compuestos (ComboBox, DatePicker) se nombran con aria-labelledby. */
  labelId: string
  describedBy: string | undefined
  invalid: boolean
  required: boolean
}

export const FieldContext = createContext<FieldState | null>(null)

/** Estado del <Field> que envuelve al control (null fuera de un Field). Para controles de otros archivos de ui. */
export function useFieldContext(): FieldState | null {
  return useContext(FieldContext)
}
