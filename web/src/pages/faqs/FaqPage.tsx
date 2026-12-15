import { ChevronDown, Pencil, Plus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { apiGet } from '../../api/client.ts'
import { hasRole, useAuth } from '../../auth/authContext.ts'
import { Alert, Button, CARD, cx, EmptyState, ListSkeleton, Page, PageHeader, SearchBox, Toolbar } from '../../ui/index.ts'
import { FaqDialog } from './FaqDialog.tsx'

// Preguntas frecuentes de RRHH: las publica RRHH y las consultan todos con un buscador (decisión del usuario, 2026-12-15).

export interface Faq {
  id: number
  question: string
  answer: string
  updatedAt: string
}

/** Quita acentos y mayúsculas para buscar «nomina» y encontrar «Nómina». */
const normalize = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

export default function FaqPage() {
  const { roles } = useAuth()
  const canManage = hasRole(roles, 'rrhh')
  const [items, setItems] = useState<Faq[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  // undefined: cerrada · null: nueva · pregunta: editar.
  const [editing, setEditing] = useState<Faq | null | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    apiGet<Faq[]>('/api/faqs')
      .then((list) => {
        if (!cancelled) setItems(list)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'No se pudieron cargar las preguntas')
      })
    return () => {
      cancelled = true
    }
  }, [reload])

  const needle = normalize(query.trim())
  const filtered = useMemo(
    () => (items ?? []).filter((item) => !needle || normalize(`${item.question} ${item.answer}`).includes(needle)),
    [items, needle],
  )

  return (
    <Page>
      <PageHeader
        eyebrow="PREGUNTAS FRECUENTES"
        title="Preguntas frecuentes"
        subtitle="Respuestas de Recursos Humanos a las dudas más comunes."
        actions={
          canManage && (
            <Button onClick={() => setEditing(null)}>
              <Plus size={18} aria-hidden="true" />
              Nueva pregunta
            </Button>
          )
        }
      />

      <Toolbar>
        <SearchBox value={query} onChange={setQuery} placeholder="Escribe tu duda: nómina, vacaciones, incapacidad…" label="Buscar en las preguntas frecuentes" />
      </Toolbar>

      {error && <Alert tone="danger">{error}</Alert>}
      {items === null && !error && <ListSkeleton />}

      {items !== null &&
        (filtered.length === 0 ? (
          <EmptyState
            action={
              canManage && items.length === 0 ? (
                <Button variant="secondary" onClick={() => setEditing(null)}>
                  Publicar la primera
                </Button>
              ) : undefined
            }
          >
            {items.length === 0 ? 'Recursos Humanos aún no ha publicado preguntas frecuentes.' : 'Ninguna pregunta coincide con la búsqueda.'}
          </EmptyState>
        ) : (
          // La clave cambia con la búsqueda: al buscar se abren las que coinciden; sin búsqueda, todas cerradas.
          <ul key={needle ? 'buscando' : 'todas'} className={cx(CARD, 'flex flex-col divide-y divide-border')}>
            {filtered.map((item) => (
              <li key={item.id}>
                <details open={!!needle} className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                    <span className="min-w-0 flex-1 text-sm font-semibold">{item.question}</span>
                    <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="px-4 pb-4">
                    <p className="text-sm leading-relaxed whitespace-pre-wrap text-secondary">{item.answer}</p>
                    {canManage && (
                      <Button variant="ghost" size="sm" className="mt-2 -ml-2" onClick={() => setEditing(item)}>
                        <Pencil size={14} aria-hidden="true" />
                        Editar
                      </Button>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        ))}

      {items !== null && (
        <p className="text-sm text-muted">
          ¿No encuentras tu respuesta? Escribe a Recursos Humanos o usa el{' '}
          <Link to="/buzon-anonimo" className="font-semibold text-accent hover:underline">
            buzón de quejas y sugerencias
          </Link>
          .
        </p>
      )}

      {editing !== undefined && (
        <FaqDialog
          item={editing ?? undefined}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined)
            setReload((value) => value + 1)
          }}
        />
      )}
    </Page>
  )
}
