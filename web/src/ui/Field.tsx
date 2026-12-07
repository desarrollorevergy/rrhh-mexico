import { CircleAlert } from 'lucide-react'
import {
  type AriaAttributes,
  useContext,
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { controlClasses, LABEL_CLASS } from './classes.ts'
import { FieldContext } from './fieldContext.ts'
import { cx } from './cx.ts'

/**
 * Campo de formulario: etiqueta visible siempre (nunca solo placeholder), ayuda y error debajo.
 * <Field label="Motivo" error={…}><Textarea … /></Field>
 * El control interior recibe solo el id, aria-describedby, aria-invalid y required: no hay que cablearlos.
 */

export function Field({
  label,
  hint,
  error,
  required = false,
  optional = false,
  id: idProp,
  className,
  children,
}: {
  label: ReactNode
  /** Ayuda permanente bajo el campo (formato esperado, para qué se usa). */
  hint?: ReactNode
  /** Mensaje de validación: sustituye a la ayuda y marca el campo como inválido. */
  error?: string | null
  required?: boolean
  /** Muestra «(opcional)»: úsalo cuando en el formulario predominan los obligatorios. */
  optional?: boolean
  id?: string
  className?: string
  children: ReactNode
}) {
  const autoId = useId()
  const id = idProp ?? autoId
  const labelId = `${id}-label`
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = error ? errorId : hint ? hintId : undefined

  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <label id={labelId} htmlFor={id} className={LABEL_CLASS}>
        {label}
        {required && (
          <span aria-hidden="true" className="text-danger-ink">
            {' '}
            *
          </span>
        )}
        {optional && <span className="font-normal text-muted"> (opcional)</span>}
      </label>
      <FieldContext.Provider value={{ id, labelId, describedBy, invalid: Boolean(error), required }}>{children}</FieldContext.Provider>
      {error ? (
        <p id={errorId} className="flex items-center gap-1 text-xs font-medium text-danger-ink">
          <CircleAlert size={12} aria-hidden="true" className="shrink-0" />
          {error}
        </p>
      ) : (
        hint && (
          <p id={hintId} className="text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  )
}

function useControl(props: { id?: string; required?: boolean; 'aria-describedby'?: string; 'aria-invalid'?: AriaAttributes['aria-invalid'] }) {
  const field = useContext(FieldContext)
  return {
    id: props.id ?? field?.id,
    required: props.required ?? field?.required,
    'aria-describedby': props['aria-describedby'] ?? field?.describedBy,
    'aria-invalid': props['aria-invalid'] ?? (field?.invalid || undefined),
    invalid: field?.invalid ?? false,
  }
}

type ControlSize = { controlSize?: 'md' | 'lg' }

export function Input({ controlSize = 'md', className, ...props }: InputHTMLAttributes<HTMLInputElement> & ControlSize) {
  const { invalid, ...wired } = useControl(props)
  return (
    <input
      {...props}
      {...wired}
      className={cx(controlClasses({ size: controlSize, invalid }), controlSize === 'lg' ? 'h-11' : 'h-10', className)}
    />
  )
}

export function Select({ controlSize = 'md', className, ...props }: SelectHTMLAttributes<HTMLSelectElement> & ControlSize) {
  const { invalid, ...wired } = useControl(props)
  return (
    <select
      {...props}
      {...wired}
      className={cx(controlClasses({ size: controlSize, invalid }), 'cursor-pointer', controlSize === 'lg' ? 'h-11' : 'h-10', className)}
    />
  )
}

export function Textarea({ controlSize = 'md', className, rows = 3, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & ControlSize) {
  const { invalid, ...wired } = useControl(props)
  return <textarea rows={rows} {...props} {...wired} className={cx(controlClasses({ size: controlSize, invalid }), 'py-2', className)} />
}
