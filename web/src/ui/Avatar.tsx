import { initialsOf } from './classes.ts'
import { cx } from './cx.ts'

const SIZES = {
  xs: 'size-8 text-xs',
  sm: 'size-9 text-xs',
  md: 'size-14 text-lg',
  lg: 'size-16 text-xl',
} as const

/** Avatar con las iniciales; hará de fotografía hasta que se puedan subir archivos. Es decorativo: el nombre va al lado. */
export function Avatar({ name, size = 'sm', className }: { name: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx('bg-brand-gradient flex shrink-0 items-center justify-center rounded-full font-bold text-white', SIZES[size], className)}
    >
      {initialsOf(name)}
    </span>
  )
}
