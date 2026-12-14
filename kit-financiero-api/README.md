# API Kit Financiero 2026 (Python · FastAPI · PostgreSQL)

Backend del sistema: balanza (M1), papeles de trabajo (M2), estados financieros (M3), checklist y publicación (M4), cédulas para el cliente, INPC de Banxico y login contra la BD de personal (SQL Server).

## Requisitos

- Python 3.12
- PostgreSQL 17 (desarrollo y producción)
- ODBC Driver 17/18 for SQL Server (solo si `PERSONAL_PROVEEDOR=SQLSERVER`)

## Instalación (Windows / PowerShell)

```powershell
cd kit-financiero-api
python -m venv .venv          # Python 3.12
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
copy .env.example .env        # y completar DATABASE_URL, JWT_SECRET, etc.
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\python.exe -m app.semilla          # catálogos, roles y escenario de demostración
.\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --reload
```

- Documentación interactiva: http://localhost:8000/api/docs (OpenAPI en `/api/openapi.json`).
- Reiniciar todo al escenario inicial: `python -m app.semilla --reset`.
- Pruebas (usan la base `kit_financiero_test`): `python -m pytest`.

## Usuarios de demostración (`DEMO=true`, `PERSONAL_PROVEEDOR=DEMO`)

| Usuario | Rol | Contraseña |
|---|---|---|
| `SUPERADMIN` | SA | `KIT2026` |
| `SOCIO` | Socio | `KIT2026` |
| `ASESOR` | Asesor | `KIT2026` |
| `CONTADOR` | Contador | `KIT2026` |
| `cliente@ejemplo.com` | Cliente | `KIT2026` |
| `CONTADOR2` | (existe en "personal" pero sin alta en el sistema → 403) | `KIT2026` |

## Login y BD de personal (SQL Server)

- **Internos:** `POST /auth/login` valida usuario/contraseña contra la BD de personal mediante el procedimiento `sp_KitValidarCredenciales` (solo lectura). No se copian contraseñas. El usuario además debe tener **alta** en Kit Financiero (tabla `usuario`, enlazada por `empleado_id`) con su rol.
- **Clientes:** credencial local (`credencial_cliente`, Argon2), bloqueo de 15 min tras 5 intentos.
- Sesión: token de acceso JWT (30 min) en memoria del frontend + cookie httpOnly de refresco con rotación.
- Para conectar a producción: `PERSONAL_PROVEEDOR=SQLSERVER`, `PERSONAL_ODBC=...` y pedir a sistemas los objetos de [docs/sqlserver_personal.sql](docs/sqlserver_personal.sql).
- `POST /usuarios/sincronizar` (y la vista) refresca nombre/puesto y desactiva bajas.

## INPC (Banxico)

- Tabla `indicador_valor` (serie **SP1**, base 2a. quincena julio 2018 = 100).
- Sin token se siembran valores **MUESTRA** (no oficiales). Con `BANXICO_TOKEN` el programador descarga el INPC **diario a las 09:00 del día 8 al 15 de cada mes** hasta obtener el mes nuevo, y recarga el año completo el 15 de enero. Los oficiales sustituyen a MUESTRA/MANUAL.
- Respaldo: `PUT /indicadores/INPC/{anio}/{mes}` (captura manual del SA).
- Factor de actualización (Art. 17-A CFF, al diezmilésimo, mínimo 1): `GET /indicadores/factor-actualizacion`.

## Flujo y reglas implementadas

- Estados del periodo: `CAPTURA → EN_REVISION → APROBADO → PUBLICADO` (devolución y "detener emisión" regresan a CAPTURA).
- M1: lectura real de **.xlsx/.csv** (encabezados flexibles, claves con o sin guiones o de 4 dígitos), 5 validaciones + completitud, tolerancia configurable ($5.00), crear clave (solo descripción), editar concepto solo en activo, no se eliminan claves usadas (FK `RESTRICT`).
- M2: plantilla por tipo de sociedad (versionada), solo pide lo que falta (INPC si Banxico aún no publica, coeficiente, SUA). Papeles en `GET /papeles/{id}/descarga?formato=xlsx|csv|pdf`: el XLSX trae Tablas de Excel con filtros y la hoja INFO con nombres definidos `kf_*` para macros.
- M3: formatos del cliente, del despacho o copiados de otro cliente, y 2 alcances. Descarga en `GET /estados-financieros/{id}/descarga?formato=pdf|xlsx|csv`.
- M4: cruces M1/M2/M3 con tolerancia; publicación genera cédulas PDF inmutables (trigger en PostgreSQL que impide modificar balanzas/papeles de periodos publicados).
- Bitácora de todas las acciones, notificaciones en BD y push (si se configura VAPID).
- Configuración (SA):
  - `GET/PUT /roles/matriz` con el cuerpo `{asignaciones: {ROL: [permisos]}}`. El SA conserva siempre la gestión de empresas, los parámetros y la consulta; al CLIENTE solo se le pueden asignar cédulas (si no, responde 409). Cada cambio queda en la bitácora.
  - `GET/PUT /parametros`: la tolerancia en MXN, con 2 decimales, entre 0 y 100,000.
- Alta de empresa con `asignadoA`:
  - Ese usuario elabora.
  - Los asesores activos revisan.
  - Los socios activos autorizan.
- Exportaciones a XLSX y CSV:
  - `GET /catalogos/cuentas/exportar`
  - `GET /empresas/{id}/catalogo/exportar`
  - `GET /cedulas/exportar?empresaId=`
- Reinicio de la demostración: `POST /demo/reiniciar`.
  - Solo existe con `DEMO=true` y solo lo usa el personal interno.
  - Vacía las tablas y vuelve a sembrar las 4 empresas, sin reiniciar la API (unos 2 segundos).
  - Cierra todas las sesiones y queda registrado en la bitácora.

## Estructura

```
app/
  core/          configuración, BD, seguridad (JWT, permisos), errores (problem+json)
  contable/      motor: catálogo 16 dígitos, balanza y validaciones, estados, papeles, cruces, simulador demo
  integraciones/ personal (SQL Server / demo), Banxico, almacenamiento de archivos
  servicios/     flujo de periodos, módulos 1-4, documentos (Excel/PDF), trabajos en segundo plano
  routers/       endpoints REST (/api/v1)
  modelos.py     ~35 tablas (SQLAlchemy 2)
  semilla.py     datos iniciales y escenario demo
alembic/         migraciones (incluye CHECK con regex y trigger de inmutabilidad para PostgreSQL)
tests/           motor contable + flujo completo por rol vía API
```

## Pendiente / siguientes pasos

- Los cálculos fiscales (ISR, IVA, IMSS, CUFIN, CUCA, PTU, ajuste por inflación, depreciación) son **ilustrativos**: falta validarlos con el área fiscal.
- Los procesos en segundo plano usan `BackgroundTasks` (mismo proceso). Para mayor volumen, migrar a Celery/RQ con la misma interfaz (`/trabajos/{id}`).
- Carga del archivo SUA (hoy se captura el importe total).
- Despliegue: Docker/Nginx, HTTPS (`COOKIE_SEGURA=true`), `DEMO=false`, respaldo de PostgreSQL y de la carpeta de almacenamiento (o S3/MinIO).
