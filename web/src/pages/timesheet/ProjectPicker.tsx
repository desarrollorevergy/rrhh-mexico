import { useMemo } from 'react'
import { ComboBox } from '../../ui/index.ts'
import { projectLabel, type Project } from './api.ts'

interface Props {
  id: string
  projects: Project[]
  value: number | null
  onChange: (projectId: number) => void
  disabled?: boolean
}

/**
 * Analítica del fichaje y de la corrección de jornadas: son decenas, así que van en una lista con
 * buscador (código o nombre). Táctil (44 px): el fichaje se hace sobre todo desde el móvil.
 */
export function ProjectPicker({ id, projects, value, onChange, disabled = false }: Props) {
  const options = useMemo(() => projects.map((project) => ({ id: project.id, label: projectLabel(project) })), [projects])
  return (
    <ComboBox
      id={id}
      options={options}
      value={value}
      // La analítica es obligatoria: borrar el texto no deja la jornada sin analítica.
      onChange={(projectId) => {
        if (projectId !== null) onChange(projectId)
      }}
      disabled={disabled}
      controlSize="lg"
      placeholder="Busca por código o nombre"
      emptyText="Ninguna analítica coincide con la búsqueda."
    />
  )
}
