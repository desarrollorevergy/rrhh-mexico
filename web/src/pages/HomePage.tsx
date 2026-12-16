import { CircleCheck, ChevronRight, ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/authContext.ts'
import {
  entryPath,
  isModuleAvailable,
  isModuleVisible,
  MODULE_GROUPS,
  MODULES,
  visibleShortcuts,
  type AppModule,
  type ModuleShortcut,
} from '../navigation/modules.ts'
import { useSite } from '../site/sites.ts'
import { Alert, Badge, CARD, cx, Page, PageHeader, Skeleton } from '../ui/index.ts'
import { AnnouncementsSummary } from './home/AnnouncementsSummary.tsx'
import { CalendarSummary } from './home/CalendarSummary.tsx'
import { BrandIcon, Tile } from './home/Tile.tsx'
import { usePendingWork, type PendingWork } from './home/usePendingWork.ts'

export function HomePage() {
  // La carcasa no muestra ninguna pantalla sin sede elegida (AppShell): aquí siempre la hay.
  const { site } = useSite()
  return <Dashboard siteName={site?.name ?? ''} />
}

const SECTION_TITLE = 'text-overline text-secondary uppercase'

/**
 * Inicio, en este orden:
 *   1. «Pendiente de ti»: bandejas con trabajo esperando (solo quien decide algo).
 *   2. «Accesos rápidos»: tareas frecuentes que inicia uno (fichar, pedir vacante…), de modules.ts.
 *   3. «Calendario»: próximo pago de nómina y siguientes fechas (pagos, cortes, festivos, eventos).
 *   4. «Comunicados»: avisos y noticias vigentes de RRHH, fijados primero.
 *   5. «Módulos», por grupos: solo en móvil y tableta (<1024 px). En escritorio la barra lateral ya
 *      lista los módulos y repetirlos aquí solo alargaría la pantalla.
 */
function Dashboard({ siteName }: { siteName: string }) {
  const user = useAuth()
  const pending = usePendingWork(user)
  const firstName = user.name.trim().split(/\s+/)[0] ?? user.name
  // La fecha se fija al montar el panel: no cambia en cada renderizado.
  const [now] = useState(() => new Date())
  const date = now.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' })
  const today = date.charAt(0).toUpperCase() + date.slice(1)
  const shortcuts = visibleShortcuts(user)
  const groups = MODULE_GROUPS.map((group) => ({
    ...group,
    modules: MODULES.filter((module) => module.group === group.id && isModuleVisible(module, user)),
  })).filter((group) => group.modules.length > 0)

  return (
    <Page width="wide" className="gap-8">
      <PageHeader eyebrow={`RECURSOS HUMANOS ${siteName.toUpperCase()}`} title={`Hola, ${firstName}`} subtitle={today} />

      {pending.applies && (
        <section aria-labelledby="pending-title" className="flex flex-col gap-3">
          <h2 id="pending-title" className={SECTION_TITLE}>
            Pendiente de ti
          </h2>
          {pending.items === null ? (
            <PendingSkeleton />
          ) : pending.items.length === 0 ? (
            <div className={cx(CARD, 'flex items-center gap-3 px-5 py-4 text-sm')}>
              <CircleCheck size={22} aria-hidden="true" className="shrink-0 text-success-ink" />
              <p>
                <span className="font-semibold">Estás al día.</span> <span className="text-muted">No tienes nada pendiente en tus bandejas.</span>
              </p>
            </div>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {pending.items.map((item) => (
                <li key={item.key}>
                  <PendingCard item={item} />
                </li>
              ))}
            </ul>
          )}
          {pending.failed && (
            <Alert tone="warning" size="sm">
              No se pudo consultar alguna bandeja; entra al módulo para revisarla.
            </Alert>
          )}
        </section>
      )}

      {shortcuts.length > 0 && (
        <section aria-labelledby="shortcuts-title" className="flex flex-col gap-3">
          <h2 id="shortcuts-title" className={SECTION_TITLE}>
            Accesos rápidos
          </h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
            {shortcuts.map((shortcut) => (
              <li key={shortcut.to}>
                <ShortcutLink shortcut={shortcut} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {user.hasDatabase && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start lg:gap-6">
          <CalendarSummary titleClass={SECTION_TITLE} />
          <AnnouncementsSummary titleClass={SECTION_TITLE} />
        </div>
      )}

      {groups.map((group) => (
        <section key={group.id} aria-labelledby={`modules-${group.id}`} className="flex flex-col gap-3 lg:hidden">
          <h2 id={`modules-${group.id}`} className={SECTION_TITLE}>
            {group.label}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {group.modules.map((module) => (
              <li key={module.num}>
                <ModuleTile module={module} available={isModuleAvailable(module, user)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Page>
  )
}

/** Acceso rápido: una tarea, con su icono y su nombre en una línea. Compacto: caben 4 por fila. */
function ShortcutLink({ shortcut }: { shortcut: ModuleShortcut }) {
  return (
    <Link
      to={shortcut.to}
      className={cx(
        CARD,
        'flex min-h-12 items-center gap-2.5 px-3 py-2 text-sm font-semibold text-text hover:border-accent hover:bg-accent-soft focus-visible:outline-2 focus-visible:outline-accent',
      )}
    >
      {/* Mismo icono con el degradado de marca que la selección de sede y los módulos (decisión del usuario, 2026-12-07). */}
      <BrandIcon icon={shortcut.icon} size="sm" />
      <span className="min-w-0 leading-tight">{shortcut.label}</span>
    </Link>
  )
}

/** Bandeja con trabajo: cifra y qué es en una línea, el módulo debajo. Compacta para que en móvil no empuje los accesos rápidos. */
function PendingCard({ item }: { item: PendingWork }) {
  const Icon = item.module.icon
  const [singular, plural] = item.label
  return (
    <Link
      to={item.to}
      className={cx(
        CARD,
        'group flex h-full items-center gap-3 px-4 py-3 hover:border-warning-line hover:bg-warning-subtle focus-visible:outline-2 focus-visible:outline-accent',
      )}
    >
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning-soft text-warning-ink">
        <Icon size={18} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-secondary">
          <span className="mr-1 text-lg leading-none font-bold text-text tabular-nums">{item.count}</span>
          {item.count === 1 ? singular : plural}
        </span>
        <span className="block text-xs text-muted">{item.module.title}</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-muted transition-transform group-hover:translate-x-0.5" />
    </Link>
  )
}

function PendingSkeleton() {
  return (
    <div role="status" aria-busy="true" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      <span className="sr-only">Consultando tus bandejas…</span>
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className={cx(CARD, 'flex items-center gap-3 px-4 py-3')}>
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </div>
      ))}
    </div>
  )
}

/** Acceso a un módulo: icono de marca, nombre y una línea de descripción. Sin numeración interna. */
function ModuleTile({ module, available }: { module: AppModule; available: boolean }) {
  const user = useAuth()
  const badge = !available ? (
    <Badge tone="neutral">Pronto</Badge>
  ) : (
    module.external && <ExternalLink size={14} aria-label="(aplicación externa)" className="shrink-0 text-muted" />
  )

  return (
    <Tile
      icon={module.icon}
      title={module.title}
      description={module.description}
      badge={badge}
      to={available && !module.external ? entryPath(module, user) : undefined}
      href={available && module.external ? module.path : undefined}
    />
  )
}
