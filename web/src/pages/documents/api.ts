import type { LucideIcon } from 'lucide-react'
import { FilePenLine, ScrollText } from 'lucide-react'
import { apiDelete, apiGet, apiPost, apiPut } from '../../api/client.ts'

// Formatos y políticas de RRHH: los publica RRHH y los consultan todos (decisión del usuario, 2026-12-15).
// Por ahora son enlaces (SharePoint u OneDrive) hasta tener Azure Blob Storage.

export type DocumentType = 'formato' | 'politica'

export interface HrDocument {
  id: number
  type: DocumentType
  title: string
  description: string | null
  url: string
  updatedAt: string
}

export interface DocumentInput {
  type: DocumentType
  title: string
  description: string
  url: string
}

export const documentsApi = {
  list: () => apiGet<HrDocument[]>('/api/documents'),
  create: (body: DocumentInput) => apiPost<HrDocument>('/api/documents', body),
  update: (id: number, body: DocumentInput) => apiPut<HrDocument>(`/api/documents/${id}`, body),
  remove: (id: number) => apiDelete<{ outcome: 'deleted' }>(`/api/documents/${id}`),
}

/** `tile`: fondo y color del icono de cada tipo. */
export const TYPE_META: Record<DocumentType, { label: string; plural: string; hint: string; icon: LucideIcon; tile: string }> = {
  formato: {
    label: 'Formato',
    plural: 'Formatos',
    hint: 'Plantillas para llenar y entregar a Recursos Humanos.',
    icon: FilePenLine,
    tile: 'bg-success-soft text-success-ink',
  },
  politica: {
    label: 'Política',
    plural: 'Políticas',
    hint: 'Normas y reglamentos de la empresa para consultar.',
    icon: ScrollText,
    tile: 'bg-accent-soft text-accent',
  },
}

export const TYPE_OPTIONS: readonly { value: DocumentType; label: string }[] = [
  { value: 'formato', label: 'Formato' },
  { value: 'politica', label: 'Política' },
]

/** «15 dic 2026, 12:08». */
export function updatedLabel(moment: string): string {
  const date = new Date(moment)
  const day = date.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '')
  const time = date.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })
  return `${day}, ${time}`
}

/**
 * Enlace que descarga el archivo en lugar de abrirlo, o null si no se puede. SharePoint y OneDrive
 * para empresas descargan con el parámetro download=1; en otros sitios solo se ofrece «Ver».
 */
export function downloadUrl(link: string): string | null {
  try {
    const url = new URL(link)
    if (!url.hostname.endsWith('.sharepoint.com')) return null
    url.searchParams.set('download', '1')
    return url.toString()
  } catch {
    return null
  }
}
