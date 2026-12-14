# Kit Financiero 2026 · Frontend (React PWA)

Aplicación web progresiva que consume la API (`kit-financiero-api`). Navegación superior (sin barra lateral), formularios con validación y vistas responsivas.

## Desarrollo

```powershell
cd kit-financiero-pwa
npm install
npm run dev          # http://localhost:5174  (el proxy envía /api a http://localhost:8000)
```

La API debe estar corriendo (ver `kit-financiero-api/README.md`). Para otra URL de API: variable `VITE_API_PROXY`.

## Producción

```powershell
npm run build        # genera dist/ con service worker y manifiesto
npm run preview      # prueba local del build en http://localhost:4173
```

En el servidor, publique `dist/` detrás de Nginx (o IIS) y redirija `/api` a la API, con HTTPS (requisito para instalar la PWA y para las notificaciones push).

## Capacidades PWA

- **Instalable** (botón "INSTALAR APLICACIÓN" cuando el navegador lo permite), íconos y manifiesto.
- **Sin conexión:** consulta de empresas, periodos, estados y cédulas ya vistos (caché *NetworkFirst*); la captura siempre requiere servidor. Aviso visible al perder conexión.
- **Notificaciones:** campana con avisos del flujo (por revisar, aprobado, devuelto, publicado). Push al dispositivo si la API tiene claves VAPID.
- **Sesión persistente:** al recargar se renueva con la cookie httpOnly de la API.

## Interfaz

- **Login:** formulario centrado con el título KIT FINANCIERO / GRUPO MENDEZ.
- **Barra superior:** módulos de la empresa en pestañas con indicador de paso. El menú del usuario tiene *Cerrar sesión*; solo para el rol **SA**, *Configuración*; y, cuando la API corre con `DEMO=true`, *Reiniciar demostración* para el personal interno, que restaura los datos de ejemplo y vuelve al login.
- **Inicio:** dos columnas. A la izquierda *Mis pendientes* con su simbología; a la derecha el *Catálogo de empresas* con búsqueda y filtro por estado.
- **Alta de empresa:** razón social, RFC validado, tipo de sociedad, periodo inicial, ¿tiene trabajadores?, ¿acceso al cliente? y responsable asignado.
- **Resumen de empresa:** datos clave y periodos. El *Catálogo precargado* y el *Catálogo de cédulas* se abren en modal y se exportan a XLSX o CSV.
- **Configuración (SA):** pestañas *Usuarios y permisos* (tabla), *Matriz de permisos* (interruptores por rol; los protegidos llevan candado), *Tolerancia* (en $ MXN y validada), *INPC* y *Auditoría* (con el nombre del usuario).
- **Módulo 1:**
  - Bloque de archivo con el nombre, *Cambiar archivo* (también arrastrando) y *Formato de carga*.
  - Seis tarjetas de validación, cada una con su propia acción: ver filas, crear clave o ver reporte.
  - Balanza con búsqueda, filtro de incidencias y exportación.
  - *Guardar balanza*: solo con la balanza validada; pide confirmación y lleva al Módulo 2.
- **Módulo 2:**
  - Vista previa tipo Excel de la plantilla: hojas, encabezados, filtros y hoja INFO con los nombres `kf_*` para macros.
  - Datos faltantes para el cálculo.
  - *Generar papeles de trabajo* con confirmación; opcionalmente envía a revisión al terminar y abre el Módulo 3 o el 4.
  - Descargas en PDF, CSV y XLSX.
- **Módulo 3:**
  - Base de cálculo: la balanza y la plantilla aplicada en M2.
  - Selector de formatos con búsqueda, filtro por origen y rejilla con scroll (probado con más de 20 formatos).
  - Miniatura del formato y alcance temporal.
  - Documentos en pastillas (o select en móvil) con exportación XLSX, CSV y PDF, e *Imprimir*.
- **Módulo 4:** sin cambios.

## Estructura

```
src/
  api/cliente.js     fetch con token, renovación automática, descargas, espera de trabajos (202)
  api/hooks.js       consultas (TanStack Query) y useAccion (acciones con aviso y refresco)
  auth.jsx           sesión (login, logout, permisos)
  components/        UI base (Modal, Confirmar, MoneyInput…), Navbar, layout de empresa, Exportar, documentos, revisión, notificaciones, PWA
  views/             Login, Inicio, Configuración (Admin.jsx), Resumen, Catálogo (modal), Módulos 1-4, Cédulas (modal) / Portal cliente
public/              íconos, favicon y sw-push.js (manejador de notificaciones push)
```

Rutas: `/login`, `/` (pendientes + empresas), `/configuracion` (solo SA; `/admin` redirige), `/empresas/:id/:vista` (resumen, modulo1-4; `catalogo` y `cedulas` abren su modal sobre el resumen), `/cliente` (portal del cliente).
