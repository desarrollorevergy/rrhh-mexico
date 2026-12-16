import {
  BookOpen,
  BriefcaseBusiness,
  Calendar,
  CalendarPlus,
  CalendarDays,
  CalendarOff,
  CalendarRange,
  CircleDollarSign,
  ClipboardCheck,
  Clock,
  FilePlus,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  IdCard,
  Laptop,
  BookUser,
  CircleHelp,
  FolderOpen,
  LogOut,
  Megaphone,
  MessageSquare,
  MessageSquarePlus,
  Network,
  Scale,
  UserMinus,
  UserPlus,
  UserRoundPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { hasRole, type Role } from '../auth/authContext.ts'

/**
 * Pantalla de un módulo con entrada propia en la navegación (barra lateral en escritorio, barra
 * inferior en móvil). Es la ÚNICA definición: la barra lateral, las migas y el menú del módulo salen de aquí.
 */
export interface ModuleSection {
  to: string
  label: string
  icon: LucideIcon
  /** Roles que la ven; sin `roles`, todos los que entran al módulo. La API vuelve a comprobarlo. */
  roles?: Role[]
  /** true = activa solo con la ruta exacta (la pantalla índice del módulo). */
  end?: boolean
  /**
   * Roles para los que esta pantalla es la de entrada al módulo (su bandeja de trabajo), aunque no
   * sea la primera de la lista. Ej.: RRHH entra a Bajas por «Revisión», no por «Mis solicitudes».
   */
  entryFor?: Role[]
}

/**
 * Grupo de la navegación. Se ordena por para quién es el trabajo:
 *   personal: lo que cada colaborador usa para sí (fichar, vacaciones, su ficha, su perfil, comunicados…).
 *   gestion: procesos que lleva RRHH con responsables y otras áreas.
 *   config: catálogos compartidos por varios módulos (festivos).
 *   ayuda: a dónde acudir con una duda o un problema: directorio, preguntas frecuentes y buzón (decisión del usuario, 2026-12-15).
 */
export type ModuleGroup = 'personal' | 'gestion' | 'config' | 'ayuda'

export const MODULE_GROUPS: { id: ModuleGroup; label: string }[] = [
  { id: 'personal', label: 'Mi espacio' },
  { id: 'gestion', label: 'Gestión de personal' },
  { id: 'ayuda', label: 'Ayuda' },
  // Catálogos que mantiene un área y usan varios módulos (festivos; más adelante, analíticas).
  // Va al final de la barra (decisión del usuario, 2026-12-15).
  { id: 'config', label: 'Configuración' },
]

/**
 * Acceso rápido del inicio: una tarea frecuente («Fichar», «Pedir vacante»), no un módulo. Las
 * bandejas con trabajo pendiente ya salen en «Pendiente de ti»; aquí van las tareas que inicia uno.
 */
export interface ModuleShortcut {
  label: string
  to: string
  icon: LucideIcon
  /** Roles que lo ven; sin `roles`, todos los que ven el módulo. */
  roles?: Role[]
}

export interface AppModule {
  /** Número del módulo en CLAUDE.md («01»…«10»); las pantallas de configuración usan «cfg-…» y las de consulta general su nombre («calendario»). */
  num: string
  group: ModuleGroup
  title: string
  description: string
  icon: LucideIcon
  /** Ruta del módulo dentro de la app, o URL completa si `external`. */
  path: string
  /** true = aplicación externa: la tarjeta redirige a `path` y no depende de nuestra base de datos. */
  external?: boolean
  /** false = aún no construido: la tarjeta avisa «próximamente» y no navega. */
  available: boolean
  /**
   * Roles que ven la tarjeta en el inicio; sin `roles`, todos (cualquier colaborador).
   * El administrador ve todas, salvo con «Ver como». La API vuelve a comprobar el acceso.
   */
  roles?: Role[]
  /** Pantallas con entrada propia en la navegación. Sin `sections`, el módulo es una sola pantalla. */
  sections?: ModuleSection[]
  /** Texto para quien entra al módulo sin ninguna pantalla visible para su rol. */
  noAccess?: string
  /** Tareas frecuentes que se ofrecen como acceso rápido en el inicio. */
  shortcuts?: ModuleShortcut[]
}

/** Pantallas del módulo que ve este usuario. */
export function visibleSections(module: AppModule, user: { roles: Role[] }): ModuleSection[] {
  return (module.sections ?? []).filter((section) => section.roles === undefined || hasRole(user.roles, ...section.roles))
}

/**
 * Pantalla por la que entra este usuario al módulo: la primera marcada `entryFor` con uno de sus roles
 * o, si no hay, la primera que ve. La usan la barra lateral, las migas, el inicio y la raíz del módulo.
 */
export function entrySection(module: AppModule, user: { roles: Role[] }): ModuleSection | undefined {
  const sections = visibleSections(module, user)
  return sections.find((section) => section.entryFor && hasRole(user.roles, ...section.entryFor)) ?? sections[0]
}

/** Ruta de entrada al módulo para este usuario. */
export function entryPath(module: AppModule, user: { roles: Role[] }): string {
  return entrySection(module, user)?.to ?? module.path
}

/** Accesos rápidos que ve este usuario, en el orden de los grupos y de los módulos. */
export function visibleShortcuts(user: { roles: Role[]; hasDatabase: boolean }): ModuleShortcut[] {
  return MODULE_GROUPS.flatMap((group) =>
    MODULES.filter((module) => module.group === group.id && isModuleAvailable(module, user)).flatMap((module) =>
      (module.shortcuts ?? []).filter((shortcut) => shortcut.roles === undefined || hasRole(user.roles, ...shortcut.roles)),
    ),
  )
}

/** Módulo al que pertenece una ruta («/contratacion/277» → Contratación). */
export function moduleOfPath(pathname: string): AppModule | undefined {
  return MODULES.find((module) => !module.external && (pathname === module.path || pathname.startsWith(`${module.path}/`)))
}

/** Pantalla del módulo que corresponde a una ruta, si la hay. */
export function sectionOfPath(module: AppModule, pathname: string): ModuleSection | undefined {
  // La más específica primero: «/vacaciones/saldos» antes que «/vacaciones».
  return [...(module.sections ?? [])]
    .sort((a, b) => b.to.length - a.to.length)
    .find((section) => (section.end ? pathname === section.to : pathname === section.to || pathname.startsWith(`${section.to}/`)))
}

/** ¿Se muestra la tarjeta a este usuario? Cada rol ve solo lo que puede usar (decisión del usuario, 2026-12-03). */
export function isModuleVisible(module: AppModule, user: { roles: Role[] }): boolean {
  return module.roles === undefined || hasRole(user.roles, ...module.roles)
}

/** ¿Puede entrar ya este usuario al módulo? */
export function isModuleAvailable(module: AppModule, user: { roles: Role[]; hasDatabase: boolean }): boolean {
  if (!isModuleVisible(module, user) || !module.available) return false
  // Sin base de datos en el servidor ningún módulo propio puede funcionar todavía.
  return module.external === true || user.hasDatabase
}

// Catálogo de los 10 módulos (numeración de CLAUDE.md) y las pantallas de configuración.
export const MODULES: AppModule[] = [
  {
    num: 'calendario',
    group: 'personal',
    title: 'Calendario',
    description: 'Pagos de nómina, cortes de incidencias, festivos y fechas de RRHH.',
    icon: CalendarRange,
    path: '/calendario',
    available: true,
    // Lo ven todos; RRHH añade y edita fechas desde la misma pantalla (decisión del usuario, 2026-12-15).
  },
  {
    num: 'comunicados',
    group: 'personal',
    title: 'Comunicados',
    description: 'Avisos y noticias de Recursos Humanos.',
    icon: Megaphone,
    path: '/comunicados',
    available: true,
    // Los publica solo RRHH y los ven todos (decisión del usuario, 2026-12-15).
    shortcuts: [{ label: 'Publicar comunicado', to: '/comunicados/nuevo', icon: Megaphone, roles: ['rrhh'] }],
  },
  {
    num: 'documentos',
    group: 'personal',
    title: 'Formatos y políticas',
    description: 'Formatos para llenar y políticas de la empresa.',
    icon: FolderOpen,
    path: '/documentos',
    available: true,
    // Los publica solo RRHH (enlaces de SharePoint u OneDrive) y los ven todos (decisión del usuario, 2026-12-15).
  },
  // «Ayuda» va en orden alfabético (decisión del usuario, 2026-12-15): Buzón, Directorio, Organigrama, Preguntas frecuentes.
  {
    num: '10',
    group: 'ayuda',
    title: 'Buzón de Quejas',
    description: 'Canal confidencial y anónimo para quejas y sugerencias.',
    icon: MessageSquare,
    path: '/buzon',
    available: true,
    // El formulario anónimo es una página pública (sin sesión), fuera de la carcasa.
    shortcuts: [{ label: 'Enviar queja o sugerencia', to: '/buzon-anonimo', icon: MessageSquarePlus }],
  },
  {
    num: 'directorio',
    group: 'ayuda',
    title: 'Directorio',
    description: 'Contacto de empresa de los colaboradores.',
    icon: BookUser,
    path: '/directorio',
    available: true,
    // Solo datos laborales de los activos; nada personal (decisión del usuario, 2026-12-15).
  },
  {
    num: 'organigrama',
    group: 'ayuda',
    title: 'Organigrama',
    description: 'Estructura de responsables y cadenas de responsabilidad.',
    icon: Network,
    path: '/organigrama',
    available: true,
    // Sale del responsable de cada ficha activa; lo ven todos y RRHH lo edita (decisión del usuario, 2026-12-15).
  },
  {
    num: 'preguntas',
    group: 'ayuda',
    title: 'Preguntas frecuentes',
    description: 'Respuestas de RRHH a las dudas más comunes.',
    icon: CircleHelp,
    path: '/preguntas',
    available: true,
    // Las publica RRHH y las consultan todos con un buscador (decisión del usuario, 2026-12-15).
  },
  {
    num: '01',
    group: 'personal',
    title: 'Parte de Horas',
    description: 'Registro diario de fichaje con validación semanal del supervisor.',
    icon: Clock,
    path: '/parte-horas',
    available: true,
    sections: [
      { to: '/parte-horas', end: true, label: 'Fichar', icon: Clock },
      { to: '/parte-horas/semana', label: 'Mi semana', icon: CalendarDays },
      // Para quien tiene gente a su cargo y para el administrador.
      { to: '/parte-horas/equipo', label: 'Supervisión', icon: ClipboardCheck, roles: ['supervisor'] },
      // RRHH: semanas aprobadas y CSV de nómina.
      { to: '/parte-horas/nomina', label: 'Nómina', icon: FileSpreadsheet, roles: ['rrhh'] },
    ],
    shortcuts: [
      { label: 'Fichar', to: '/parte-horas', icon: Clock },
      { label: 'Mi semana', to: '/parte-horas/semana', icon: CalendarDays },
    ],
  },
  {
    num: '02',
    group: 'gestion',
    title: 'Contratación',
    description: 'Proceso de reclutamiento, de la requisición a la contratación.',
    icon: UserPlus,
    path: '/contratacion',
    available: true,
    // Responsables, RRHH y Dirección; el colaborador sin otro rol no tiene acceso (confirmado el 2026-11-17).
    roles: ['supervisor', 'rrhh', 'direccion'],
    sections: [
      // El responsable y RRHH piden vacantes y siguen las suyas.
      { to: '/contratacion/mias', label: 'Mis solicitudes', icon: FileText, roles: ['supervisor', 'rrhh'] },
      // RRHH y Dirección ven todas y deciden.
      { to: '/contratacion/revision', label: 'Revisión', icon: ClipboardCheck, roles: ['rrhh', 'direccion'], entryFor: ['rrhh', 'direccion'] },
      // RRHH: vacantes autorizadas en las que busca, evalúa y contrata candidatos.
      { to: '/contratacion/abiertas', label: 'Vacantes abiertas', icon: Users, roles: ['rrhh'] },
    ],
    noAccess: 'Este módulo es para responsables, RRHH y Dirección.',
    shortcuts: [{ label: 'Pedir vacante', to: '/contratacion/nueva', icon: FilePlus, roles: ['supervisor', 'rrhh'] }],
  },
  {
    num: '03',
    group: 'gestion',
    title: 'Solicitudes de Baja',
    description: 'Desvinculación con validación de adeudos y encuesta de salida.',
    icon: LogOut,
    path: '/bajas',
    available: true,
    // El colaborador sin otro rol no tiene acceso (confirmado el 2026-11-17).
    roles: ['supervisor', 'rrhh', 'direccion', 'controlling', 'almacen', 'it'],
    sections: [
      // Responsable (su equipo directo) y RRHH: crear y seguir las suyas.
      { to: '/bajas/mias', label: 'Mis solicitudes', icon: FileText, roles: ['supervisor', 'rrhh'] },
      // RRHH (todas) y Dirección (despidos).
      { to: '/bajas/revision', label: 'Revisión', icon: ClipboardCheck, roles: ['rrhh', 'direccion'], entryFor: ['rrhh', 'direccion'] },
      { to: '/bajas/adeudos', label: 'Adeudos', icon: Wallet, roles: ['controlling', 'almacen'] },
      { to: '/bajas/it', label: 'IT', icon: Laptop, roles: ['it'] },
    ],
    noAccess: 'Este módulo es para responsables, RRHH, Dirección, Controlling, Almacén e IT.',
    shortcuts: [{ label: 'Solicitar baja', to: '/bajas/nueva', icon: UserMinus, roles: ['supervisor', 'rrhh'] }],
  },
  {
    num: '04',
    group: 'gestion',
    title: 'ATS',
    description: 'Sistema de seguimiento de candidatos de Revergy.',
    icon: FileText,
    // Aplicación externa: la tarjeta solo redirige allí (decisión del usuario, 2026-12-03).
    path: 'https://ats.revergy-group.com/',
    external: true,
    available: true,
    // Herramienta de reclutamiento de RRHH (decisión del usuario, 2026-12-03).
    roles: ['rrhh'],
  },
  {
    num: '05',
    group: 'gestion',
    title: 'Onboarding',
    description: 'Inducción digital con seguimiento de progreso.',
    icon: GraduationCap,
    path: '/onboarding',
    available: true,
    // Etapa 1: solo RRHH (catálogo de materiales). Con «Mi onboarding» (etapa 3) pasará a todos.
    roles: ['rrhh'],
  },
  {
    num: '06',
    group: 'gestion',
    title: 'Recibos de Nómina',
    description: 'Distribución automatizada de recibos por correo electrónico.',
    icon: CircleDollarSign,
    path: '/nomina',
    available: false,
    // Sin construir: solo RRHH ve que viene (decisión del usuario, 2026-12-03).
    roles: ['rrhh'],
  },
  {
    num: '07',
    group: 'personal',
    title: 'Ficha de Empleado',
    description: 'Expediente digital del colaborador, gestionado por RRHH.',
    icon: IdCard,
    path: '/empleados',
    available: true,
    sections: [
      // Todos ven la suya; RRHH, Dirección y el responsable entran por la lista que les toca.
      { to: '/empleados/mi-ficha', label: 'Mi ficha', icon: IdCard },
      { to: '/empleados/lista', label: 'Empleados', icon: Users, roles: ['rrhh', 'direccion', 'supervisor'], entryFor: ['rrhh', 'direccion', 'supervisor'] },
    ],
    shortcuts: [
      { label: 'Mi ficha', to: '/empleados/mi-ficha', icon: IdCard },
      { label: 'Nuevo empleado', to: '/empleados/nuevo', icon: UserRoundPlus, roles: ['rrhh'] },
    ],
  },
  {
    num: '08',
    group: 'personal',
    title: 'Vacaciones / Ausentismos',
    description: 'Solicitudes de ausencia con control de saldo de vacaciones.',
    icon: Calendar,
    path: '/vacaciones',
    available: true,
    sections: [
      { to: '/vacaciones', end: true, label: 'Mis ausencias', icon: CalendarDays },
      // Supervisor (su equipo) y RRHH (todas).
      { to: '/vacaciones/solicitudes', label: 'Solicitudes', icon: ClipboardCheck, roles: ['supervisor', 'rrhh'], entryFor: ['rrhh'] },
      // RRHH: saldo de cada empleado y ajustes manuales.
      { to: '/vacaciones/saldos', label: 'Saldos', icon: Scale, roles: ['rrhh'] },
    ],
    shortcuts: [{ label: 'Mis vacaciones', to: '/vacaciones', icon: CalendarPlus }],
  },
  {
    num: '09',
    group: 'personal',
    title: 'Perfiles de Puesto',
    description: 'Catálogo con fichas descriptivas de todos los puestos.',
    icon: BriefcaseBusiness,
    path: '/perfiles',
    available: true,
    sections: [
      { to: '/perfiles/mi-perfil', label: 'Mi perfil', icon: BriefcaseBusiness },
      // RRHH lo mantiene; responsables y Dirección lo consultan.
      { to: '/perfiles/catalogo', label: 'Catálogo', icon: BookOpen, roles: ['rrhh', 'supervisor', 'direccion'], entryFor: ['rrhh', 'supervisor', 'direccion'] },
    ],
    shortcuts: [{ label: 'Mi perfil de puesto', to: '/perfiles/mi-perfil', icon: BriefcaseBusiness }],
  },
  {
    num: 'cfg-festivos',
    group: 'config',
    title: 'Festivos',
    description: 'Calendario de días festivos para el Parte de Horas y las vacaciones.',
    icon: CalendarOff,
    path: '/configuracion/festivos',
    available: true,
    // Lo mantiene RRHH (antes, pestaña de la Ficha de Empleado; movido el 2026-12-07).
    roles: ['rrhh'],
  },
]
