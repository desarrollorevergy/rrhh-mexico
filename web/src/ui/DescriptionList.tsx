import type { ReactNode } from 'react'
import { CardTitle } from './Card.tsx'
import { cx } from './cx.ts'

/**
 * Datos de un registro en pares etiqueta–valor (expediente, detalle de una solicitud).
 *
 *   <DetailSection title="Datos laborales">
 *     <DetailRow label="Puesto" value={…} />
 *     <DetailRow label="Email empresa" value={…} kind="email" />
 *   </DetailSection>
 *
 * La fila se adapta al ancho de su sección (consulta de contenedor), no al de la pantalla:
 *   ≥ 24rem: etiqueta y valor en dos columnas alineadas a la izquierda.
 *   más estrecha (móvil, o una de dos columnas junto a un panel lateral): etiqueta encima del valor.
 * Así un valor largo usa todo su ancho en lugar de partirse en tres renglones pegado al borde.
 * Sin valor se muestra una raya, como en un expediente en papel sin rellenar.
 */
export function DetailSection({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx('@container', className)}>
      {title && <CardTitle className="border-b border-border pb-2">{title}</CardTitle>}
      <dl>{children}</dl>
    </section>
  )
}

export type DetailKind = 'text' | 'mono' | 'email'

/** Corte permitido tras la arroba: «ana.lopez@ / demo.example.test» y no a mitad de palabra. */
function emailWithBreak(value: string): ReactNode {
  const at = value.indexOf('@')
  if (at < 0) return value
  return (
    <>
      {value.slice(0, at + 1)}
      <wbr />
      {value.slice(at + 1)}
    </>
  )
}

export function DetailRow({ label, value, kind = 'text' }: { label: string; value: ReactNode; kind?: DetailKind }) {
  const empty = value === null || value === undefined || value === ''
  return (
    <div className="grid grid-cols-1 gap-0.5 border-b border-border py-2 last:border-0 @sm:grid-cols-[minmax(7rem,38%)_1fr] @sm:items-baseline @sm:gap-x-4 @sm:py-2.5">
      <dt className="text-xs text-muted @sm:text-sm">{label}</dt>
      <dd
        className={cx(
          'min-w-0 text-sm font-medium break-words',
          empty ? 'text-faint' : 'text-text',
          kind === 'mono' && 'font-mono',
        )}
      >
        {empty ? '—' : kind === 'email' && typeof value === 'string' ? emailWithBreak(value) : value}
      </dd>
    </div>
  )
}

/** Bloque de texto largo del detalle (motivo, requisitos). */
export function TextSection({ title, text }: { title: string; text: string }) {
  return (
    <section>
      <CardTitle className="border-b border-border pb-2">{title}</CardTitle>
      <p className="mt-3 text-sm whitespace-pre-wrap">{text}</p>
    </section>
  )
}
