import { Check, ChevronDown } from 'lucide-react'
import { useMemo, useRef } from 'react'
import type { Key } from 'react-aria-components'
import {
  ComboBox as AriaComboBox,
  Button as AriaButton,
  Input as AriaInput,
  ListBox,
  ListBoxItem,
  Popover,
  useFilter,
} from 'react-aria-components'
import { controlClasses } from './classes.ts'
import { cx } from './cx.ts'
import { useFieldContext } from './fieldContext.ts'

export interface ComboBoxOption<K extends Key> {
  id: K
  /** Texto de la opción; es también lo que se busca al escribir. */
  label: string
  /** Segunda línea opcional (departamento, código…). También se busca. */
  description?: string
}

/**
 * Lista desplegable con buscador, para catálogos largos (analíticas, empleados, perfiles). Para pocas
 * opciones fijas (≤ 10) usa <Select>: se ve todo de un vistazo y en móvil abre el selector nativo.
 *
 * - Se abre al enfocar o pulsar la flecha; al escribir filtra sin distinguir mayúsculas ni acentos
 *   (al enfocar se selecciona el texto, así que escribir sustituye la opción elegida).
 * - Teclado: flechas para moverse, Intro para elegir, Esc para cerrar.
 * - Va dentro de <Field>: toma de él la etiqueta, la ayuda, el error y si es obligatorio.
 * - Dentro de un <Dialog>, la lista se pinta dentro de la ventana (ver Dialog.tsx).
 *
 * Construido sobre React Aria Components (comportamiento y accesibilidad); el aspecto es del sistema.
 */
export function ComboBox<K extends Key>({
  options,
  value,
  onChange,
  placeholder = 'Escribe para buscar…',
  emptyText = 'Sin resultados.',
  controlSize = 'md',
  disabled = false,
  id,
  className,
}: {
  options: ComboBoxOption<K>[]
  value: K | null
  /** Recibe null si se borra el texto y se sale del campo (deja el campo vacío). */
  onChange: (value: K | null) => void
  placeholder?: string
  emptyText?: string
  /** lg = táctil (44 px y 16 px de texto: sin zoom en iOS). */
  controlSize?: 'md' | 'lg'
  disabled?: boolean
  id?: string
  className?: string
}) {
  const field = useFieldContext()
  const { contains } = useFilter({ sensitivity: 'base' })
  const invalid = field?.invalid ?? false
  const selectedLabel = options.find((option) => option.id === value)?.label
  /** Instante de la última elección: al elegir, el campo recupera el foco y no hay que seleccionar el texto. */
  const pickedAt = useRef(0)
  // React Aria busca en el texto de la opción y pone ese mismo texto en el campo al elegir: el texto
  // es solo la etiqueta y la descripción se busca aparte (número de empleado, departamento…).
  const descriptions = useMemo(() => {
    const byLabel = new Map<string, string>()
    for (const option of options) {
      if (option.description) byLabel.set(option.label, `${byLabel.get(option.label) ?? ''} ${option.description}`)
    }
    return byLabel
  }, [options])

  return (
    <AriaComboBox
      aria-labelledby={field?.labelId}
      aria-describedby={field?.describedBy}
      isRequired={field?.required}
      isInvalid={invalid}
      isDisabled={disabled}
      selectedKey={value}
      onSelectionChange={(key) => {
        pickedAt.current = performance.now()
        onChange(key as K | null)
      }}
      defaultItems={options}
      defaultFilter={(text, input) => contains(text, input) || contains(descriptions.get(text) ?? '', input)}
      menuTrigger="focus"
      allowsEmptyCollection
      className={cx('relative', className)}
    >
      <AriaInput
        id={id ?? field?.id}
        placeholder={placeholder}
        // Con un valor ya elegido, escribir empieza una búsqueda nueva en lugar de añadirse al texto.
        // Solo si aún muestra la opción elegida: al abrirse la lista el campo recupera el foco y, si ya
        // se había escrito algo, volver a seleccionarlo lo borraría.
        onFocus={(event) => {
          if (performance.now() - pickedAt.current < 500) return
          if (event.currentTarget.value === selectedLabel) event.currentTarget.select()
        }}
        className={cx(
          controlClasses({ size: controlSize, invalid }),
          controlSize === 'lg' ? 'h-11' : 'h-10',
          'pr-10 text-ellipsis',
        )}
      />
      <AriaButton
        aria-label="Mostrar opciones"
        className="absolute inset-y-0 right-0 flex w-10 cursor-pointer items-center justify-center rounded-r-control text-muted hover:text-text disabled:cursor-not-allowed disabled:text-disabled-ink"
      >
        <ChevronDown size={18} aria-hidden="true" />
      </AriaButton>

      <Popover
        offset={4}
        className="w-(--trigger-width) overflow-hidden rounded-control border border-border bg-surface text-text shadow-overlay outline-none"
      >
        <ListBox<ComboBoxOption<K>>
          className="max-h-72 overflow-x-hidden overflow-y-auto py-1 outline-none"
          renderEmptyState={() => <p className="px-3 py-3 text-sm text-muted">{emptyText}</p>}
        >
          {(option) => (
            <ListBoxItem
              id={option.id}
              textValue={option.label}
              className={({ isFocused, isSelected }) =>
                cx(
                  'flex cursor-pointer items-start gap-2 px-3 py-2 text-sm outline-none',
                  isFocused && 'bg-accent-soft-strong',
                  isSelected ? 'font-semibold text-accent' : 'text-text',
                )
              }
            >
              {({ isSelected }) => (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block wrap-anywhere">{option.label}</span>
                    {option.description && <span className="block text-xs font-normal text-muted">{option.description}</span>}
                  </span>
                  {isSelected && <Check size={16} aria-hidden="true" className="mt-0.5 shrink-0" />}
                </>
              )}
            </ListBoxItem>
          )}
        </ListBox>
      </Popover>
    </AriaComboBox>
  )
}
