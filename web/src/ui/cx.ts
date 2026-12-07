/** Une clases de Tailwind ignorando las vacías: cx('a', cond && 'b', null) → 'a b'. */
export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}
