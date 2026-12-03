import {
  Calendar,
  CircleDollarSign,
  Clock,
  FileText,
  List,
  LogOut,
  MapPin,
  MessageSquare,
  User,
  UserPlus,
  type LucideIcon,
} from 'lucide-react'
import { hasRole, type Role } from '../auth/authContext.ts'

export interface AppModule {
  num: string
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

// Catálogo de los 10 módulos (numeración de CLAUDE.md).
export const MODULES: AppModule[] = [
  {
    num: '01',
    title: 'Parte de Horas',
    description: 'Registro diario de fichaje con validación semanal del supervisor.',
    icon: Clock,
    path: '/parte-horas',
    available: true,
  },
  {
    num: '02',
    title: 'Contratación',
    description: 'Proceso de reclutamiento, de la requisición a la contratación.',
    icon: UserPlus,
    path: '/contratacion',
    available: true,
    // Responsables, RRHH y Dirección; el colaborador sin otro rol no tiene acceso (confirmado el 2026-11-17).
    roles: ['supervisor', 'rrhh', 'direccion'],
  },
  {
    num: '03',
    title: 'Solicitudes de Baja',
    description: 'Desvinculación con validación de adeudos y encuesta de salida.',
    icon: LogOut,
    path: '/bajas',
    available: true,
    // El colaborador sin otro rol no tiene acceso (confirmado el 2026-11-17).
    roles: ['supervisor', 'rrhh', 'direccion', 'controlling', 'almacen', 'it'],
  },
  {
    num: '04',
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
    title: 'Onboarding',
    description: 'Inducción digital con seguimiento de progreso.',
    icon: MapPin,
    path: '/onboarding',
    available: true,
    // Etapa 1: solo RRHH (catálogo de materiales). Con «Mi onboarding» (etapa 3) pasará a todos.
    roles: ['rrhh'],
  },
  {
    num: '06',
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
    title: 'Ficha de Empleado',
    description: 'Expediente digital del colaborador, gestionado por RRHH.',
    icon: User,
    path: '/empleados',
    // Todos ven «Mi ficha»; RRHH, el responsable y Dirección, además, la lista que les toca.
    available: true,
  },
  {
    num: '08',
    title: 'Vacaciones / Ausentismos',
    description: 'Solicitudes de ausencia con control de saldo de vacaciones.',
    icon: Calendar,
    path: '/vacaciones',
    available: true,
  },
  {
    num: '09',
    title: 'Perfiles de Puesto',
    description: 'Catálogo con fichas descriptivas de todos los puestos.',
    icon: List,
    path: '/perfiles',
    available: true,
  },
  {
    num: '10',
    title: 'Buzón de Quejas',
    description: 'Canal confidencial y anónimo para quejas y sugerencias.',
    icon: MessageSquare,
    path: '/buzon',
    available: true,
  },
]
