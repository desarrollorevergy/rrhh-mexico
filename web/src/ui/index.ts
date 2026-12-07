/*
 * Biblioteca de componentes de la plataforma. Todo lo visual reutilizable vive aquí y se construye
 * solo con los tokens de styles/tokens.css. Las pantallas importan de 'ui', nunca de otro módulo.
 *
 * Antes de crear un componente nuevo en una pantalla, comprueba si alguno de estos lo resuelve; si no,
 * añádelo aquí con sus variantes y documenta para qué sirve.
 */
export { Alert, type AlertTone } from './Alert.tsx'
export { Avatar } from './Avatar.tsx'
export { Badge, Folio, type Tone } from './Badge.tsx'
export { Button, type ButtonProps } from './Button.tsx'
export { Card, CardTitle, EmptyState, SideCard } from './Card.tsx'
export { ComboBox, type ComboBoxOption } from './ComboBox.tsx'
export {
  buttonClasses,
  CARD,
  controlClasses,
  initialsOf,
  LABEL_CLASS,
  type ButtonSize,
  type ButtonStyle,
  type ButtonVariant,
} from './classes.ts'
export { DatePicker, DateRangePicker } from './DatePicker.tsx'
export { DetailRow, DetailSection, TextSection, type DetailKind } from './DescriptionList.tsx'
export { Dialog } from './Dialog.tsx'
export { Field, Input, Select, Textarea } from './Field.tsx'
export { formatDate, formatMoment } from './format.ts'
export { ListRow } from './ListRow.tsx'
export { cx } from './cx.ts'
export { DataTable, type Column, type SortDirection } from './DataTable.tsx'
export { Eyebrow, Page, PageHeader } from './Page.tsx'
export { PopoverPanel, PopoverTrigger } from './Popover.tsx'
export { ProgressSteps, ProgressTimeline, type ProgressItem, type ProgressState } from './Progress.tsx'
export { RequestHeader } from './RequestHeader.tsx'
export { SegmentedControl } from './SegmentedControl.tsx'
export { DetailSkeleton, ListSkeleton, PageSkeleton, Skeleton } from './Skeleton.tsx'
export { FilterSelect, PendingPill, ResultCount, SearchBox, Toolbar } from './Toolbar.tsx'
export { useConfirm, type ConfirmOptions } from './useConfirm.tsx'
