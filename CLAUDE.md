# CLAUDE.md — Plataforma Digital RRHH · Revergy México

Este archivo da contexto a Claude Code en cada sesión. Mantenlo actualizado cuando cambie una decisión.

## Cómo trabajar en este proyecto

- Responde siempre en **español**, de forma directa.
- Trabaja en **pasos pequeños**. Antes de un cambio grande (varios archivos, nueva dependencia, cambio de estructura), explica el plan y espera confirmación.
- **No inventes reglas de negocio.** Si una regla no está en este archivo ni en `docs/`, pregunta. Las dudas abiertas están en la sección "Dudas pendientes".
- Antes de instalar una dependencia nueva, di cuál y por qué.
- Rama de trabajo: **`dev`**. Nunca hagas commit ni push directo a `main` (será lo que se publique en producción).
- Mensajes de commit en español, cortos y descriptivos.
- **Nunca** escribas secretos en el código ni en el repo. Las variables van en `.env` (ignorado por git) y se documentan en `.env.example` sin valores reales.
- El código (variables, funciones) en inglés; textos de la interfaz y comentarios de negocio en español.

## Qué es el proyecto

Portal web de Recursos Humanos para Revergy México. Sustituye a una Power App con listas de SharePoint. El documento funcional completo está en `docs/Plataforma RRHH.pdf` (léelo cuando necesites detalle de un módulo).

### Módulos (10)

| # | Módulo | Resumen |
|---|---|---|
| 01 | Parte de Horas | Fichaje diario, validación semanal por supervisor, aprobado pasa a RRHH para nómina |
| 02 | Contratación | Requisición → RRHH → Dirección → CVs → evaluación (MS Forms) → contratación |
| 03 | Solicitudes de Baja | Despido requiere Dirección; validación de adeudos (Controlling y Almacén); aviso a IT |
| 04 | ATS | Solo redirige a la aplicación externa https://ats.revergy-group.com/ (decisión del usuario, 2026-12-03); antes era «Recepción de CVs» y no se construye aquí |
| 05 | Onboarding | Materiales por puesto, confirmación de revisión, % de avance |
| 06 | Recibos de Nómina | RRHH sube ZIP; se envía cada PDF por correo según nº empleado o RFC |
| 07 | Ficha de Empleado | Expediente; solo RRHH edita; el colaborador ve la suya en solo lectura |
| 08 | Vacaciones / Ausentismos | Saldo por antigüedad (LFT 2023+); supervisor → RRHH; incapacidad exige documento IMSS |
| 09 | Perfiles de Puesto | Catálogo; se reutiliza en Contratación |
| 10 | Buzón de Quejas | Anónimo, sin login, folio automático; solo RRHH/Comité de Ética lo ve |

El módulo «Incremento Salarial / Puesto» del documento funcional **se retiró** el 2026-11-13 por decisión del usuario: no se construye. El Buzón pasó del número 11 al 10.

### Fases

- **Fase 0 (terminada en código el 2026-11-12):** base del proyecto: estructura, carcasa visual, autenticación (en producción), base de datos local y motor de aprobaciones genérico. En Azure la base de datos se creó el 2026-11-12 y los grupos de Entra ID para los roles ya funcionan (2026-11-13).
- **Fase 1:** Parte de Horas + Ficha de Empleado básica (lo mínimo que necesita el parte de horas). Migrar datos de la Power App.
- Después, por dependencias: Vacaciones → Bajas → Perfiles + Contratación + CVs → Onboarding → Nómina → Buzón.

## Stack técnico

| Capa | Tecnología |
|---|---|
| Front | React + Vite + TypeScript (`web/`) |
| API | Node + Express 5 + TypeScript, ESM (`"type": "module"`, `NodeNext`), `tsx` en desarrollo (`api/`) |
| Base de datos | Azure SQL Database: servidor `rrhh-mexico.database.windows.net`, base `rrhh`, creada el 2026-11-12 con la **oferta gratuita sin servidor** (32 GB y 100 000 s de núcleo al mes; al agotarse se pausa hasta el mes siguiente, sin cobro), usuario de aplicación `rrhh_app`. Aún no probada con la app desplegada. En local: **SQL Server 2025 Developer instalado en Windows** (sin Docker), base `rrhh`, usuario de SQL `rrhh_app`. Librería: `mssql`. Scripts SQL versionados en `db/migrations/` |
| Archivos | Azure Blob Storage (más adelante) |
| Correo | Microsoft Graph desde un buzón compartido (más adelante) |
| Hosting | Azure App Service Linux **`rrhh-mexico`** (grupo de recursos `rrhh-mexico_group`), Node 24 LTS, plan Básico **B1**, región **West US 3**; **Always On** activo desde el 2026-12-15 (la app no se descarga sin uso) |
| Procesos programados | Azure Functions con temporizador (más adelante: consolidado semanal, envío de nóminas) |
| Pruebas | Vitest para lógica de negocio (sobre todo cálculo de horas) |

### Despliegue

GitHub Actions despliega en producción en cada push a `main`. El detalle (paquete, orden de rutas, workflow y pendientes) está en la skill `despliegue` (`.claude/skills/despliegue/SKILL.md`).

### Base de datos

- **Migraciones:** scripts numerados en `db/migrations/` (`001_base.sql`, ...). `api/src/db/migrate.ts` aplica los pendientes en orden, cada uno en una transacción, y los anota en la tabla `schema_migrations`. Un script ya aplicado **no se edita**: los cambios van en un script nuevo. No usar `GO`.
- **Tablas actuales:** `departments`, `employees` (con `supervisor_id` y, desde la migración 010, el expediente completo con datos sensibles: RFC, NSS, CURP, domicilio, tipo de sangre), `projects` (analíticas), `holidays`, las del motor de aprobaciones, las del Parte de Horas y las de ausencias.
- **Varias sentencias que dependen unas de otras en una migración:** SQL Server compila el script entero antes de ejecutarlo, así que un índice o un `UPDATE` sobre una columna añadida en el mismo script falla. Como no se puede usar `GO`, esas sentencias van dentro de `EXEC('...')` (ver `010_employee_file.sql`).
- **Datos de prueba:** `api/src/db/seed.ts` crea un empleado por cada usuario de prueba de `devUsers.ts`, con fecha de ingreso ficticia. El administrador de prueba tiene ficha completa (ingreso y supervisor: «Supervisor de Prueba») para poder probar los módulos entrando como administrador. «Colaborador Completo de Prueba» (`dev-colaborador-completo`, PRUEBA-010) tiene el expediente entero relleno con datos inventados (campo `file` en `devUsers.ts`), para probar Ficha, Vacaciones y Bajas sin tocar al «Colaborador de Prueba»; el seed lo rellena solo la primera vez (si no tiene RFC). No se ejecuta sin `DEV_AUTH=true`.
- **Datos de demostración (2026-12-03, solo local):** `npm run db:seed-demo --prefix api` (`api/src/db/seedDemo.ts`) **vacía** los datos de movimiento de la base local (fichajes, solicitudes, vacantes, bajas, buzón, perfiles, materiales y empleados que no sean los usuarios de prueba) y crea una demostración completa con personas ficticias: 7 departamentos, ~30 empleados con expediente, 3 responsables, perfiles, vacantes y bajas en cada etapa, 4 semanas de partes de horas (aprobadas, pendientes, rechazadas y corregidas), ausencias en cada estado, buzón y materiales de onboarding. Los usuarios de prueba conservan su nombre por rol (decisión del usuario). Los flujos pasan por los servicios reales con un reloj simulado y las fechas son relativas al día en que se ejecuta. En local se niega a correr sin `DEV_AUTH=true` o contra Azure SQL. **Producción (decisión del usuario, 2026-12-03):** se carga también allí como demostración para que todos la prueben (todos están en el grupo de administradores y usan «Ver como»), aceptando perder los datos reales; la vía elegida es un **script SQL** que se pega en el editor de consultas de Azure: `npm run db:seed-demo --prefix api` y luego `npm run db:export-demo --prefix api` generan `db/demo/demo-produccion.sql` (ignorado por git; `api/src/db/exportDemoSql.ts`). En una transacción borra empleados, fichajes, solicitudes, vacantes, bajas, buzón, perfiles, materiales y departamentos e inserta la demo con los mismos id; las analíticas se enlazan por código y los festivos se añaden si faltan; no deja jornadas abiertas. Necesita la base con todas las migraciones (fusionar `dev` en `main` antes). Alternativa por terminal: `npm run db:seed-demo:prod --prefix api -- --confirmar=rrhh` (variables `DB_*` de la terminal). La copia en vivo de Supabase, si sigue activa, irá metiendo fichajes reales.
- **Carga del personal real (2026-12-08):** `npm run db:import-staff-sql --prefix api` lee `data/personal.csv` (hoja «BDPersonalContratado» de RRHH exportada de Excel) y `data/autorizaciones.csv` (listado de autorizaciones del parte de horas) y genera `data/carga_personal.sql` y `data/carga_personal_informe.txt` (datos personales, ignorados por git); con `-- --probar` lo ejecuta además contra la base local. El script **borra todos los datos** (como la demo; tablas en `api/src/db/dataTables.ts`), conserva analíticas y festivos, carga el personal **activo** con su expediente y termina en `ROLLBACK` (se cambia a `COMMIT` en el editor de consultas de Azure). Reglas (decisiones del usuario): solo activos; supervisor = «Autorizador 1» del listado (el «Autorizador 2» es el jefe de ese supervisor; una sola validación, como hasta ahora), emparejado por nombre tolerando faltas de ortografía (el informe lista cada emparejamiento no exacto); un dato no válido o repetido entre personas (RFC, NSS, CURP, correo) se carga vacío y sale en el informe para RRHH; las analíticas con código válido que falten se dan de alta con el nombre del archivo; sin número de empleado → `AUTO-<id>`. Lógica pura en `api/src/db/staffImport.ts`, script en `importStaffSql.ts`. Con los archivos del 2026-12-08: 65 activos (359 inactivos fuera), 51 con supervisor, 8 supervisores, 4 sin correo de empresa.
- **Datos de prueba sobre el personal real (2026-12-09):** `npm run db:staff-test --prefix api` (`api/src/db/seedStaffTest.ts`) carga en la base **local** el personal real (con COMMIT: se pierde la demo local) y genera movimientos en todos los módulos con los servicios reales y reloj simulado; escribe `data/pruebas_personal.sql` (borra los movimientos de producción, también los reales, e inserta los de prueba enlazando empleados por nombre, departamentos por nombre y analíticas por código) y `data/limpiar_pruebas.sql` (deja solo personal y catálogos). Ambos terminan en `ROLLBACK`. Decisiones del usuario: ningún empleado cambia (bajas sin procesar, vacante con elegido sin contratar), deciden personas reales por puesto (RRHH 478, Dirección 562, Controlling 526, Almacén 608; supervisores del listado; no hay nadie de IT) y los textos libres llevan «PRUEBA». Desde el 2026-12-15 incluye también el inicio ampliado (petición del usuario): 18 fechas del calendario (pagos de nómina y cortes de incidencias del mes pasado a dentro de dos meses, y dos eventos), 5 comunicados (uno fijado, uno vencido y uno retirado), 4 formatos y políticas y 4 preguntas frecuentes, todos publicados por la persona de RRHH; esas tablas están en `DATA_TABLES`, así que la carga del personal, la demo y `limpiar_pruebas.sql` también las vacían. Directorio y organigrama salen del personal.
- **Enlace usuario ↔ empleado:** por **correo** (confirmado el 2026-11-13). La columna `entra_object_id` queda reservada, sin uso.
- **Pausa de la base sin servidor (2026-12-15):** Azure SQL se pausa sola tras un rato sin uso y tarda del orden de un minuto en reanudarse; antes la primera petición fallaba a los 15 s y el front decía «No se pudo cargar tu sesión». `api/src/db/pool.ts` da 30 s por intento, reintenta el error transitorio 40613 (12 × 5 s) y `waitForDatabase` repite la primera consulta de cada petición (la del supervisor) hasta 3 veces. La espera del pool se deja en 30 s: con 120 s las pruebas en paralelo se atascaban. El pool no mantiene conexiones abiertas (`min: 0`) para que la base pueda pausarse y no gaste los segundos gratuitos.
- **Sin base de datos configurada** (`DB_SERVER` vacío, como hoy en Azure) la API arranca igual y nadie es Supervisor.
- **Pruebas:** las de base de datos corren contra la base local y se omiten donde no hay `DB_SERVER` (GitHub Actions).
- **Instalación local:** SQL Server viene con TCP/IP desactivado y solo autenticación de Windows; hay que activar TCP/IP (puerto 1433) y el modo mixto, y crear la base y el usuario de la aplicación. La contraseña vive solo en `api/.env`.

## Autenticación y autorización

- En producción: **Autenticación de App Service ("Easy Auth")** con Microsoft Entra ID (cuentas M365 de Revergy). App Service entrega el usuario autenticado en la cabecera **`X-MS-CLIENT-PRINCIPAL`** (JSON en base64 con los claims, incluidos los grupos).
- En local: un **middleware de desarrollo** simula esa cabecera con un usuario de prueba. Debe haber un selector de usuario/rol en la interfaz **solo en desarrollo** para probar las vistas de cada rol. El código de negocio no debe saber si el usuario es real o simulado.
- **Toda la autorización se comprueba en la API**, nunca solo en el front. El front solo oculta lo que no corresponde.
- Un colaborador solo puede ver y modificar **sus propios** datos. Un supervisor, los de **su equipo**.

### Cómo está implementado

- **Producción:** Easy Auth está **activo** desde el 2026-11-12 (proveedor Microsoft, inquilino único, "Requerir autenticación", no autenticados → redirección 302). El registro de aplicación `rrhh-mexico` tiene un **secreto de cliente que caduca**: hay que renovarlo antes o el inicio de sesión deja de funcionar.
- **API** (`api/src/auth/`): `principal.ts` decodifica la cabecera; `roles.ts` calcula los roles; `middleware.ts` tiene `authenticate` (401), `requireRole` (403) y `getAuth(res)` para leer el usuario en una ruta. Todo `/api` exige usuario salvo `/api/health`. `GET /api/me` devuelve usuario y roles.
- **Local:** `DEV_AUTH=true` en `api/.env` activa `devAuth`, que fabrica la cabecera real a partir del usuario de prueba elegido (cabecera `X-Dev-User`). Usuarios ficticios en `api/src/auth/devUsers.ts`. La API **no arranca** con `DEV_AUTH=true` si detecta producción o Azure (`WEBSITE_SITE_NAME`).
- **Front** (`web/src/auth/`): `AuthProvider` carga `/api/me` antes de mostrar la app; `useAuth()` da el usuario. El selector `web/src/dev/DevUserSwitcher.tsx` solo se carga con `import.meta.env.DEV`.
- **Ficha automática (2026-11-13):** quien entra al Parte de Horas sin ficha recibe una básica en ese momento (`ensureEmployee` en `api/src/db/employees.ts`): nombre y correo de su cuenta, número provisional `AUTO-<id>`, sin supervisor ni departamento. Puede fichar enseguida, pero **sus semanas no las puede validar nadie salvo el administrador** hasta que RRHH le asigne supervisor. Una ficha dada de baja no se reactiva sola. Cualquier cuenta M365 del inquilino que entre al módulo genera ficha.
- **Sesión caducada (2026-12-15):** cuando caduca la cookie de Easy Auth, la API responde con una redirección. En una lectura (GET) el front vuelve a iniciar sesión solo (`signInAgain` en `web/src/api/client.ts`, a `/.auth/login/aad` con regreso a la misma pantalla; no insiste si lo intentó hace menos de un minuto). Al guardar no redirige: el fichaje necesita el 401 para quedarse en el dispositivo. Mientras carga `/api/me`, a los 4 s se avisa de que el servidor puede tardar hasta un minuto.
- **Cerrar sesión (2026-12-16, petición del usuario):** en el menú de la cuenta, solo en producción (en desarrollo el usuario se cambia con el selector de pruebas). `signOut` en `web/src/api/client.ts` olvida el rol de «Ver como» y va a `/.auth/logout?post_logout_redirect_uri=/`: App Service borra su sesión y Microsoft pregunta de qué cuenta salir; al volver al inicio se pide entrar de nuevo.
- **Supervisor "por datos":** sale de la tabla `employees` (`api/src/db/employees.ts`): lo es quien tiene empleados activos con su `supervisor_id`. En producción nadie lo es hasta que exista la base de datos en Azure.
- **Roles en producción:** los grupos de Entra ID están creados y funcionando (confirmado por el usuario el 2026-11-13), con la base de datos conectada desde ese día.
- **Grupos en el token (2026-12-16):** quien pertenece a muchos grupos de Entra ID no recibe la lista `groups` en el token (llega `_claim_names` en su lugar) y la app lo trataba como colaborador. Arreglo: en el registro de aplicación `rrhh-mexico`, `groupMembershipClaims` = `ApplicationGroup` (manifiesto) y los 7 grupos de roles (`RRHH-Mexico-Admin`, `-RRHH`, `-Direccion`, `-Controlling`, `-Almacen`, `-IT`, `-Etica`) asignados en la Aplicación empresarial → Usuarios y grupos; así el token solo lleva esos grupos. «Asignación requerida» sigue en «No» (puede entrar cualquier cuenta del inquilino). **Un grupo de rol nuevo hay que asignarlo también a la aplicación**, o no llegará en el token; y la pertenencia debe ser directa (los grupos anidados no cuentan).
- **Inicio por rol (2026-12-03):** cada rol ve solo las tarjetas que puede usar (`roles` en `web/src/navigation/modules.ts`; sin `roles`, todos). Colaborador: 01, 07, 08, 09 y 10; el responsable, además, 02 y 03; Dirección, 02 y 03; Controlling, Almacén e IT, 03; RRHH y el administrador, todas. El ATS (04) y Nómina (06, aún «Próximamente») solo los ven RRHH y el administrador. Con «Ver como», el administrador ve lo del rol elegido.

### Roles

| Rol | Cómo se determina |
|---|---|
| Colaborador | Cualquier empleado autenticado |
| Supervisor / Responsable | **Por datos**: tiene empleados a su cargo en la ficha de empleado |
| Administrador | Grupo de Entra ID (`ENTRA_GROUP_ADMIN`) |
| RRHH | Grupo de Entra ID |
| Dirección General | Grupo de Entra ID |
| Controlling | Grupo de Entra ID |
| Almacén | Grupo de Entra ID |
| IT / Sistemas | Grupo de Entra ID |
| Comité de Ética | Grupo de Entra ID |

Los nombres de grupos e IDs se configuran por variables de entorno, nunca en el código.

### Administrador (confirmado el 2026-11-13)

Entra a todos los módulos y **actúa**: hace lo mismo que RRHH y que el supervisor de cualquier empleado. Todo queda en el historial con su nombre.

**Es un rol para mostrar el software, no parte del flujo real** (aclarado por el usuario el 2026-11-13): cuando la app esté en uso, el administrador no participará en ningún flujo de aprobación. No diseñar reglas de negocio que dependan de él ni ampliar lo que puede hacer.

- **Límites:** no decide sobre sus propias solicitudes (su parte de horas lo valida su supervisor) y, como administrador, **no** tendrá acceso al Buzón de Quejas. Sí podrá verlo con el selector «Ver como» en los roles RRHH o Comité de Ética (confirmado el 2026-11-13).
- **Necesita ficha de empleado** para fichar y para validar partes de horas (las decisiones se guardan a nombre de un empleado). Sin ficha sí puede entrar a «Ficha de Empleado» y darse de alta.
- **Implementación:** `isAdmin` en `api/src/auth/roles.ts`. `requireRole` lo deja pasar siempre; en supervisión alcanza a todos menos a sí mismo (`scopeSql` en `api/src/timesheet/team.ts`); en el motor de aprobaciones encaja con cualquier aprobador (`matches` en `stateMachine.ts`). En el front, `hasRole` (`web/src/auth/authContext.ts`). Usuario de prueba: `dev-admin`.
- **Selector «Ver como»:** en la cabecera, solo para administradores (`web/src/layout/RoleSwitcher.tsx`). Elige un rol y pasa a tener **solo** ese rol más Colaborador, en pantallas y en permisos; sigue siendo él (su nombre en el historial), no suplanta a otra persona. El front envía la cabecera `X-View-As-Role` y la API recorta los roles (`viewAs` en `api/src/auth/roles.ts`) solo si es administrador de verdad. «Supervisor» alcanza solo a su equipo directo. `/api/me` devuelve `isAdmin` y `viewAs`.
- **Al construir el Buzón:** no usar `requireRole` ni `hasRole`, porque dejarían entrar al administrador sin haber elegido rol.
- **A confirmar:** en el motor el administrador puede dar también las aprobaciones de Dirección, Controlling y Almacén. Hoy no tiene efecto (esos módulos no existen); revisarlo al construir Contratación y Bajas.

## Diseño (sistema corporativo Revergy)

- Colores: azul **#456099**, verde **#71a971**, gris **#393536**, gradiente verde → azul.
- Tipografía: **Inter**.
- Logo de Revergy en la cabecera.
- Limpio, **responsive** (el fichaje se usa sobre todo desde el **móvil**) y con **modo claro/oscuro**.
- Los colores se definen como variables CSS (tokens) en un único lugar.
- **Solicitudes y fichas (regla del usuario, 2026-11-17):** la información de una solicitud o un registro **no se muestra entera en una tarjeta de lista**. Patrón: **lista compacta** (lo esencial, estado y seguimiento por pasos) → **página de detalle** con toda la información por secciones, el seguimiento (quién, cuándo, qué dijo) y las **acciones** de quien consulta. Referencias: Ficha de Empleado (`/empleados/:id`) y Bajas (`/bajas/:id`). Aplicarlo en los módulos nuevos. Vacaciones y la supervisión del Parte de Horas se quedan como están por decisión del usuario (2026-11-17); se mejorarán más adelante.
- Carcasa común (rediseño v2, decisión del usuario 2026-12-07; sustituye a «sin menú lateral»): cabecera (logo, migas de pan, sede, cuenta) + **barra lateral** plegable en escritorio (≥1024 px) + contenido; en móvil y tableta la barra pasa a un menú deslizante y las pantallas de cada módulo van en una barra inferior. Los módulos y sus pantallas se declaran en `web/src/navigation/modules.ts`; los no construidos se muestran como «Próximamente».
  - **Navegación (2026-12-07; «Ayuda» y grupos plegables, 2026-12-15):** la barra lateral agrupa los módulos en «Mi espacio» (`group: 'personal'`), «Gestión de personal» (`'gestion'`), «Ayuda» (`'ayuda'`, en orden alfabético: Buzón de quejas, Directorio, Organigrama y Preguntas frecuentes) y, al final, «Configuración» (`'config'`: catálogos que usan varios módulos; hoy «Festivos» en `/configuracion/festivos`, solo RRHH, `num: 'cfg-festivos'`). Cada grupo se pliega con su título (se recuerda en el navegador, clave `nav-folded-groups`); el del módulo en el que se está no se puede plegar. Cada pantalla puede marcarse `entryFor` para que un rol entre al módulo por ella (RRHH y Dirección entran a Contratación y Bajas por «Revisión»; RRHH a Vacaciones por «Solicitudes»; RRHH, Dirección y el responsable a la Ficha por «Empleados» y a Perfiles por «Catálogo»). **Sin pestañas dentro de una pantalla:** cada vista es una sección con ruta propia (Ficha: `/empleados/mi-ficha` y `/empleados/lista`; Perfiles: `/perfiles/mi-perfil` y `/perfiles/catalogo`); ya no se usa `?vista=`.
  - **Inicio:** «Pendiente de ti» (bandejas con trabajo), «Accesos rápidos» (`shortcuts` de cada módulo: tareas que inicia uno, como «Fichar» o «Pedir vacante»; con el icono en degradado de marca, igual que la selección de sede, decisión del usuario 2026-12-07) y, solo en móvil y tableta, la rejilla de módulos por grupos (en escritorio ya está la barra lateral).
  - **Antetítulo** (`Eyebrow` en `web/src/ui/Page.tsx`): solo el nombre del módulo y solo por debajo de 768 px, donde no hay migas de pan. El folio o el puesto van en el subtítulo.
  - **Barras de desplazamiento (2026-12-15):** finas, redondeadas y sin flechas, con los colores del tema; definidas una vez en `web/src/index.css`. No poner `scrollbar-width` ni `scrollbar-color` en componentes: en Chrome anulan ese estilo.
  - **Tablas de trabajo de RRHH** (empleados, nómina, consolidado, saldos): `Page width="table"` (1536 px máx.), filas compactas de un renglón por dato (textos largos cortados con «…» y `title`) y una sola barra de desplazamiento (la cabecera se pega a la página; solo las tablas con `minWidth` desplazan dentro de su caja). Una columna que con el filtro activo diría lo mismo en todas las filas se oculta.
  - **Datos de un registro** (expediente, detalle de solicitudes): `DetailSection` / `DetailRow` de `web/src/ui/DescriptionList.tsx`; la fila pasa de dos columnas a etiqueta encima del valor según el ancho de su sección.
  - **Anchos de pantalla (2026-12-07):** `Page` usa por defecto `wide` (listas, bandejas y detalles: lista y detalle de un módulo comparten ancho); `page` para formularios largos de página completa (expediente, perfil), `form` para formularios cortos y `table` para las tablas de trabajo de RRHH. Toda pantalla lleva título (`PageHeader`), también «Fichar» y «Mi semana».
  - **Detalles:** el título dice qué es («Solicitud de vacante», «Solicitud de baja», «Caso del buzón») y la página da a las migas de pan el folio o el nombre del registro con `usePageLabel` (`web/src/navigation/pageLabel.ts`), en lugar de «Detalle».
  - **Botones de decisión:** aprobar con la variante principal (azul) y rechazar con `danger-outline`, en todos los módulos. En las ventanas, el botón que cierra sin hacer nada dice siempre «Volver» (el valor por defecto de `Dialog`), porque «Cancelar» choca con acciones como «Cancelar solicitud».
  - **Validación de formularios (2026-12-07):** el botón de enviar nunca se desactiva por datos que faltan; al pulsarlo se marcan los campos que faltan con `error` en su `Field` y un aviso general (formulario con `noValidate`). Referencias: Nueva baja, alta de candidato, evaluación y contratación. Las ventanas con un solo campo de motivo sí desactivan su botón.
  - **Elección corta a la vista:** 2 o 3 opciones fijas (como «Tipo de jornada») con `SegmentedControl` de `web/src/ui/`; un elemento `sr-only` (radio, leyenda) necesita un contenedor `relative`, o desborda el documento.
  - **Filtros** (`FilterSelect`): se ajustan a su opción más larga; no se les fija ancho. Un estado o una etiqueta que con el filtro activo diría lo mismo en todas las filas no se muestra.
- **Sistema de diseño:** tokens en `web/src/styles/tokens.css` (Tailwind v4) y componentes en `web/src/ui/` (las pantallas importan de ahí). Alcance: solo este portal de RRHH. Uso: colaboradores sobre todo en móvil; RRHH muchas horas en escritorio con muchos datos. Sin Figma ni Storybook: las especificaciones y los componentes viven en el código.
  - **Controles complejos (2026-12-07):** con **React Aria Components** (dependencias `react-aria-components`, `react-aria` y `@internationalized/date`, aprobadas por el usuario); el aspecto es del sistema. `ComboBox` (catálogos largos con buscador: analíticas, empleados, perfiles; para ≤ 10 opciones fijas, `Select` nativo), `DatePicker` / `DateRangePicker` (valores en texto ISO, semana desde el lunes, idioma por `<I18nProvider locale="es-MX">` en `main.tsx`) y `PopoverTrigger` + `PopoverPanel` (paneles junto a un botón, como el menú de la cuenta). Van dentro de `<Field>`, del que toman etiqueta, ayuda, error y obligatorio (`ui/fieldContext.ts`).
  - **Uso de `ComboBox` y `DatePicker`:** toda fecha de un formulario usa `DatePicker` (nada de `<input type="date">`) y todo catálogo largo (analíticas, empleados, supervisores, perfiles) usa `ComboBox`; `Select` nativo solo para pocas opciones fijas (departamentos, tipos, estados). La hora de la corrección de jornadas sigue siendo nativa. El `ComboBox` muestra en el campo solo la etiqueta y busca también en la descripción (número de empleado, departamento).
  - **Dentro de un `Dialog`:** el `<dialog>` modal deja inerte lo de fuera, así que `Dialog.tsx` pinta las listas y calendarios flotantes dentro de la ventana (`UNSAFE_PortalProvider`) y desplaza el formulario, no la ventana. No quitar ninguna de las dos cosas.
- **Tono de los textos (2026-12-07):** cercano pero formal: se tutea («Elige tu sede», «Aún no has solicitado…»), sin coloquialismos; mayúscula solo al inicio de títulos y etiquetas.
- **Logos:** variantes en `web/src/assets/` (cuadrado, horizontal y reducido, cada uno en color, blanco y negro).
- **Selección de sede (2026-12-03):** mientras el dispositivo no tenga sede guardada, antes de cualquier pantalla (también por un enlace directo) se muestra «Selecciona tu sede» a pantalla completa, **sin cabecera ni barra lateral**, solo con el logo y las cuatro sedes (España, México, Chile, Colombia; decisión del usuario, 2026-12-07). Lo decide `AppShell`; pantalla en `web/src/pages/SitePickerPage.tsx` y sedes en `web/src/site/sites.ts`. Al elegir se abre la pantalla pedida. Al elegir una aparece el panel con el título «Recursos Humanos <sede>». La sede se guarda en `localStorage` (cambiado del `sessionStorage` original por decisión del usuario el 2026-12-07): solo se elige la primera vez y se cambia desde la cabecera o, en móvil, desde el menú de la cuenta. **Por ahora todas las sedes muestran lo mismo** y la API no la recibe; más adelante algunas herramientas tendrán lógica distinta por sede (reglas aún sin plantear: no inventarlas).

## Motor de aprobaciones (genérico)

Los módulos 01, 02, 03 y 08 comparten el patrón "solicitud → uno o varios aprobadores → resultado". Se implementa **una vez** y se reutiliza:

- Estados de una solicitud y transiciones permitidas.
- Cadena de aprobadores por tipo de solicitud (ej. supervisor → RRHH; RRHH → Dirección).
- Historial completo: quién, cuándo, qué decisión y **motivo** (obligatorio al rechazar).
- Punto de enganche para notificaciones (el envío de correo real llegará después).
- **Solicitud propia (confirmado el 2026-11-13):** quien tiene el rol aprobador de un paso (RRHH, Dirección, Controlling, Almacén) puede aprobar o rechazar también su propia solicitud. El paso de supervisor nunca lo decide uno mismo: el parte de horas propio lo valida su supervisor.

### Cómo está implementado

En `api/src/approvals/`; el detalle está en `api/src/approvals/CLAUDE.md`, que se carga al trabajar en esa carpeta.

## Módulo 01 — Parte de Horas (Fase 1, en pausa desde el 2026-11-16)

Es el módulo que se presentará como terminado. Debe quedar **igual que la app desplegada pero adaptado** a esta arquitectura.

### Dónde se quedó (2026-11-16)

Por decisión del usuario se deja aquí para avanzar con los demás módulos. Etapas 1 a 8 hechas en código; para retomarlo, en este orden:

1. **Etapa 9**, sin empezar: orden de trabajo adjunta (Azure Blob) y avisos push al rechazar.
2. **Etapa 10**: cargar los empleados reales en producción (base de datos, migraciones y grupos de roles ya funcionan).
3. Probar la PWA (etapa 8) en un teléfono real y con Easy Auth en producción; necesita la etapa 8 desplegada.
4. Validar el formato del CSV de nómina con quien hace la nómina.
5. Pantalla de mantenimiento de analíticas para Controlling.

El 2026-11-17 el usuario fusionó en `main` (PR #6) todo lo hecho hasta entonces (Parte de Horas etapas 1-8, Vacaciones etapas 1-5 y Ficha de Empleado etapas 1-6) para pruebas funcionales en producción.

### Referencia existente

- **`../portal-recursos-humanos`: la app de parte de horas ya desplegada** (React + Vite + Supabase, PWA con fichaje sin conexión). Es la referencia de comportamiento e interfaz: fichaje, «Mi semana», panel de supervisión con rechazo por días, panel de RRHH con CSV, orden de trabajo adjunta y avisos push. Tiene manuales en `manual/`.
- `../parte-horas`: prototipo anterior, más simple.
- **No** usar Supabase: los datos van por nuestra API y Azure SQL. **No** copiar `.env.local` ni ninguna clave.

### Decisiones (2026-11-12)

- **Cálculo de horas:** el del documento funcional, no el de la app desplegada (ver «Reglas de cálculo»).
- **Tipos de jornada:** solo Activa / Inactiva (la app desplegada tiene cuatro).
- **Sin conexión, mixto:** con red la hora la pone el servidor; sin red el fichaje se guarda en el teléfono con la hora del dispositivo, se sube al reconectar y queda marcado como «fichado sin conexión».
- **Datos:** se empezó limpio. Desde el 2026-11-13 hay un importador de la app anterior (ver «Importar datos de la app anterior»).
- **Se conserva de la app desplegada:** rechazo **por días** (el supervisor marca los días con problema; el colaborador corrige solo esos y reenvía), corrección de jornadas por el supervisor con historial, comentario por jornada, orden de trabajo adjunta, avisos push al rechazar, CSV de nómina.
- **Medianoche:** una jornada abierta sigue siendo la activa hasta las 08:00 del día siguiente y cuenta para el día de la entrada. Si se cerró de madrugada, se sigue mostrando hasta las 08:00 y hasta entonces no se puede fichar la de hoy (igual que la app desplegada).
- **Zona horaria:** el dispositivo envía su zona (IANA) en cada petición y el servidor calcula con ella el día de la jornada; la hora la pone siempre el servidor y se guarda en UTC. Revergy tiene sedes en zonas distintas (Sonora va una hora por detrás del centro).
- **Módulos sin base de datos:** `/api/me` devuelve `hasDatabase`; si es `false` (como hoy en producción) todas las tarjetas siguen en «Próximamente».
- **Fichaje olvidado:** lo corrige el supervisor (o el colaborador si le rechazan el día).
- **Festivos:** calendario en la tabla `holidays`, mantenido por RRHH desde la app. Ya no los marca el supervisor a mano.
- **GPS:** no se captura.
- **Catálogo de analíticas:** lo mantiene **Controlling**. La carga inicial va por migración; falta la pantalla para que Controlling añada, renombre y desactive analíticas.
- **Cambios por arquitectura:** el supervisor ve solo a su equipo (`supervisor_id`), no por departamento; RRHH solo ve semanas aprobadas.

### Etapas

1. Datos y catálogos — **hecha**: catálogo de 68 analíticas, administración de empleados y festivos para RRHH (`/empleados`; API en `api/src/admin/`). Desde la etapa 5 de la Ficha de Empleado la tarjeta 07 la ven todos.
   Pendiente de esta etapa: pantalla de mantenimiento de analíticas para Controlling.
2. Cálculo de horas — **hecha**: `api/src/timesheet/hours.ts` (funciones puras, en minutos completos; `calculateWeek` da el consolidado).
3. Fichaje con conexión — **hecha**.
4. Mi semana — **hecha**.
5. Supervisión — **hecha**. Desde el 2026-12-07, tras aprobar o rechazar una semana se ofrece abrir la siguiente pendiente (mismo período y búsqueda).
6. Corrección y reenvío — **hecha**.
7. RRHH: semanas aprobadas y CSV de nómina — **hecha**. **El formato del CSV no está validado con quien hace la nómina.**
8. Sin conexión (PWA) — **hecha en código el 2026-11-13; falta probarla en un teléfono real y con Easy Auth en producción.**
9. Orden de trabajo (Azure Blob) y avisos push.
10. Producción: Azure SQL, migraciones en el despliegue, grupos de roles, empleados reales.

El detalle de las etapas 3 a 8 (rutas, tablas y reglas confirmadas) está en `api/src/timesheet/CLAUDE.md`, que se carga al trabajar en esa carpeta. **Léelo antes de cambiar pantallas del Parte de Horas en `web/`.**

### Importar datos de la app anterior

**`data/` tiene datos personales reales (RFC, correos personales) y está en `.gitignore`: nunca se sube.** El importador (`api/src/db/importLegacy.ts`), sus comandos y sus reglas están en la skill `importar-app-anterior` (`.claude/skills/importar-app-anterior/SKILL.md`).

### Copia en vivo desde la app anterior (2026-11-25)

Mientras siga en uso la app anterior, cada fichaje de entrada y salida que se hace allí llega a `time_entries` por `POST /api/sync/fichajes` (`api/src/sync/`), enviado por la Edge Function `copiar-fichaje-azure` de Supabase. Va **antes** de la autenticación de usuarios y se protege con la clave compartida `SYNC_SECRET` (sin ella la ruta no se monta); en App Service la ruta está excluida de Easy Auth. Reglas: las del importador, fusionando como la app anterior (entrada más temprana, una salida guardada no se cambia) y sin tocar jornadas aprobadas o con horas corregidas. Puesta en marcha y fallos: `docs/sincronizacion-supabase.md`.

### Datos que registra el colaborador cada día

1. **Analítica / Proyecto** (catálogo, obligatorio).
2. **Tipo de jornada**: Activa / Inactiva.
3. **Aplicar dieta**: sí/no (viáticos de alimentación; va a nómina).
4. **Hora de entrada / salida**: la captura el sistema al pulsar «Fichar entrada» / «Fichar salida» (hora del servidor, no del dispositivo).

### Flujo

1. Colaborador elige proyecto, tipo de jornada y dieta → «Fichar entrada».
2. La app queda en espera: solo muestra «Fichar salida».
3. «Fichar salida» → registro del día completado. **Un solo registro por día.**
4. El sistema calcula las horas del día y, al completar la semana, genera el **consolidado semanal**: H. Normal, H. Extra, H. Domingo, Festivo, Dietas y Total.
5. El supervisor ve el consolidado de su equipo (filtros: periodo, estado, persona) y el detalle día por día.
6. **Rechazar** exige motivo → la semana vuelve al colaborador para corregir.
7. **Aceptar** → pasa automáticamente a RRHH con estado «Aprobado».
8. RRHH solo ve semanas **aprobadas**, con el detalle listo para nómina.

### Reglas de cálculo (según el documento)

| Tipo | Regla |
|---|---|
| H. Normal | Lunes a viernes no festivo, hasta 8 h por día |
| H. Extra | Lo que pase de 8 h en esos días, más **todas** las horas del sábado |
| H. Domingo | Todas las horas del domingo |
| Festivo | Todas las horas de un día del calendario de festivos, caiga en el día que caiga |
| Dietas | Número de días con dieta marcada, validado por supervisor |

Interpretación confirmada el 2026-11-12: con el tope de 8 h diarias de lunes a viernes nunca se superan las 40 h semanales, así que las dos condiciones del documento no se solapan. Además: **sin redondeo** (tiempo exacto), **no se descuenta comida** (horas = salida − entrada) y la jornada **Inactiva** cuenta igual que la Activa (el tipo se muestra y se exporta).

El colaborador **no** puede reportar horas extra a mano: se calculan.
Implementa el cálculo como **funciones puras con pruebas Vitest**, separadas de la base de datos y de Express.

### Validaciones

1. Un solo registro por día.
2. Proyecto obligatorio antes de fichar entrada.
3. Secuencia entrada → salida (no se puede fichar salida sin entrada).
4. Horas extra solo calculadas, nunca manuales.
5. Rechazo con motivo obligatorio.
6. RRHH solo ve registros «Aprobado».

### Permisos

| Rol | Puede |
|---|---|
| Colaborador | Fichar, elegir proyecto y jornada, marcar dieta, editar registros **rechazados** |
| Supervisor | Ver consolidado de su equipo, detalle por día, aceptar / rechazar con motivo |
| RRHH | Ver aprobados, detalle para nómina, reportes de horas y dietas |
| Dirección | Sin acceso a este módulo |

## Módulo 07 — Ficha de Empleado (en curso desde el 2026-11-16)

Se rehízo antes de seguir con Bajas porque se relaciona con todos los demás módulos.

### Campos (confirmados el 2026-11-16)

Núm. de empleado, nombre, analítica, puesto, estatus, alta IMSS Revergy, baja IMSS, RFC, NSS, CURP, email personal y de empresa, teléfono personal y de empresa, estado civil, contacto de emergencia, tipo de sangre, domicilio, tallas (pantalón, playera, calzado, rompevientos y chamarra, camisa), contrato, carta de no antecedentes penales, departamento y supervisor.

- **Alta IMSS Revergy** es la fecha de ingreso (`hire_date`): de ella sale la antigüedad para las vacaciones.
- **Antigüedad SUTERM:** se eliminó; no se guarda.
- **Estatus:** solo Activo / Baja (`is_active`).
- **Analítica:** aquella con la que se contrató al empleado; una, del catálogo.
- **Emergencia:** nombre y teléfono del contacto.
- **Contrato:** indefinido, por obra (valor `proyecto`; antes se mostraba «Por proyecto») o por tiempo determinado (`determinado`, desde la migración 019, decisión del usuario 2026-12-08; también en las vacantes); la duración va por fechas (inicio y fin; el indefinido no tiene fin).
- **Carta de no antecedentes penales:** por ahora solo sí / no, sin el documento.
- **Fotografía:** por ahora las iniciales del nombre; sin archivo.
- **Quién ve qué:** RRHH edita todo. El colaborador ve la suya en solo lectura. El responsable (su equipo) y Dirección ven los datos laborales y de contacto, **no** los sensibles (RFC, NSS, CURP, domicilio, tipo de sangre): esos solo RRHH y el propio colaborador. Implementado en `api/src/admin/access.ts`.
- **Aplicado en la etapa 5, sin confirmar expresamente:** también se ocultan al responsable y a Dirección el **estado civil** y la **carta de no antecedentes**; las tallas sí las ven. El responsable ve solo a su equipo directo **activo**; Dirección ve a todos (activos y bajas).
- **Excel (aclarado el 2026-11-17):** no es importar sino **descargar** todos los datos de los empleados activos. **Solo RRHH** lo descarga (confirmado el 2026-11-17), porque lleva datos sensibles. Se genera con la dependencia `exceljs` en la API (aprobada por el usuario).
- **Aplicado sin confirmar expresamente:** valores de estado civil (soltero, casado, unión libre, divorciado, viudo); RFC de persona física (13 caracteres); RFC, NSS y CURP no se repiten entre empleados; todo es opcional salvo número, nombre y correo de empresa; la baja IMSS no cambia sola el estatus.

### Etapas

1. Datos y API — **hecha**: migración 010; `GET /api/employees` devuelve el resumen sin datos sensibles y `GET /api/employees/:id` el expediente (solo RRHH). Validación en `api/src/admin/validation.ts`.
2. Lista — **hecha en código**: `/empleados`, tabla con lo esencial; cada renglón abre el expediente.
3. Expediente — **hecha en código**: `/empleados/:id`, por secciones, en solo lectura.
4. Formulario — **hecha en código**: `/empleados/nuevo` y `/empleados/:id/editar`, en página completa.
5. «Mi ficha» y vistas por rol — **hecha en código el 2026-11-17**: secciones del módulo (desde el 2026-12-07, antes pestañas con `?vista=`): `/empleados/mi-ficha` para todos (`GET /api/employees/me`) y `/empleados/lista` («Empleados» para RRHH y Dirección, «Mi equipo» para el responsable). Los festivos pasaron a «Configuración» (`/configuracion/festivos`). El expediente avisa si el contrato terminó y la ficha sigue activa y enlaza al saldo de vacaciones (RRHH) y a «Solicitar baja» (RRHH y responsable). `GET /api/employees/:id` devuelve `access: 'full' | 'limited'` y, si es limitado, sin las claves sensibles. Probada en el navegador el 2026-12-03 con cada rol.
6. Descargar en Excel todos los datos de los empleados activos — **hecha en código el 2026-11-17**: botón «Descargar Excel» en la pestaña Empleados (solo RRHH); `GET /api/employees/export` (`api/src/admin/export.ts`): hoja «Empleados activos», un renglón por empleado, todas las columnas del expediente con encabezado fijo, filtros y fechas como fecha. Probada el 2026-12-03 (RRHH descarga el .xlsx; Dirección recibe 403).

El usuario revisó las etapas 2 a 4 en el navegador y las dio por buenas el 2026-11-17.

## Módulo 08 — Vacaciones / Ausentismos (en curso desde el 2026-11-16)

### Reglas confirmadas (2026-11-16)

- **Tipos:** por ahora solo **vacaciones** e **incapacidad**. Los demás tipos de ausencia se añadirán después.
- **Flujo:** supervisor → RRHH para todos los tipos, también la incapacidad (pasa por los dos «para conocimiento»). El rechazo es definitivo (documento funcional).
- **Sin supervisor:** la solicitud va directa a RRHH.
- **Fecha de ingreso:** está en la ficha (`employees.hire_date`, migración 008); la captura RRHH. Sin ella no hay saldo.
- **Saldo:** se calcula desde la fecha de ingreso con la tabla LFT 2023+ (12, 14, 16, 18, 20 y luego +2 cada cinco años); no hay carga de saldo inicial. RRHH puede ajustar saldos a mano.
- **Año de servicio:** el año se cuenta por **aniversario de ingreso**, no por año natural.
- **Primer año sin días (cambiado por el usuario el 2026-12-09; antes el año 1 daba 12 días desde el ingreso):** los días se ganan al **cumplir** cada año: al cumplir 1 año, 12 días para usar en el año de servicio 2; al cumplir 2, 14; etc. Durante el primer año solo se pueden pedir vacaciones si RRHH ajusta el saldo a mano.
- **Caducidad (cambiada el 2026-12-09, LFT art. 81):** los días de ley se usan en los **6 meses** siguientes al aniversario (`legalUntil`); después caducan y no se acumulan. Los **ajustes de RRHH valen todo el año de servicio** (hasta el siguiente aniversario), también el primero.
- **Qué días cuentan:** días laborables, de **lunes a sábado** sin festivos del calendario; no hay medios días.
- **Antelación y mínimo (decisión del usuario, 2026-12-09):** las vacaciones se piden con al menos **3 días laborables completos** de antelación (hoy viernes → pueden empezar el miércoles; hoy miércoles → el lunes, porque el inicio se lleva al siguiente día laborable; `earliestVacationStart` en `balance.ts`, que `/api/absences/mine` devuelve para el calendario) y por al menos **6 días laborables** por solicitud; si al colaborador le quedan menos de 6 en los años de servicio que toca, debe pedir **todos** los que le quedan. No aplica a la incapacidad.
- **Interpretación aplicada, sin confirmar expresamente:** cada día se descuenta del año de servicio en el que cae, así que una solicitud que cruza el aniversario se reparte entre los dos; quien ingresó un 29 de febrero cumple el 28 en años no bisiestos.
- **Aplicado en la etapa 3, sin confirmar expresamente:** las vacaciones no se piden para fechas pasadas; la incapacidad cuenta **días naturales** (no laborables) y no toca el saldo; no se admiten dos solicitudes vivas del mismo tipo sobre el mismo día.
- **Aplicado en las etapas 4 y 5, sin confirmar expresamente:** cancelar una solicitud aprobada y ajustar un saldo exigen **motivo**; el ajuste aplica solo al año de servicio en curso del empleado; el supervisor ve solo a su equipo directo, igual que en el Parte de Horas.
- **Reserva:** los días de una solicitud pendiente quedan reservados y no se pueden volver a pedir.
- **Cancelar:** el colaborador cancela sus solicitudes pendientes. Una ya aprobada solo la cancela **RRHH**, y devuelve el saldo.
- **Fechas pasadas:** permitidas en la incapacidad.
- **Incapacidad:** exige el documento del IMSS (necesita Azure Blob Storage, aún sin montar).
- **Parte de Horas:** por ahora separados. Más adelante, unas vacaciones aprobadas impedirán fichar esos días y los cargarán solos con la etiqueta de vacaciones.

### Etapas

1. Datos — **hecha**: fecha de ingreso en la ficha (migración 008) y tablas `absence_requests`, `absence_days` y `vacation_adjustments` (migración 009).
2. Cálculo de saldo — **hecha**: `api/src/absences/balance.ts` (funciones puras con pruebas). Desde el 2026-12-09 el saldo depende del día consultado (dentro o fuera de los 6 meses) y devuelve `legalUntil` y `next` (siguiente aniversario y sus días); la demo (`seedDemo.ts`) mueve la fecha de ingreso de quien pide vacaciones para que caigan dentro del plazo.
3. Colaborador — **hecha; el usuario probó el flujo de aprobaciones en local el 2026-11-16**: pantalla `/vacaciones` (`web/src/pages/absences/`) con saldo, nueva solicitud con vista previa de días, historial y cancelación. API en `api/src/absences/` (`/api/absences`: `mine`, `preview`, crear, `:id/cancel`). Tipo `absence_request` en el motor de aprobaciones.
4. Supervisor — **hecha; el usuario probó el flujo de aprobaciones en local el 2026-11-16**: `/vacaciones/solicitudes` con las solicitudes de su equipo directo, aprobar y rechazar con motivo.
5. RRHH — **hecha; el usuario probó el flujo de aprobaciones en local el 2026-11-16**. Desde el 2026-12-07, en las solicitudes que le toca decidir, `GET /api/absences/review` añade `balance` (vacaciones: saldo del año de servicio en que empiezan, con la solicitud ya reservada) y `overlaps` (ausencias vivas de compañeros del mismo responsable que coinciden algún día): la misma pantalla con todas las solicitudes, aprobación final y cancelación de aprobadas; `/vacaciones/saldos` con el saldo de cada empleado y el ajuste manual. Lógica en `api/src/absences/review.ts` (`/api/absences`: `review`, `:id/approve`, `:id/reject`, `:id/cancel-approved`, `balances`, `balances/:employeeId/adjust`).
6. Incapacidad con documento IMSS (Azure Blob Storage) — **pendiente por decisión del usuario (2026-11-16)**: por ahora no se adjuntan archivos.

También quedan pendientes los avisos por correo (supervisor, RRHH y colaborador): solo existe el punto de enganche.

## Módulo 02 — Contratación (en curso desde el 2026-11-17)

### Reglas confirmadas (2026-11-17)

- **Flujo:** el responsable pide la vacante → RRHH da el visto bueno → Dirección la autoriza; solo entonces queda abierta. Después: candidatos, evaluación técnica y contratación.
- **Quién la crea:** el responsable (quien tiene gente a su cargo) y RRHH. Quién ve qué: el responsable, las suyas; RRHH y Dirección, todas; el colaborador no tiene acceso.
- **Datos:** puesto (texto libre por ahora; más adelante se enlaza a Perfiles de Puesto para traer los requisitos), departamento (catálogo), analítica (catálogo; pasará a la ficha del contratado), número de plazas, motivo, tipo de contrato, fecha de ingreso y requisitos (escolaridad, experiencia y conocimientos técnicos, obligatorios).
- **Motivo:** Nuevo, Sustitución, Incremento de actividad o Cobertura de vacaciones. En «Sustitución» no se indica a quién se sustituye.
- **Tipo de contrato:** indefinido o por proyecto.
- **Fecha de ingreso:** al menos 14 días naturales después de la solicitud.
- **Rechazo:** RRHH o Dirección, con motivo obligatorio; es definitivo. Al aprobar, el comentario es opcional.
- **Cancelar:** quien la creó puede cancelarla mientras nadie la haya tratado aún.
- **Candidatos:** entran a mano (RRHH) y, más adelante, desde Recepción de CVs (módulo 04). Por ahora sin adjuntos.
- **Candidatos (confirmado el 2026-11-17):** cada candidato vive una sola vez en el **Banco de Talentos** y se **vincula** a las vacantes (puede estar en varias). Datos: nombre (obligatorio), correo, teléfono (al menos uno de los dos), escolaridad, experiencia resumida, origen (correo, recomendación, bolsa de trabajo, otro) y notas de RRHH. Solo se vinculan a vacantes **autorizadas** por Dirección. El responsable ve cada candidato en cuanto RRHH lo vincula. **Elige quien pidió la vacante** (si la pidió RRHH, esa persona de RRHH): «pasa a evaluación» o «descartar» con motivo; puede deshacer su decisión. RRHH puede desvincular un candidato mientras no se haya revisado. **Dirección** ve solo la vacante y su estado, no los candidatos.
- **Interpretado (respuesta «sí se puede» a dos preguntas):** el descarte exige motivo y la decisión se puede deshacer (desde la etapa 3, solo mientras el candidato no tenga evaluación).
- **Evaluación técnica:** mientras no haya integración con Microsoft Forms, RRHH anota el resultado a mano, con el enlace al formulario.
- **Evaluación técnica (confirmado el 2026-11-17):** resultado **numérico**; **un enlace de formulario por vacante** (el mismo examen para todos); la registra **RRHH**, con observaciones opcionales; **no se corrige** una vez registrada; la ven RRHH y quien pidió la vacante. Tras evaluar, **quien pidió la vacante decide** (puede descartar con motivo); un candidato evaluado ya no vuelve a «Sin revisar».
- **Aplicado sin confirmar expresamente (etapa 3):** calificación de 0 a 100 con hasta dos decimales; sin calificación mínima (decide el responsable); solo se evalúa a quien «pasa a evaluación»; RRHH puede poner o cambiar el enlace del formulario mientras la vacante está autorizada; el enlace no es obligatorio para registrar el resultado.
- **Contratación:** se crea la ficha del contratado; el número de empleado y el correo de empresa se pueden capturar en ese momento o después.
- **Varias plazas:** la vacante se cierra sola al cubrir todas.
- **Aplicado sin confirmar expresamente (etapa 4):** tras la evaluación técnica, quien pidió la vacante marca al candidato como «Elegido para contratar» (sin superar las plazas disponibles; si rechaza la oferta se puede descartar con motivo) y RRHH formaliza la contratación creando la ficha en `employees` con puesto, departamento, analítica y tipo de contrato de la vacante, quien pidió la vacante como supervisor inicial (si está activo), nombre y contacto personal del candidato, y fecha de ingreso/inicio de contrato editable (por defecto la de la vacante); si no se captura número de empleado se asigna `AUTO-<id>` y si no hay correo de empresa queda `NULL` (migración `015_hiring_close.sql`, que hace `employees.email` anulable con índice único filtrado). Un candidato con ficha activa no se puede volver a contratar en otra vacante.
- **Aplicado sin confirmar expresamente:** folio `SC-0001` (como la Power App); máximo 50 plazas; Dirección no pide vacantes (solo autoriza); el departamento de quien pide se propone por defecto; el administrador no decide sobre una vacante que él mismo pidió, salvo con «Ver como RRHH/Dirección».

### Cómo está implementado

- **Datos:** migración `012_hiring_requests.sql` (`hiring_requests`). Estado e historial en el motor (`hiring_request`: RRHH → Dirección, cancelable; el módulo solo deja cancelar si nadie la ha tratado).
- **API** (`api/src/hiring/`): reglas puras en `rules.ts`, lógica y seguimiento (Solicitud → RRHH → Dirección → Vacante abierta → Vacante cubierta) en `service.ts`, rutas `/api/hiring` en `routes.ts`: `options`, crear, `mine`, `all`, `:id`, `:id/approve` (comentario opcional), `:id/reject` (motivo), `:id/cancel`. El colaborador sin otro rol recibe 403 en todo el módulo.
- **Front** (`web/src/pages/hiring/`): `/contratacion` lleva a la primera pantalla del rol; «Mis solicitudes» (panel con contadores; + `/contratacion/nueva`), «Revisión» (RRHH y Dirección) y «Vacantes abiertas» (RRHH, 2026-12-07: las autorizadas, primero las que tienen elegidos por contratar o ningún candidato en proceso). Cada fila abre `/contratacion/:id` con datos, requisitos, acciones y seguimiento; en una vacante autorizada, «Acciones» enlaza a cada candidato que espera algo de quien consulta (contratar, evaluar, revisar, elegir) y los candidatos se agrupan por etapa (descartados plegados).
- **Candidatos (etapa 2):** migración `013_talent_candidates.sql`: `talent_candidates` (Banco de Talentos; correo único; al menos correo o teléfono) y `hiring_candidates` (vínculo con la vacante: `pending` / `shortlisted` / `selected` / `hired` / `discarded`, con quién decidió y motivo del descarte). Acceso a datos en `api/src/hiring/candidates.ts`; permisos en `service.ts`. Rutas: `:id/talent?q=` (búsqueda en el banco, solo RRHH), `:id/candidates` (vincular uno del banco o dar de alta uno nuevo), `:id/candidates/:linkId/remove|shortlist|discard|undo`. El detalle trae `candidates` solo para RRHH y quien la pidió (Dirección recibe `null`) y `candidateSummary` (conteos, sin datos personales) para todos. Front: sección «Candidatos» en el detalle de la vacante → `/contratacion/:id/candidatos/:linkId` (datos, acciones y seguimiento) y `/contratacion/:id/candidatos/nuevo` (buscar en el banco o alta nueva). `useHiring.ts` carga el detalle y recarga tras cada acción.
- **Evaluación técnica (etapa 3):** migración `014_hiring_evaluation.sql`: `hiring_requests.evaluation_form_url` (enlace de Forms de la vacante) y en `hiring_candidates` la calificación, observaciones, quién y cuándo. Rutas `:id/form-url` y `:id/candidates/:linkId/evaluate` (solo RRHH; el `UPDATE` exige que no esté evaluado, así no se corrige). Pasar a evaluación solo desde «sin revisar»; descartar, también a un evaluado; deshacer, no si ya está evaluado. Front: bloque «Evaluación técnica» con el enlace en la sección Candidatos y formulario de resultado en la página del candidato.
- **Contratación y cierre (etapa 4):** migración `015_hiring_close.sql`: `employees.email` anulable con índice único filtrado, `hiring_requests.filled_at` y columnas de selección/contratación en `hiring_candidates` (`selected_by`, `selected_at`, `hired_employee_id`, `hired_by`, `hired_at`). Rutas `:id/candidates/:linkId/select` (quien pidió la vacante) y `:id/candidates/:linkId/hire` (solo RRHH; transacción que crea el empleado, enlaza `hired_employee_id` y marca `filled_at` al cubrir todas las plazas, pasando la etapa a `filled`). Front: botón «Elegir para contratar», formulario «Contratar y crear ficha» en la página del candidato, enlace directo a `/empleados/:id` y estado «Vacante cubierta».
- **Aplicado sin confirmar expresamente (etapa 2):** RRHH no edita los datos de un candidato ya registrado (llegará con el módulo 04); la búsqueda del banco es solo para RRHH; un correo repetido no crea otro candidato, avisa para vincular el existente.
- **Piezas comunes de solicitudes (en `web/src/ui/` desde el 2026-12-07):** `ListRow` (fila de lista), `ProgressSteps` y `ProgressTimeline` (seguimiento compacto y línea de tiempo), `RequestHeader`, `SideCard`, `TextSection`, `DetailSection` / `DetailRow`, la barra de filtros (`Toolbar`, `SearchBox`, `FilterSelect`, `PendingPill`, `ResultCount`) y `formatDate` / `formatMoment`. Las usan Bajas, Contratación, Buzón, Perfiles y Onboarding; usarlas en los módulos nuevos.

### Etapas

1. Solicitud y aprobaciones (RRHH → Dirección) — **hecha el 2026-11-17**, con pruebas; el usuario la revisó en el navegador y la dio por buena.
2. Candidatos: RRHH los registra (a mano; después también desde Recepción de CVs) y el responsable elige quién pasa a evaluación — **hecha el 2026-11-17**, con pruebas; el usuario probó en el navegador agregar y aceptar candidatos.
3. Evaluación técnica: resultado a mano con enlace a Microsoft Forms. — **hecha el 2026-11-17**, con pruebas; el usuario la revisó en el navegador.
4. Contratación: elegir ganador, crear la ficha y cerrar la vacante al cubrir las plazas. — **hecha el 2026-12-01**, con pruebas; flujo completo probado en el navegador el 2026-12-03 (incluido el cierre automático al cubrir las plazas).

## Módulo 03 — Solicitudes de Baja (en curso desde el 2026-11-17)

### Reglas confirmadas (2026-11-17)

- **Tipos:** despido, renuncia y término de contrato.
- **Quién la crea:** el responsable directo del colaborador (su equipo directo) y RRHH (cualquier empleado activo).
- **Datos:** colaborador, fecha propuesta, tipo y motivo. Departamento y analítica se toman de la ficha, sin cambiarlos.
- **Fecha propuesta:** al menos 3 días laborables (lunes a viernes) después de la solicitud.
- **Encuesta de salida:** 5 criterios del 1 al 5, todos obligatorios: calidad de trabajo, proactividad, asistencia, trabajo en equipo y cumplimiento de normas de seguridad.
- **Flujo:** despido → Dirección (si rechaza, la baja queda rechazada); después, Controlling y Almacén en paralelo; después, RRHH. Sin despido, empieza en Controlling y Almacén.
- **Adeudos:** Controlling y Almacén marcan sí / no; si es sí, deben dar el detalle.
- **RRHH:** si hubo adeudos, anota cómo se resolvieron antes de procesar la baja. Al procesarla, la ficha pasa a **Baja** y la fecha efectiva queda como **Baja IMSS**.
- **Cancelar y rechazar:** quien la creó puede cancelarla mientras no esté procesada; RRHH puede rechazarla con motivo en cualquier momento, y eso se notifica (por ahora solo el punto de enganche).
- **IT:** mientras no haya correos, una pantalla con las bajas procesadas y la marca «cuentas y equipos atendidos».
- **Quién ve qué:** el colaborador **no tiene acceso al módulo**. Controlling, Almacén e IT ven solo nombre, puesto, departamento y fecha (IT también el correo); ni motivo ni encuesta. Dirección ve solo los despidos.
- **Pendiente por decisión del usuario:** adjuntar documentos (carta de renuncia, evaluación…), que necesita Azure Blob, y los avisos por correo.
- **Aplicado sin confirmar expresamente:** los festivos del calendario tampoco cuentan como días laborables para la fecha mínima; un colaborador solo puede tener una baja en curso; «Mis solicitudes» muestra las que creó cada uno (el responsable no ve las que RRHH creó para su equipo); Dirección ve motivo y encuesta de los despidos; procesar la baja no reasigna a las personas a cargo del que se va (la pantalla avisa a RRHH para que lo haga en la Ficha); el administrador no procesa una baja que él mismo creó (regla de solicitudes propias), salvo con «Ver como RRHH».

### Cómo está implementado

- **Datos:** migración `011_terminations.sql` (`termination_requests`, con la encuesta y lo que hacen RRHH e IT, y `termination_debt_checks`, una validación por área).
- **Motor:** tipo `termination_request` (adeudos en paralelo → RRHH); el despido se crea con `TERMINATION_STEPS_DISMISSAL` (Dirección primero). Para Bajas el motor ganó `decide(..., asRole)` (en nombre de qué rol decide en un paso con varios) y `overrideReject` (rechazo fuera de turno; el permiso lo comprueba el módulo).
- **API** (`api/src/terminations/`): reglas puras en `rules.ts`, lógica en `service.ts`, rutas `/api/terminations` en `routes.ts`: `candidates`, crear, `mine`, `:id/cancel`, `review`, `:id/direction/approve|reject`, `:id/process`, `:id/reject`, `debts`, `:id/debts/:area`, `it`, `:id/it-done`. El colaborador sin otro rol recibe 403 en todo el módulo.
- **Front** (`web/src/pages/terminations/`): `/bajas` lleva a la primera pantalla del rol; menú inferior con «Mis solicitudes» (panel de seguimiento con contadores; + `/bajas/nueva`), «Revisión», «Adeudos» e «IT». Las listas son compactas y cada fila abre `/bajas/:id` (`DetailPage.tsx`): datos, encuesta, adeudos, seguimiento y acciones. Tras cualquier acción, también si falla, el detalle se vuelve a cargar. Tarjeta 03 visible para responsable, RRHH, Dirección, Controlling, Almacén e IT.
- **Seguimiento** (`api/src/terminations/progress.ts`, función pura): Solicitud → Dirección (solo despido) → Controlling → Almacén → RRHH → IT, cada paso con estado, quién y cuándo. `GET /api/terminations/:id` devuelve el detalle según el rol: `full`, `debts` (sin motivo, encuesta ni paso de Dirección) o `it`; a quien no le toca, 404.

### Etapas

1. a 6. Datos, responsable, Dirección, adeudos, RRHH e IT — **hechas el 2026-11-17**, con pruebas; probadas en el navegador el 2026-12-03 (despido completo hasta IT, cancelar y rechazar).
7. Adjuntos (Azure Blob) y avisos por correo — pendientes por decisión del usuario.

## Módulo 09 — Perfiles de Puesto (hecho en código el 2026-12-01)

### Reglas confirmadas (2026-12-01)

- **Secciones (6, según el documento funcional):** Identificación (nombre del puesto, departamento, área, reporta a, nivel jerárquico), Objetivo del puesto, Funciones principales, Requisitos (escolaridad, experiencia, conocimientos técnicos e idiomas), Competencias y Condiciones de trabajo (horario, ubicación, viajes y riesgos laborales).
- **Campos obligatorios:** nombre del puesto, departamento, objetivo, funciones principales y los 3 requisitos que usa Contratación (escolaridad, experiencia y conocimientos técnicos); el resto son opcionales. No se repite el mismo nombre de puesto en el mismo departamento.
- **Permisos:** RRHH crea, edita, activa/desactiva y elimina; responsables y Dirección consultan todos los perfiles activos en solo lectura; cualquier colaborador consulta el suyo en «Mi perfil» (tarjeta 09 disponible para todos).
- **Vínculo con el empleado:** columna opcional `employees.job_profile_id` editable por RRHH en la Ficha y rellenada automáticamente al contratar desde una vacante con perfil; si el colaborador aún no tiene `job_profile_id`, «Mi perfil» busca por coincidencia exacta de `job_title` (priorizando su departamento).
- **Vínculo con Contratación:** en `/contratacion/nueva` se puede elegir un perfil activo del catálogo (rellena puesto, departamento y requisitos como base editable y guarda `hiring_requests.job_profile_id`) o escribir un puesto nuevo en texto libre.
- **Eliminación:** si el perfil no tiene empleados ni vacantes vinculadas se borra; si ya está en uso se desactiva (`is_active = 0`) para conservar el historial.

### Cómo está implementado

- **Datos:** migración `016_job_profiles.sql` (`job_profiles` y claves foráneas `employees.job_profile_id` y `hiring_requests.job_profile_id`).
- **API** (`api/src/profiles/`): reglas puras en `rules.ts`, servicio en `service.ts` y rutas `/api/job-profiles` en `routes.ts`: listar catálogo, `options`, `mine`, crear, `:id`, actualizar y eliminar/desactivar.
- **Front** (`web/src/pages/profiles/`): `/perfiles/catalogo` y `/perfiles/mi-perfil` (secciones del módulo desde el 2026-12-07), `/perfiles/nuevo`, `/perfiles/:id` y `/perfiles/:id/editar`, más selector e hipervínculos en Contratación y Ficha de Empleado. Probado en el navegador el 2026-12-03 (crear, editar, asignar en la Ficha y «Mi perfil»).

## Módulo 05 — Onboarding (en curso desde el 2026-12-03)

### Reglas confirmadas (2026-12-03)

- **Materiales:** enlaces y archivos. Por ahora **solo enlaces** (`https://`); los archivos llegarán con Azure Blob Storage.
- **Asignación de materiales:** **generales** (para todos) y **por perfil de puesto** (catálogo del módulo 09). Los da de alta **RRHH**.
- **Revisión:** el **colaborador** ve su onboarding, abre cada material y lo marca «Revisado». El avance (%) lo consulta **solo RRHH**.
- **Asignación del onboarding:** automática al contratar desde una vacante y también **a mano** por RRHH.
- **Reglas propuestas y aceptadas por el usuario:** al asignar se copian los materiales vigentes (generales + del perfil del empleado) y los cambios posteriores del catálogo no alteran los onboardings ya asignados; un onboarding en curso por empleado; vacante sin perfil → solo generales; sin materiales que asignar no se crea onboarding y se avisa a RRHH; «Revisado» no se desmarca; al 100 % queda «Completado» con fecha; la tarjeta 05 será para todos (quien no tenga onboarding ve un mensaje); el responsable y Dirección no ven el avance.
- **Administrador:** actúa como RRHH, igual que en el resto de módulos (regla general del administrador; se propuso «sin permisos extra» y se corrigió por coherencia con esa regla).

### Cómo está implementado

- **Datos:** migración `018_onboarding_materials.sql` (`onboarding_materials`: título, descripción, enlace, `job_profile_id` NULL = general, `sort_order` dentro de su grupo, activo).
- **API** (`api/src/onboarding/`): reglas puras en `rules.ts`, servicio en `service.ts`, rutas `/api/onboarding` en `routes.ts`: `materials` (listar, crear), `materials/options` (perfiles activos), `materials/:id` (ver, editar, borrar) y `materials/:id/move` (subir/bajar dentro del grupo). Solo RRHH.
- **Front** (`web/src/pages/onboarding/`): `/onboarding` (catálogo agrupado: generales y por perfil, con filtros y orden) y `/onboarding/materiales/nuevo` y `/onboarding/materiales/:id` (formulario con abrir enlace y eliminar). Tarjeta 05 solo para RRHH mientras no exista «Mi onboarding».
- **Aplicado sin confirmar expresamente:** un material puede seguir en un perfil que se desactivó, pero no se asigna a un perfil inactivo; cambiar un material de grupo lo pone al final del grupo nuevo; borrar elimina de verdad (en la etapa 2 un material ya asignado se desactivará en lugar de borrarse).

### Etapas

1. Catálogo de materiales (RRHH) — **hecha el 2026-12-03**, con pruebas; probada en el navegador.
2. Asignación automática al contratar y manual por RRHH.
3. «Mi onboarding» del colaborador (revisar materiales, % de avance).
4. Seguimiento de RRHH (lista con % → detalle por persona).
5. Archivos (Azure Blob Storage) — pendiente.

## Módulo 10 — Buzón de Quejas (hecho en código el 2026-12-02)

### Reglas confirmadas (2026-12-02)

- **Canal público sin login:** alojado en esta misma aplicación en `/buzon-anonimo` (fuera de `<AuthProvider>`, sin pedir `/api/me` ni enviar cookies de sesión con `credentials: 'omit'`), además de enlazarse desde la tarjeta 10 del portal (`/buzon`).
- **Anonimato estricto (LFPDPPP):** ni la base de datos ni la API guardan ni registran usuario, correo, cabeceras de sesión ni dirección IP. El limitador contra ráfagas en memoria guarda solo instantes globales.
- **Datos del formulario:** 4 tipos (`queja`, `sugerencia`, `denuncia_etica`, `denuncia_seguridad`), departamento relacionado opcional («General / Sin especificar» o catálogo activo) y descripción detallada (10 a 4000 caracteres). Adjuntar archivos de evidencia queda pendiente hasta contar con Azure Blob Storage.
- **Folio aleatorio y consulta anónima:** al enviar se genera un código criptográfico no secuencial ni ambiguo (`BQ-XXXX-XXXX`, >1 billón de combinaciones). Con ese folio se puede consultar en `/buzon-anonimo` el estatus y la respuesta/solución oficial, **sin** volver a exponer la descripción original ni nombres internos.
- **Bandeja privada y estatus:** nace como `pendiente` y pasa a `en_investigacion`, `atendido` o `archivado`. Marcar `atendido` exige redactar la solución dada al caso.
- **Permisos estrictos:** la bandeja privada (`/api/complaints` y `/buzon`) solo la ven **RRHH** y **Comité de Ética** (`canAccessComplaintsInbox`, sin usar `requireRole` ni `hasRole`). El **Administrador** directo recibe `403` y solo entra si activa «Ver como RRHH» o «Ver como Comité de Ética».

### Cómo está implementado

- **Datos:** migración `017_complaints_box.sql` (`complaint_reports` sin columnas de remitente/IP, y `complaint_actions` para el historial de atención de RRHH / Ética).
- **API** (`api/src/complaints/`): reglas puras en `rules.ts`, servicio en `service.ts` y dos routers en `routes.ts`: `publicComplaintsRouter` montado en `/api/public/complaints` **antes** de `devAuth` y `authenticate`, y `complaintsRouter` montado en `/api/complaints` detrás de `authenticate`.
- **Front** (`web/src/pages/complaints/`): `PublicComplaintsPage.tsx` (`/buzon-anonimo`, enviar y consultar folio), `ComplaintsPage.tsx` (`/buzon`) y `ComplaintDetailPage.tsx` (`/buzon/:id`). Probado en el navegador el 2026-12-03 (envío y consulta anónimos, bandeja de Ética y RRHH, administrador fuera salvo con «Ver como»).
- **Despliegue en Azure (Easy Auth):** al publicar en `main`, excluir en App Service las rutas públicas del buzón (junto con `/api/sync/fichajes`, `/assets/*` y archivos públicos necesarios para cargar `/buzon-anonimo` sin redirección 302):
  `az webapp auth update --resource-group rrhh-mexico_group --name rrhh-mexico --excluded-paths '["/api/sync/fichajes","/buzon-anonimo","/api/public/complaints*","/assets/*","/favicon.png","/manifest.webmanifest","/icons/*"]'`

## Inicio ampliado: calendario, comunicados, documentos y directorio (en curso desde el 2026-12-15)

Petición del usuario: además de «Pendiente de ti» y «Accesos rápidos», el inicio muestra un calendario (pagos de nómina, festivos y fechas importantes), comunicados y avisos, formatos y políticas, y un directorio con preguntas frecuentes, adaptado al diseño del portal (sin pestañas: cada parte tiene su página en «Mi espacio» y un resumen en el inicio).

### Reglas confirmadas (2026-12-15)

- **Fechas del calendario:** las registra **RRHH** a mano (pago de nómina, corte de incidencias, evento); sin reglas automáticas de quincenas. Los festivos salen de Configuración → Festivos.
- **Comunicados, formatos y políticas:** los publica **solo RRHH**; los ven todos. Documentos como enlaces hasta tener Azure Blob.
- **Directorio:** datos laborales de los empleados **activos**: nombre, puesto, departamento, correo y teléfono de empresa y responsable. Nada personal (LFPDPPP).
- **«Consultas»:** **preguntas frecuentes** que publica RRHH, con buscador.

### Cómo está implementado

- **Calendario (etapa 1, hecha el 2026-12-15):** migración `020_calendar_events.sql` (`calendar_events`; `created_by` con `ON DELETE SET NULL` para que las cargas de datos que borran empleados no fallen ni se lleven el calendario). API `/api/calendar` (`api/src/calendar/`): `GET ?from&to` (fechas de RRHH y festivos, máximo un año; el «hoy» lo pone el dispositivo) para todos; `POST /events`, `PUT|DELETE /events/:id` solo RRHH. Front: `/calendario` (`web/src/pages/calendar/`, módulo `calendario` en «Mi espacio»): mes de lunes a domingo (etiquetas en escritorio, puntos en móvil), próximo pago destacado con el degradado de marca y agenda del mes o del día elegido; RRHH añade fechas con el botón o eligiendo un día y edita o elimina desde la agenda. Inicio: bloque «Calendario» (`web/src/pages/home/CalendarSummary.tsx`) con el próximo pago y las 4 siguientes fechas. Colores: pago verde (`success`), corte morado (`special`), festivo azul (`accent`), evento ámbar (`warning`).
- **Aplicado sin confirmar expresamente:** una fecha es de un solo día; los festivos no se editan desde el calendario; el próximo pago se busca en los 120 días siguientes.
- **Comunicados (etapa 2, hecha el 2026-12-15):** migración `021_announcements.sql` (`announcements`: título, categoría `aviso` / `noticia`, texto hasta 4000 caracteres, enlace https opcional, fijado, `visible_until` opcional, `is_active`; `created_by` con `ON DELETE SET NULL`). API `/api/announcements` (`api/src/announcements/`): `GET ?today` (vigentes: activos y sin pasar su último día; fijados primero, luego lo más reciente; RRHH con `&all=1` ve también retirados y vencidos), `GET /:id` (un colaborador solo abre los vigentes), y solo RRHH `POST /`, `PUT /:id`, `POST /:id/active` (retirar o volver a publicar) y `DELETE /:id`. Front (`web/src/pages/announcements/`, módulo `comunicados` en «Mi espacio», atajo «Publicar comunicado» para RRHH): `/comunicados` (tarjetas con buscador y filtros de tipo y, para RRHH, de estado), `/comunicados/:id` (texto completo; RRHH: editar, retirar, eliminar y datos de publicación) y `/comunicados/nuevo` y `/comunicados/:id/editar`. Tarjetas como la referencia del usuario (2026-12-15): cabecera del color de la categoría (aviso verde `brand-green-deep`, noticia azul `brand-blue`) con tipo, fecha y «Recursos Humanos», y debajo título, extracto y «Leer comunicado». Inicio (compacto, decisión del usuario 2026-12-15): en escritorio calendario y comunicados lado a lado; el calendario es una franja con el próximo pago y 3 fechas más, y «Comunicados» (`web/src/pages/home/AnnouncementsSummary.tsx`) son 4 filas con la barra del color de la categoría.
- **Aplicado sin confirmar expresamente (comunicados):** dos categorías (aviso y noticia); fijar arriba; fecha de fin opcional; se publica al guardar (sin borradores ni programación); retirar conserva el comunicado y eliminar lo borra; «Nuevo» durante 7 días; sin avisos por correo ni marca de leído.
- **Formatos y políticas (etapa 3, hecha el 2026-12-15):** migración `022_hr_documents.sql` (`hr_documents`: tipo `formato` / `politica`, título, descripción opcional y enlace https obligatorio; `created_by` con `ON DELETE SET NULL`). API `/api/documents` (`api/src/documents/`): `GET` para todos; `POST`, `PUT /:id` y `DELETE /:id` solo RRHH. Front: `/documentos` (`web/src/pages/documents/`, módulo `documentos` en «Mi espacio»): tarjetas como la referencia del usuario (2026-12-15): buscador con contador, filtro en píldoras (todos, formatos, políticas) y, en cada tarjeta, icono de archivo, título, fecha de actualización, tipo, descripción y las acciones «Ver» (otra pestaña) y «Descargar» (solo enlaces de SharePoint, con `download=1`; `downloadUrl` en `api.ts`); RRHH publica, edita y elimina en una ventana (`DocumentDialog.tsx`). **No va en el inicio** (decisión del usuario, 2026-12-15): solo en «Mi espacio».
- **Aplicado sin confirmar expresamente (formatos y políticas):** dos tipos (formato y política), sin temas ni orden manual (por título); eliminar borra de verdad (el archivo original en SharePoint no se toca); sin marca de leído ni historial de versiones.
- **Directorio (etapa 4, hecha el 2026-12-15):** API `GET /api/directory` (`api/src/directory/`), para todos: empleados **activos** con nombre, puesto, departamento, correo y teléfono de empresa y responsable; nada personal ni sensible (lo comprueba una prueba). Front: `/directorio` (`web/src/pages/directory/`, módulo `directorio` en «Ayuda»): tarjetas con iniciales, buscador (nombre, puesto, departamento, correo) y filtro por departamento; el correo abre `mailto:` y el teléfono `tel:`.
- **Preguntas frecuentes (etapa 4, hecha el 2026-12-15):** migración `023_faqs.sql` (`faqs`: pregunta hasta 300 caracteres y respuesta hasta 4000; `created_by` con `ON DELETE SET NULL`). API `/api/faqs` (`api/src/faqs/`): `GET` para todos; `POST`, `PUT /:id` y `DELETE /:id` solo RRHH. Front: `/preguntas` (`web/src/pages/faqs/`, módulo `preguntas` en «Ayuda»): lista desplegable con buscador (al buscar se abren las que coinciden), edición de RRHH en una ventana (`FaqDialog.tsx`) y, al final, un enlace al buzón anónimo.
- **Aplicado sin confirmar expresamente (etapa 4):** el directorio es un módulo y las preguntas otro (no hay «Directorio y buzón» juntos); el directorio incluye a todos los activos, también los de número provisional `AUTO-…`; las preguntas van en el orden en que se publicaron, sin temas ni orden manual; ninguna de las dos va en el inicio.
- **Organigrama (2026-12-15):** decisiones del usuario: se dibuja con el **responsable** (`supervisor_id`) de cada ficha activa, una sola fuente de verdad (cambiarlo aquí cambia quién valida su parte de horas y sus vacaciones, igual que en la Ficha); cada recuadro es una **persona**; lo **ven todos** y solo **RRHH** lo edita; va en «Ayuda». API `/api/org-chart` (`api/src/orgchart/`): `GET` (activos con datos laborales, como el directorio, y `supervisorId` solo si el responsable está activo) y `PUT /:id/supervisor` (`{ supervisorId: number | null }`, solo RRHH; el responsable debe estar activo y no puede depender de la persona: `wouldCreateCycle` en `rules.ts`). Front: `/organigrama` (`web/src/pages/orgchart/`): árbol de arriba abajo con líneas (`orgchart.css`); las personas sin gente a cargo de un mismo responsable se apilan en dos columnas para no ensanchar el árbol; cada rama se pliega con su contador; buscador que despliega y resalta a la persona; zoom (50-115 %) y arrastre con el ratón. Al pulsar una persona, ventana (`PersonDialog.tsx`) con contacto de empresa, **cadena de responsabilidad** hasta la cima, personas a cargo (directas y en total) y, para RRHH, el campo «Responsable».
- **Aplicado sin confirmar expresamente (organigrama):** quien no tiene responsable ni personas a cargo sale aparte, bajo el árbol («Sin responsable ni personas a cargo»), para que RRHH lo ubique; cada persona sin responsable con gente a cargo es la cima de una rama; el cambio no queda en un historial (como al editar la Ficha).
- **De paso (2026-12-15):** toda respuesta de `/api` lleva `Cache-Control: no-store` (el navegador reutilizaba respuestas viejas de la misma URL) y `Dialog` admite `noValidate` para marcar los campos que faltan con el estilo del sistema.

### Etapas

1. Calendario — **hecha el 2026-12-15**, con pruebas; probada en el navegador (alta, validación, edición, borrado, inicio y móvil).
2. Comunicados y avisos — **hecha el 2026-12-15**, con pruebas; probada en el navegador (validación, publicación, lista, detalle, inicio y permisos).
3. Formatos y políticas — **hecha el 2026-12-15**, con pruebas; probada en el navegador (lista, validación, edición y permisos).
4. Directorio y preguntas frecuentes — **hecha el 2026-12-15**, con pruebas; probada en el navegador (directorio, búsqueda y edición de preguntas, permisos).

## Dudas pendientes (no decidir sin confirmar)

Las dudas 1 a 7 y la 10 (sábado, umbral de extra, festivos, fichaje olvidado, ubicación, medianoche, sin conexión y redondeo) quedaron resueltas el 2026-11-12; están en la sección del módulo 01. La 8 (rol SuperAdmin) se resolvió el 2026-11-13 con el rol Administrador. La 9 (identificación del empleado) se resolvió el 2026-11-13: enlace por correo. La 11 (aprobar la propia solicitud) también: sí se puede con el rol aprobador (ver «Motor de aprobaciones»). Se conserva la numeración. No quedan dudas abiertas.

Cuando se resuelva una duda, muévela a la sección correspondiente como regla.

## Datos sensibles

Se manejan datos personales (CURP, RFC, NSS, salario, incapacidades). Aplica la ley mexicana de protección de datos (LFPDPPP):
- Mínimo acceso: cada rol ve solo lo necesario.
- No registrar datos personales en logs.
- El buzón anónimo no debe guardar ni registrar identidad, correo ni IP.

## Decisiones tomadas (registro)

- Hosting en **App Service** (no Static Web App). La SWA anterior se eliminó.
- Región **West US 3** (confirmada; antes se preveía Mexico Central). La base de datos irá en la misma región que la app.
- El repositorio de GitHub es **privado**.
- Base de datos **Azure SQL**, no listas de SharePoint ni Supabase. Se valoró PostgreSQL el 2026-11-12 y se mantuvo SQL Server.
- En local, SQL Server **instalado en Windows**, no en Docker (Docker Desktop no se instaló).
- Front con framework (React) por la complejidad: 10 módulos y vistas por rol.
- Las partes públicas sin login (como `/buzon-anonimo` y `/api/public/complaints*`) se alojan en la misma app fuera de `<AuthProvider>` y excluidas de Easy Auth en App Service (confirmado el 2026-12-02).