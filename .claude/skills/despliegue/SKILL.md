---
name: despliegue
description: Cómo se despliega rrhh-mexico en Azure App Service con GitHub Actions (paquete, orden de rutas, workflow y pendientes). Úsala al tocar el despliegue, el workflow, el build de la raíz o el orden de rutas de api/src/app.ts.
---

# Cómo se despliega

Una sola aplicación: Express sirve el front compilado (`web/dist`) y la API bajo `/api`. App Service le pasa el puerto en `process.env.PORT`. El despliegue será con GitHub Actions desde `main` (organización GitHub `desarrollorevergy`).

- El **build se hace en GitHub Actions** y se sube ya compilado; App Service no compila (`SCM_DO_BUILD_DURING_DEPLOYMENT=false`) y arranca con `npm start` desde la raíz del paquete.
- El paquete desplegado lleva solo (desde el 2026-12-15): `package.json` raíz, `api/package.json`, `api/dist` (sin pruebas ni `.map`), `api/node_modules` (solo producción, `npm ci --omit=dev`), `web/dist` y `db/migrations` (las lee `migrate.ts` en `../../../db/migrations` desde `api/dist/db`). El workflow lo arma en `release/` y sube un único `release.zip`. Unos 119 MB (casi todo `@azure`, que trae `mssql`, y `exceljs`); antes subía el repositorio entero, unos 440 MB. Si la API pasa a leer otro archivo del repositorio al ejecutarse, hay que añadirlo al paso «Armar el paquete de producción».
- Orden de rutas en `api/src/app.ts`: rutas `/api` → 404 JSON para cualquier `/api/*` inexistente → archivos de `web/dist` → `index.html` para el resto (lo resuelve el router del front). Con Express 5 el comodín se escribe `/{*splat}`, no `*`.
- El `build` de la raíz instala `web/` y `api/` antes de compilar (útil en local); el workflow ya no lo usa: instala con `npm ci` en cada carpeta, compila y prueba por separado.
- Workflow: `.github/workflows/main_rrhh-mexico.yml`, generado por el Centro de implementación de Azure y adaptado el 2026-12-15. Se ejecuta en cada push a `main` y despliega en producción. Se autentica con un **perfil de publicación** guardado como secreto en GitHub (autenticación básica).
- **Primer despliegue hecho el 2026-11-12** (carcasa visual, sin inicio de sesión ni base de datos).
- Pendiente: valorar pasar a identidad administrada en lugar del perfil de publicación.
