import { useFieldContext } from './fieldContext.ts'
import { cx } from './cx.ts'

/**
 * Elección entre 2 o 3 opciones fijas y cortas, todas a la vista (un toque en el móvil en lugar de
 * abrir una lista). Son botones de opción nativos: flechas del teclado y lector de pantalla incluidos.
 * Dentro de <Field> toma la etiqueta como nombre del grupo.
 * <Field label="Tipo de jornada"><SegmentedControl options={…} value={…} onChange={…} /></Field>
 */
export function SegmentedControl<V extends string>({
  options,
  value,
  onChange,
  disabled = false,
  name,
  size = 'md',
}: {
  options: readonly { value: V; label: string }[]
  /** null o '' = ninguna elegida todavía. */
  value: V | '' | null
  onChange: (value: V) => void
  disabled?: boolean
  /** Nombre del grupo de radios; por defecto, el id del Field. */
  name?: string
  /** lg = 48 px de alto, para pantallas de uso en el móvil (fichaje). */
  size?: 'md' | 'lg'
}) {
  const field = useFieldContext()
  const group = name ?? field?.id ?? 'segmented'

  return (
    <div
      role="radiogroup"
      id={field?.id}
      aria-labelledby={field?.labelId}
      aria-describedby={field?.describedBy}
      aria-invalid={field?.invalid || undefined}
      className={cx(
        'grid gap-1 rounded-control border border-border bg-bg p-1',
        disabled && 'opacity-60',
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => (
        <label
          key={option.value}
          className={cx(
            'relative flex items-center justify-center rounded-[calc(var(--radius-control)-2px)] px-3 text-center font-semibold text-secondary transition-colors',
            size === 'lg' ? 'h-11 text-base' : 'h-8 text-sm',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer hover:text-text',
            'has-checked:bg-surface has-checked:text-accent has-checked:shadow-card',
            'has-focus-visible:outline-2 has-focus-visible:outline-accent',
          )}
        >
          <input
            type="radio"
            name={group}
            value={option.value}
            checked={value === option.value}
            disabled={disabled}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </div>
  )
}
