import { parseDate, type CalendarDate } from '@internationalized/date'
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import {
  DatePicker as AriaDatePicker,
  DateRangePicker as AriaDateRangePicker,
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  CalendarGridBody,
  CalendarGridHeader,
  CalendarHeaderCell,
  DateInput,
  DateSegment,
  Dialog as AriaDialog,
  Group,
  Heading,
  Popover,
  RangeCalendar,
} from 'react-aria-components'
import { cx } from './cx.ts'
import { useFieldContext } from './fieldContext.ts'

/*
 * Fechas del sistema. Los valores entran y salen como texto ISO («2026-12-07», '' = vacío), igual
 * que un <input type="date">, así que sustituyen a uno sin tocar la lógica de la pantalla.
 *
 * - Se escribe por partes (día / mes / año, en el orden de es-MX) o se elige en el calendario.
 * - La semana empieza en lunes, como la semana laboral (lunes a sábado) del Parte de Horas.
 * - Van dentro de <Field>: toman de él la etiqueta, la ayuda, el error y si es obligatorio.
 * - Dentro de un <Dialog>, el calendario se pinta dentro de la ventana (ver Dialog.tsx).
 * Construidos sobre React Aria Components; el idioma lo fija <I18nProvider locale="es-MX"> (main.tsx).
 */

const toDate = (value: string | null | undefined): CalendarDate | null => (value ? parseDate(value) : null)

/** Caja con el aspecto de un control (como controlClasses), para la fecha escrita y el botón del calendario. */
function groupClasses(size: 'md' | 'lg', invalid: boolean) {
  return cx(
    'flex w-full items-center rounded-control border bg-surface pl-3 text-text',
    'focus-within:outline-2 focus-within:outline-accent',
    'data-disabled:cursor-not-allowed data-disabled:bg-disabled data-disabled:text-disabled-ink',
    invalid ? 'border-danger' : 'border-border-strong',
    size === 'lg' ? 'h-11 text-base' : 'h-10 text-sm',
  )
}

function Segments({ slot }: { slot?: 'start' | 'end' }) {
  return (
    <DateInput slot={slot} className="flex tabular-nums">
      {(segment) => (
        <DateSegment
          segment={segment}
          className={cx(
            'rounded-sm px-px outline-none',
            'focus:bg-primary focus:text-on-primary',
            'data-placeholder:text-faint',
            segment.type === 'literal' && 'px-0 text-muted',
          )}
        />
      )}
    </DateInput>
  )
}

function CalendarButton() {
  return (
    <AriaButton
      aria-label="Abrir calendario"
      className="ml-auto flex h-full w-10 shrink-0 cursor-pointer items-center justify-center rounded-r-control text-muted outline-none hover:text-text focus-visible:bg-accent-soft disabled:cursor-not-allowed"
    >
      <CalendarDays size={18} aria-hidden="true" />
    </AriaButton>
  )
}

function CalendarPopover({ children }: { children: ReactNode }) {
  return (
    <Popover offset={4} placement="bottom start" className="rounded-card border border-border bg-surface text-text shadow-overlay outline-none">
      <AriaDialog className="p-3 outline-none">{children}</AriaDialog>
    </Popover>
  )
}

function CalendarHeader() {
  const nav =
    'flex size-8 cursor-pointer items-center justify-center rounded-control text-secondary outline-none hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent'
  return (
    <header className="mb-2 flex items-center gap-1">
      <AriaButton slot="previous" aria-label="Mes anterior" className={nav}>
        <ChevronLeft size={18} aria-hidden="true" />
      </AriaButton>
      <Heading className="flex-1 text-center text-sm font-semibold first-letter:uppercase" />
      <AriaButton slot="next" aria-label="Mes siguiente" className={nav}>
        <ChevronRight size={18} aria-hidden="true" />
      </AriaButton>
    </header>
  )
}

const CELL = cx(
  'flex size-9 cursor-pointer items-center justify-center rounded-control text-sm tabular-nums outline-none',
  'hover:bg-accent-soft data-outside-month:hidden',
  'data-disabled:cursor-default data-disabled:text-disabled-ink data-disabled:hover:bg-transparent',
  'data-unavailable:text-disabled-ink data-unavailable:line-through',
  'data-focus-visible:outline-2 data-focus-visible:outline-accent',
  // Hoy, en el color de acción salvo si está elegido (ahí manda el texto sobre el fondo de la selección).
  'data-today:font-bold not-data-selected:data-today:text-accent',
)

/** Rejilla del mes: iniciales de los días y celdas. `cellClassName` añade cómo se ve lo elegido. */
function MonthGrid({ cellClassName }: { cellClassName: string }) {
  return (
    <CalendarGrid weekdayStyle="short" className="border-separate border-spacing-y-0.5">
      <CalendarGridHeader>
        {(day) => <CalendarHeaderCell className="pb-1 text-xs font-semibold text-muted first-letter:uppercase">{day}</CalendarHeaderCell>}
      </CalendarGridHeader>
      <CalendarGridBody>{(date) => <CalendarCell date={date} className={cx(CELL, cellClassName)} />}</CalendarGridBody>
    </CalendarGrid>
  )
}

export function DatePicker({
  value,
  onChange,
  min,
  max,
  controlSize = 'md',
  disabled = false,
}: {
  /** ISO («2026-12-07») o '' si está vacío. */
  value: string
  onChange: (value: string) => void
  min?: string
  max?: string
  controlSize?: 'md' | 'lg'
  disabled?: boolean
}) {
  const field = useFieldContext()
  const invalid = field?.invalid ?? false
  return (
    <AriaDatePicker
      aria-labelledby={field?.labelId}
      aria-describedby={field?.describedBy}
      isRequired={field?.required}
      isInvalid={invalid}
      isDisabled={disabled}
      value={toDate(value)}
      onChange={(date) => onChange(date ? date.toString() : '')}
      minValue={toDate(min)}
      maxValue={toDate(max)}
      firstDayOfWeek="mon"
      shouldForceLeadingZeros
    >
      <Group id={field?.id} className={groupClasses(controlSize, invalid)}>
        <Segments />
        <CalendarButton />
      </Group>
      <CalendarPopover>
        <Calendar firstDayOfWeek="mon">
          <CalendarHeader />
          <MonthGrid cellClassName="data-selected:bg-primary data-selected:font-semibold data-selected:text-on-primary" />
        </Calendar>
      </CalendarPopover>
    </AriaDatePicker>
  )
}

/** Periodo «desde – hasta» en un solo control: el calendario marca el tramo entero. */
export function DateRangePicker({
  start,
  end,
  onChange,
  min,
  max,
  controlSize = 'md',
  disabled = false,
}: {
  start: string
  end: string
  onChange: (range: { start: string; end: string }) => void
  min?: string
  max?: string
  controlSize?: 'md' | 'lg'
  disabled?: boolean
}) {
  const field = useFieldContext()
  const invalid = field?.invalid ?? false
  const startDate = toDate(start)
  const endDate = toDate(end)
  return (
    <AriaDateRangePicker
      aria-labelledby={field?.labelId}
      aria-describedby={field?.describedBy}
      isRequired={field?.required}
      isInvalid={invalid}
      isDisabled={disabled}
      value={startDate && endDate ? { start: startDate, end: endDate } : null}
      onChange={(range) => onChange(range ? { start: range.start.toString(), end: range.end.toString() } : { start: '', end: '' })}
      minValue={toDate(min)}
      maxValue={toDate(max)}
      firstDayOfWeek="mon"
      shouldForceLeadingZeros
    >
      <Group id={field?.id} className={groupClasses(controlSize, invalid)}>
        <Segments slot="start" />
        <span aria-hidden="true" className="px-2 text-muted">
          –
        </span>
        <Segments slot="end" />
        <CalendarButton />
      </Group>
      <CalendarPopover>
        <RangeCalendar firstDayOfWeek="mon">
          <CalendarHeader />
          {/* El tramo, en suave; los extremos, en el color de acción. */}
          <MonthGrid
            cellClassName={cx(
              'data-selected:rounded-none data-selected:bg-accent-soft-strong',
              'data-selection-start:rounded-l-control data-selection-start:bg-primary data-selection-start:text-on-primary',
              'data-selection-end:rounded-r-control data-selection-end:bg-primary data-selection-end:text-on-primary',
            )}
          />
        </RangeCalendar>
      </CalendarPopover>
    </AriaDateRangePicker>
  )
}
