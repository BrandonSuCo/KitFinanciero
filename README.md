# Sistema Kit Financiero 2026

| Carpeta | Qué es |
|---|---|
| [kit-financiero-api/](kit-financiero-api/README.md) | **Backend** Python (FastAPI + PostgreSQL): API REST, motor contable, login contra la BD de personal (SQL Server), INPC de Banxico, documentos Excel/PDF. |
| [kit-financiero-pwa/](kit-financiero-pwa/README.md) | **Frontend** React PWA que consume la API. |
| raíz (`src/`, `KIT_FINANCIERO_2026.html`) | Prototipo original sin base de datos (referencia visual). |

Arranque rápido (dos terminales): API → `kit-financiero-api\.venv\Scripts\python.exe -m uvicorn app.main:app --port 8000 --app-dir kit-financiero-api` · Frontend → `npm run dev --prefix kit-financiero-pwa` y abrir http://localhost:5174.

---

## Prototipo funcional (sin base de datos)

Prototipo web visual con **flujos completos** por rol, basado en el diagrama de flujo, las diapositivas de arquitectura, la imagen del catálogo de cuentas y las correcciones escritas.

## Cómo abrirlo

| Opción | Pasos |
|---|---|
| **Sin instalar nada** | Doble clic en `KIT_FINANCIERO_2026.html` (archivo único, funciona sin internet). |
| **Modo desarrollo** | `npm install` (solo la primera vez) y luego `npm run dev` → http://localhost:5173 |
| **Regenerar el archivo único** | `npm run build` → `dist/index.html` (cópielo como `KIT_FINANCIERO_2026.html`). |

> Sin base de datos: el avance se guarda en el navegador (localStorage). Puede cerrar sesión y entrar con otro rol sin perder el avance. Para volver al escenario inicial use **"Reiniciar datos de demostración"** (pantalla de acceso o Administración del SA).

## Usuarios (un perfil por rol) — contraseña de todos: `KIT2026`

| Usuario | Rol | Qué hace en el flujo |
|---|---|---|
| `SUPERADMIN` | SA | Control total: alta/edición de empresas, acceso del cliente, tolerancia, plantillas, bitácora; puede ejecutar cualquier paso. |
| `SOCIO` | Socio | Aprueba/devuelve la revisión y **autoriza y publica** las cédulas al cliente. |
| `ASESOR` | Asesor | Revisa: aprueba o devuelve con observaciones; crea formatos de supervisor (M3 opción 3). |
| `CONTADOR` | Contador | Captura: M1 balanza, M2 papeles de trabajo, envía a revisión; genera M3 y corre M4. |
| `CLIENTE` | Cliente | Solo **Catálogo de cédulas** y descarga de cédulas autorizadas. |

Credenciales inválidas → "ACCESO DENEGADO: CREDENCIALES INVÁLIDAS" (rama "No" del diagrama).

## Escenario de demostración (4 empresas)

| Empresa | Estado inicial | Para probar |
|---|---|---|
| TECH SOLUTIONS S.A. DE C.V. | CAPTURA (Oct 2026) | Flujo completo desde cero; la balanza trae incidencias a propósito. |
| INDUSTRIAS ALFA S. DE R.L. | APROBADO | Generar estados (M3), checklist (M4) y publicar. |
| SERVICIOS GENERALES DEL NORTE S.A.P.I. | EN REVISIÓN | Aprobar → el M4 detecta una discrepancia de $1,252 → bloqueo de auditoría → devolución → recálculo. |
| COMERCIALIZADORA DEL BAJÍO S.A.S. | PUBLICADO | Flujo terminado; "Iniciar siguiente periodo" (noviembre). |

## Guion de prueba del flujo completo (≈10 min)

1. **CONTADOR** → pendiente "Cargar y validar balanza" de TECH SOLUTIONS → **Usar balanza de ejemplo** (o arrastre cualquier .xlsx/.csv).
   - Aparecen las 5 validaciones + completitud: falta un abono (alerta "FALTAN DATOS"), una clave inexistente (Santander), un error de cuadre de $1,250 (> $5) y una diferencia tolerada de $3.50.
   - **Crear nueva clave** (solo se edita la descripción) → **Cargar balanza corregida** → **Guardar balanza validada**.
   - Pruebe editar el concepto de una subcuenta de activo y el botón de eliminar (bloqueado: clave utilizada).
2. **Módulo 2**: Cargar plantilla → "Usar valores de ejemplo" (coeficiente de utilidad y SUA; solo pide lo que falta) → **Generar papeles de trabajo** (ISR, IVA, Seguridad social, Fiscal, Informativas, Cierre fiscal) → **Enviar a revisión**.
3. **ASESOR** → "Revisar y aprobar" → **Aprobar proceso** (también se puede aprobar al intentar entrar al M3/M4 bloqueado) → **Módulo 3**: elegir formato (opción 1, 2 o 3) y alcance (comparativo mensual o periodo específico) → Generar → **Módulo 4**: Ejecutar cruces (diferencia $2.00 tolerada). El asesor no puede publicar.
4. **SOCIO** → "Autorizar y publicar cédulas" → Ver resumen ejecutivo → **Autorizar y publicar** → fin de flujo operativo.
5. **CLIENTE** → ve OCTUBRE 2026 con 6 cédulas autorizadas → Ver / Descargar (CSV) / Descargar paquete / Imprimir PDF.
6. **Camino de error**: con ASESOR apruebe SERVICIOS GENERALES DEL NORTE → M3 → M4 → *Bloqueo de auditoría* → "Reportar discrepancias y detener emisión" → con CONTADOR "Recalcular papeles de trabajo" → enviar a revisión de nuevo.

## Cómo se aplicaron las correcciones escritas

| Corrección | Dónde |
|---|---|
| Tolerancia a $5 en M1 y M4 | Validación de saldos/periodos (M1) y cruces (M4). Configurable por el SA (Administración → Parámetros). Sustituye al 1 % del diagrama y las diapositivas. |
| Catálogo precargado visual | Menú "Catálogo precargado": tabla con los colores de la imagen + clave digital de 16 dígitos (4 niveles × 4) y validación de estructura. |
| Carga y validación en Módulo 1, editar solo concepto | M1: carga, validación contra catálogo, edición inline solo de la descripción. |
| Mayúsculas forzadas | Toda la captura y visualización. |
| Validación de tipo de sociedad | Banner previo en M1 (valida RFC de 12/13 posiciones contra el tipo de sociedad). |
| Elaboró/Revisó automáticos | Se toman de la "BD" de usuarios (Contador / Asesor / Socio); no se capturan en el alta. |
| Estados CAPTURA → EN REVISIÓN → APROBADO | Más **PUBLICADO** al final, para cerrar el ciclo con el catálogo de cédulas del diagrama. M3 y M4 bloqueados hasta APROBADO. |

## Decisiones tomadas (para validar con el equipo)

- **Reglas de edición (diagrama, validación 5):** solo se edita el concepto de subcuentas analíticas de **activo (rubro 1)**; las cuentas de resultados (4 al 8) están prohibidas; pasivo y capital quedan de solo lectura.
- **Catálogo de la imagen:** la clave **1302** aparecía duplicada; se renumeró *Rentas pagadas por adelantado* a **1303** y *Seguros pagados por adelantado* a **1304**.
- **Contenido de los archivos:** no se leen los Excel cargados; las cifras se simulan de forma determinista por empresa (pólizas cuadradas ENE–DIC), por eso balanza, papeles, estados y cruces cuadran entre sí.
- **Cálculos fiscales** (ISR, IVA, IMSS, CUFIN, CUCA, PTU, ajuste por inflación) son **ilustrativos**: tasas y factores aproximados para demostrar el flujo, no para uso fiscal real. Los INPC son datos de ejemplo.
- **Permisos:** ver la matriz completa en Administración → Usuarios y permisos.

## Estructura del código

```
src/
  data/catalogo.js       Catálogo de la imagen, clave de 16 dígitos, naturaleza
  data/seed.js           Roles, permisos, usuarios, empresas de demostración
  lib/contabilidad.js    Motor: ejercicio simulado, validaciones M1, papeles M2, estados M3, cruces M4
  lib/flujo.js           Estados del proceso, pasos y bandeja de pendientes por rol
  lib/acciones.js        Acciones del flujo (todas registran bitácora)
  views/                 Login, Inicio, Resumen, Catálogo, Módulos 1-4, Cédulas, Administración
```
