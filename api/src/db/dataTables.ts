/**
 * Tablas con datos (no catálogos) en orden de inserción; el borrado va al revés.
 * Quedan fuera las analíticas (projects), los festivos (holidays) y schema_migrations.
 * Las usan la exportación de la demo y la carga del personal real.
 */
export const DATA_TABLES = [
  'departments',
  'employees',
  'job_profiles',
  'approval_requests',
  'approval_actions',
  'hiring_requests',
  'talent_candidates',
  'hiring_candidates',
  'absence_requests',
  'absence_days',
  'vacation_adjustments',
  'termination_requests',
  'termination_debt_checks',
  'time_entries',
  'time_entry_changes',
  'complaint_reports',
  'complaint_actions',
  'onboarding_materials',
  // Inicio ampliado (2026-12-15): contenido que publica RRHH.
  'calendar_events',
  'announcements',
  'hr_documents',
  'faqs',
] as const

/** Sentencias que vacían todas las tablas de datos (employees y job_profiles se apuntan entre sí). */
export function deleteAllDataSql(): string[] {
  return [...DATA_TABLES].reverse().flatMap((table) =>
    table === 'employees'
      ? ['UPDATE employees SET supervisor_id = NULL, job_profile_id = NULL;', 'DELETE FROM employees;']
      : table === 'job_profiles'
        ? ['UPDATE employees SET job_profile_id = NULL;', 'DELETE FROM job_profiles;']
        : [`DELETE FROM ${table};`],
  )
}
