---
name: importar-app-anterior
description: Importador de empleados y registros de la app anterior de parte de horas (Supabase) a la base de datos, en local o en producción, con sus reglas confirmadas. Úsala al ejecutar o modificar api/src/db/importLegacy.ts.
---

# Importar datos de la app anterior

`api/src/db/importLegacy.ts` lleva a la base de datos los empleados y registros exportados de Supabase: `data/users_rows.csv` y `data/registros_tiempos_rows.csv`. **`data/` tiene datos personales reales (RFC, correos personales) y está en `.gitignore`: nunca se sube.**

```powershell
cd api; npm run db:import-legacy              # simulación contra la base local: no guarda nada
cd api; npm run db:import-legacy -- --apply   # guarda
# Contra producción: conexión en api/.env.produccion (ignorado por git)
cd api; npx tsx --env-file=.env.produccion src/db/importLegacy.ts [--apply]
```

- Por defecto **simula**: hace todo en una transacción y la deshace. El informe solo lleva recuentos.
- Se puede repetir: no duplica empleados (por correo) ni jornadas (por persona y día). Sirve para traer lo que se siga fichando en la app anterior hasta apagarla.
- **Reglas confirmadas el 2026-11-13:** solo usuarios con correo de empresa; sin RFC ni correo personal; número provisional `MIG-<id>`; sin supervisor (lo asigna RRHH); todo tipo de jornada antiguo pasa a Activa; las analíticas que falten se añaden sin nombre; fuera los registros de cuentas que no están en usuarios. Los registros dudosos (muy cortos, muy largos, sin salida) entran como están para que el supervisor los revise.
- No se importan las órdenes de trabajo adjuntas (etapa 9) ni el historial de aprobaciones: el estado y el motivo de rechazo van en la propia jornada.
- Con el archivo del 2026-11-13: 48 empleados, 7 departamentos y 311 jornadas (12 fuera, de 2 cuentas desconocidas).

## Sustituir todas las jornadas (2026-11-25)

`api/src/db/reloadTimeEntries.ts` **borra todas las jornadas** y carga las de un CSV de `registros_tiempos` (no necesita `users_rows.csv`). Comparte con el importador el mapeo de cada fila y el INSERT (`toPlannedEntry`, `insertPlannedEntry`).

```powershell
cd api; npm run db:reload-time-entries -- --file "<ruta del CSV>"            # simulación local
cd api; npx tsx --env-file=.env.produccion src/db/reloadTimeEntries.ts --file "<ruta del CSV>"           # simulación en producción
cd api; npx tsx --env-file=.env.produccion src/db/reloadTimeEntries.ts --file "<ruta del CSV>" --apply   # BORRA y carga
```

- Todo en una transacción: si falla una fila no cambia nada. Sin `--apply` se deshace.
- Borra `time_entries`, `time_entry_changes` y las solicitudes de aprobación `timesheet_week` con sus decisiones. No toca vacaciones, bajas ni contratación.
- Diferencia con el importador: una cuenta sin ficha **no se deja fuera**; se le crea una básica `AUTO-<id>` (como hace la copia en vivo, `api/src/sync/`). Falla si el CSV trae dos jornadas de la misma persona y día.
- Con el archivo del 2026-11-25: 669 jornadas de 53 personas, del 2026-10-01 al 2026-11-25; en la simulación local entraron todas.
- **Sin conexión desde este equipo** (firewall de Azure SQL): `npm run db:reload-time-entries-sql -- --file "<CSV>"` genera `data/recarga_jornadas.sql` (con datos personales, ignorado por git) para pegarlo en el Editor de consultas del portal. Mismo borrado y reglas (`reloadTimeEntriesSql.ts`). Termina en `ROLLBACK`: se ejecuta una vez para ver el informe y, para guardar, se cambia la última línea por `COMMIT TRANSACTION;`.

## Personal real desde la hoja de RRHH (2026-12-08)

Para cargar las fichas completas (expediente y supervisor) ya no se usa `users_rows.csv`: se usa `npm run db:import-staff-sql` (`api/src/db/importStaffSql.ts`), descrito en CLAUDE.md («Carga del personal real»). Borra todos los datos, así que después hay que recargar las jornadas con `reloadTimeEntriesSql.ts` desde una exportación nueva de Supabase.
