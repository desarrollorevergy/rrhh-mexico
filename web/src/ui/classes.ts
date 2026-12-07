import { cx } from './cx.ts'

// Clases de los componentes de 'ui' para los casos en que no se puede usar el componente
// (un <Link> con aspecto de botón, una tarjeta que es un enlace…). Si existe el componente, úsalo.

/** Superficie de tarjeta. */
export const CARD = 'rounded-card border border-border bg-surface shadow-card'

/** Etiqueta de un campo de formulario. */
export const LABEL_CLASS = 'text-xs font-semibold text-secondary'

/**
 * Botones del sistema. Una sola acción `primary` por zona (la que el usuario viene a hacer); el resto,
 * `secondary` o `ghost`. Las acciones destructivas usan `danger` (confirmación) o `danger-outline`
 * (disparador que abre la confirmación).
 */
export type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'danger-outline' | 'ghost'
export type ButtonSize = 'sm' | 'md' | 'lg'

const BASE =
  'inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-control text-center font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed'

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover disabled:bg-disabled disabled:text-disabled-ink',
  secondary:
    'border border-border bg-surface text-text hover:bg-accent-soft disabled:text-disabled-ink disabled:hover:bg-surface',
  success: 'bg-success text-white hover:bg-success-hover disabled:bg-disabled disabled:text-disabled-ink',
  danger: 'bg-danger text-white hover:bg-danger-hover disabled:bg-disabled disabled:text-disabled-ink',
  'danger-outline':
    'border border-danger-line bg-surface text-danger-ink hover:bg-danger-subtle disabled:text-disabled-ink disabled:hover:bg-surface',
  ghost: 'text-secondary hover:bg-accent-soft hover:text-text disabled:text-disabled-ink disabled:hover:bg-transparent',
}

/** sm: barras de herramientas y filas densas · md: por defecto · lg: acción principal en móvil. */
const SIZES: Record<ButtonSize, string> = {
  sm: 'min-h-8 px-3 py-1 text-sm',
  md: 'min-h-10 px-4 py-2 text-sm',
  lg: 'min-h-11 px-5 py-2.5 text-base',
}

const SQUARE: Record<ButtonSize, string> = {
  sm: 'size-8',
  md: 'size-10',
  lg: 'size-11',
}

export interface ButtonStyle {
  variant?: ButtonVariant
  size?: ButtonSize
  /** Ocupa todo el ancho del contenedor. */
  block?: boolean
  /** Botón cuadrado de solo icono (requiere `aria-label`). */
  square?: boolean
}

/** Clases de botón para lo que no es un <button>: enlaces de React Router o <a>. */
export function buttonClasses({ variant = 'primary', size = 'md', block = false, square = false }: ButtonStyle = {}): string {
  return cx(BASE, VARIANTS[variant], square ? SQUARE[size] : SIZES[size], block && 'w-full')
}


/** Clases de un control (input, select, textarea). `lg` = táctil: 44 px y 16 px de texto (sin zoom en iOS). */
export function controlClasses({ size = 'md', invalid = false }: { size?: 'md' | 'lg'; invalid?: boolean } = {}): string {
  return cx(
    'w-full rounded-control border bg-surface px-3 text-text placeholder:text-faint',
    'focus-visible:outline-2 focus-visible:outline-accent',
    'disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled-ink',
    invalid ? 'border-danger' : 'border-border-strong',
    size === 'lg' ? 'text-base' : 'text-sm',
  )
}

/** «Ana Karen López» → «AK». */
export function initialsOf(fullName: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean)
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '?'
}

