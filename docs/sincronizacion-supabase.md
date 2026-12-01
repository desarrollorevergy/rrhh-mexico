# Copia de los fichajes desde la app anterior (Supabase)

Mientras siga en uso la app anterior de parte de horas (`../portal-recursos-humanos`,
Supabase), cada fichaje de entrada y de salida que se hace allí se copia aquí, a
`time_entries` en Azure SQL (decisión del usuario, 2026-11-25).

```
App anterior → registros_tiempos (Supabase)
   ↓ trigger registros_tiempos_copiar_azure (db.sql, sección 8) vía pg_net
Edge Function copiar-fichaje-azure (responde enseguida y reintenta en segundo plano)
   ↓ HTTPS + cabecera x-sync-key
POST /api/sync/fichajes (esta API, api/src/sync/)
   ↓
time_entries (Azure SQL)
```

## Reglas

Las del importador (`api/src/db/importLegacy.ts`) donde coinciden:

- La persona se identifica por el **correo**. Sin ficha se le crea una básica (`AUTO-<id>`,
  igual que al entrar al Parte de Horas); una ficha dada de baja no se reactiva.
- Todo tipo de jornada pasa a **Activa**; zona horaria `America/Mexico_City`.
- Las analíticas que falten se añaden sin nombre si tienen forma de código (`MX0097101`).
- Solo se copian **entrada y salida**. La jornada se fusiona como en la app anterior: se
  conserva la entrada más temprana y una salida ya guardada no se cambia.
- Una jornada **aprobada** o con **horas corregidas** aquí no se toca.
- No se copian aprobaciones, rechazos, correcciones del supervisor, ubicación ni la marca de
  jornada incompleta.

Respuestas de la API: `200 { result: created | updated | unchanged | locked }`,
`422 { result: no_employee | bad_project }`, `400` cuerpo no válido, `401` clave incorrecta.

## Puesta en marcha

Los secretos se generan una vez y no se guardan en el repo. Hacen falta dos:

- **Clave A** (`SYNC_SECRET`): la comparten la Edge Function y esta API. Mínimo 32 caracteres.
- **Clave B**: la comparten el trigger de Supabase y la Edge Function.

Para generar cada una: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`

### 1. Azure: App Service `rrhh-mexico`

1. Desplegar esta versión en `main`.
2. En **Configuración → Variables de entorno**, añadir `SYNC_SECRET` = clave A.
3. Excluir la ruta de Easy Auth: si no, la petición de Supabase recibe una redirección al
   login. En el portal no hay opción para esto; desde **Cloud Shell**:

   ```bash
   az webapp auth update --resource-group rrhh-mexico_group --name rrhh-mexico \
     --excluded-paths '["/api/sync/fichajes"]'
   az webapp auth show --resource-group rrhh-mexico_group --name rrhh-mexico \
     --query "properties.globalValidation"
   ```

   La ruta queda sin login de Microsoft; la protege la clave A.

4. Comprobar desde cualquier terminal. Debe responder **401 en JSON** (la API pidiendo la
   clave), no una redirección 302:

   ```bash
   curl -i -X POST https://rrhh-mexico.azurewebsites.net/api/sync/fichajes
   ```

   (Si la URL del App Service es otra, la que aparece en su página de información general.)

### 2. Supabase (repo `portal-recursos-humanos`)

1. Secretos de la función y despliegue:

   ```bash
   supabase secrets set AZURE_SYNC_FUNCTION_SECRET=<clave B> \
     AZURE_SYNC_URL=https://rrhh-mexico.azurewebsites.net/api/sync/fichajes \
     AZURE_SYNC_KEY=<clave A>
   supabase functions deploy copiar-fichaje-azure
   ```

2. En el SQL Editor: ejecutar `db.sql` (crea el trigger) y guardar en Vault:

   ```sql
   select vault.create_secret('https://<ref>.supabase.co/functions/v1/copiar-fichaje-azure', 'azure_sync_function_url');
   select vault.create_secret('<clave B>', 'azure_sync_function_secret');
   ```

   Sin esos dos secretos el trigger no hace nada.

3. Fichar una entrada de prueba y revisar **Edge Functions → copiar-fichaje-azure → Logs**:
   debe aparecer `jornada AAAA-MM-DD → created`.

## Si algo falla

- La Edge Function reintenta 4 veces (hasta ~2 min): la base sin servidor se pausa sola y
  tarda en despertar. Si se agota la cuota gratuita del mes, la base queda pausada hasta el
  mes siguiente y la copia falla.
- Lo que no se pudo copiar queda en los logs de la función (`no se pudo copiar`). Para
  recuperar jornadas que faltan del todo, sirve el importador (`importar-app-anterior`), que no
  duplica. Una salida que no llegó a copiarse la corrige el supervisor aquí.
- El fichaje en Supabase nunca se bloquea por esto.
