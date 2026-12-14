-- =============================================================================
--  KIT FINANCIERO 2026 · MODELO DE DATOS v3 (reducido) · PostgreSQL 17
-- =============================================================================
--  21 tablas en 5 esquemas (el v2 tenía 51 tablas en 6 esquemas y 4 vistas).
--  Ejecutar en una base vacía y en UNA sola transacción:
--      psql -v ON_ERROR_STOP=1 -1 -d kit_financiero_v3 -f db/modelo_v3.sql
--
--  Qué cambió respecto al v2
--  · Catálogos chicos y fijos (tipo de cédula, transiciones) pasan a columnas
--    con lista de valores (CHECK). Tipo de sociedad y régimen fiscal sí son tablas.
--  · El detalle que solo se muestra (incidencias, cruces, firmas, pérdidas,
--    formato de EF) se guarda en JSON dentro de su tabla principal.
--  · Papeles, estados financieros, checklist y cédulas son una sola tabla:
--    cierre.documento (todos son documentos versionados del periodo).
--  · Bitácora, auditoría, descargas y sincronizaciones son sistema.bitacora.
--  · Las reglas de flujo y permisos las valida la API (sin disparadores).
--
--  Convenciones: tablas y columnas en español, singular y snake_case;
--  PK "id" bigint autoincremental; importes numeric(18,2), nunca float;
--  fechas timestamptz; nada se borra en la operación: se desactiva o se versiona.
-- =============================================================================

SET client_encoding = 'UTF8';
SET client_min_messages = warning;

CREATE SCHEMA acceso;
CREATE SCHEMA catalogo;
CREATE SCHEMA cartera;
CREATE SCHEMA cierre;
CREATE SCHEMA sistema;

COMMENT ON SCHEMA acceso   IS 'Usuarios, roles y sesiones.';
COMMENT ON SCHEMA catalogo IS 'Tipos de sociedad, regímenes fiscales, catálogo de cuentas e INPC.';
COMMENT ON SCHEMA cartera  IS 'Empresas cliente y sus datos fijos.';
COMMENT ON SCHEMA cierre   IS 'Cierre mensual: periodo, flujo, balanza, cifras y documentos (M1 a M4 y cédulas).';
COMMENT ON SCHEMA sistema  IS 'Archivos, parámetros, bitácora y notificaciones.';


-- =============================================================================
-- 1. ACCESO
-- =============================================================================

CREATE TABLE acceso.rol (
    id            smallint     PRIMARY KEY,
    clave         varchar(10)  NOT NULL UNIQUE
                  CHECK (clave IN ('SA', 'SOCIO', 'ASESOR', 'CONTADOR', 'CLIENTE')),
    nombre        varchar(60)  NOT NULL,
    tipo_usuario  varchar(8)   NOT NULL CHECK (tipo_usuario IN ('INTERNO', 'CLIENTE')),
    permisos      text[]       NOT NULL DEFAULT '{}'
);
COMMENT ON TABLE  acceso.rol IS 'Los 5 roles fijos del sistema y lo que cada uno puede hacer.';
COMMENT ON COLUMN acceso.rol.id           IS 'Identificador fijo (1 SA … 5 CLIENTE).';
COMMENT ON COLUMN acceso.rol.clave        IS 'SA, SOCIO, ASESOR, CONTADOR o CLIENTE.';
COMMENT ON COLUMN acceso.rol.nombre       IS 'Nombre para mostrar.';
COMMENT ON COLUMN acceso.rol.tipo_usuario IS 'INTERNO (personal del despacho) o CLIENTE.';
COMMENT ON COLUMN acceso.rol.permisos     IS 'Lista de permisos del rol (p. ej. capturar, aprobar, publicar). La administra el SA.';

CREATE TABLE acceso.usuario (
    id                 bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rol_id             smallint      NOT NULL REFERENCES acceso.rol (id),
    empleado_id        varchar(40)   UNIQUE,
    usuario            varchar(120)  NOT NULL,
    password_hash      varchar(255),
    nombre             varchar(150)  NOT NULL,
    correo             varchar(150),
    puesto             varchar(120),
    activo             boolean       NOT NULL DEFAULT true,
    intentos_fallidos  smallint      NOT NULL DEFAULT 0 CHECK (intentos_fallidos >= 0),
    bloqueado_hasta    timestamptz,
    ultimo_acceso      timestamptz,
    creado_en          timestamptz   NOT NULL DEFAULT now(),
    CHECK ((empleado_id IS NULL) <> (password_hash IS NULL))
);
CREATE UNIQUE INDEX usuario_login_uq ON acceso.usuario (lower(usuario));
COMMENT ON TABLE  acceso.usuario IS 'Personas que entran al sistema: personal del despacho (valida contra la BD de personal) y clientes (contraseña local).';
COMMENT ON COLUMN acceso.usuario.id                IS 'Identificador del usuario.';
COMMENT ON COLUMN acceso.usuario.rol_id            IS 'Rol del usuario; de él sale si es INTERNO o CLIENTE.';
COMMENT ON COLUMN acceso.usuario.empleado_id       IS 'Solo personal INTERNO: número de empleado en la BD de personal (SQL Server). No es FK: son bases distintas.';
COMMENT ON COLUMN acceso.usuario.usuario           IS 'Login. Único sin distinguir mayúsculas. Para CLIENTE es su correo.';
COMMENT ON COLUMN acceso.usuario.password_hash     IS 'Solo CLIENTE: contraseña cifrada con Argon2. El personal INTERNO valida su contraseña en la BD de personal y aquí queda vacío.';
COMMENT ON COLUMN acceso.usuario.nombre            IS 'Nombre completo. En INTERNO se copia de la BD de personal al iniciar sesión.';
COMMENT ON COLUMN acceso.usuario.correo            IS 'Correo para avisos.';
COMMENT ON COLUMN acceso.usuario.puesto            IS 'Puesto que se imprime en las firmas (elaboró, revisó, autorizó).';
COMMENT ON COLUMN acceso.usuario.activo            IS 'false = ya no puede entrar. Los usuarios no se borran.';
COMMENT ON COLUMN acceso.usuario.intentos_fallidos IS 'Intentos de acceso fallidos seguidos (solo CLIENTE).';
COMMENT ON COLUMN acceso.usuario.bloqueado_hasta   IS 'Bloqueo temporal por intentos fallidos.';
COMMENT ON COLUMN acceso.usuario.ultimo_acceso     IS 'Fecha y hora del último inicio de sesión.';
COMMENT ON COLUMN acceso.usuario.creado_en         IS 'Fecha de alta.';

CREATE TABLE acceso.sesion (
    id                bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id        bigint        NOT NULL REFERENCES acceso.usuario (id) ON DELETE CASCADE,
    token_hash        char(64)      NOT NULL UNIQUE,
    dispositivo       varchar(300),
    push_suscripcion  jsonb,
    creada_en         timestamptz   NOT NULL DEFAULT now(),
    expira_en         timestamptz   NOT NULL,
    revocada_en       timestamptz
);
COMMENT ON TABLE  acceso.sesion IS 'Una fila por dispositivo con sesión abierta (token de refresco) y su suscripción a notificaciones push.';
COMMENT ON COLUMN acceso.sesion.id               IS 'Identificador de la sesión.';
COMMENT ON COLUMN acceso.sesion.usuario_id       IS 'Dueño de la sesión.';
COMMENT ON COLUMN acceso.sesion.token_hash       IS 'SHA-256 del token de refresco vigente; cambia en cada renovación. Nunca se guarda el token.';
COMMENT ON COLUMN acceso.sesion.dispositivo      IS 'Navegador o equipo desde el que se inició.';
COMMENT ON COLUMN acceso.sesion.push_suscripcion IS 'Datos de la suscripción push del navegador (endpoint y llaves). Vacío si no aceptó notificaciones.';
COMMENT ON COLUMN acceso.sesion.creada_en        IS 'Inicio de la sesión.';
COMMENT ON COLUMN acceso.sesion.expira_en        IS 'Vencimiento del token de refresco.';
COMMENT ON COLUMN acceso.sesion.revocada_en      IS 'Cierre de sesión o revocación. Vacío = activa.';


-- =============================================================================
-- 2. SISTEMA (archivos y parámetros; los usan las demás áreas)
-- =============================================================================

CREATE TABLE sistema.archivo (
    id               bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    uid              uuid          NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    categoria        varchar(20)   NOT NULL
                     CHECK (categoria IN ('BALANZA', 'PAPEL', 'ESTADO_FINANCIERO', 'CEDULA', 'SUA', 'OTRO')),
    nombre_original  varchar(255)  NOT NULL,
    tipo_mime        varchar(120)  NOT NULL,
    tamano_bytes     bigint        NOT NULL CHECK (tamano_bytes >= 0),
    sha256           char(64)      NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
    ruta             varchar(500)  NOT NULL UNIQUE,
    subido_por       bigint        REFERENCES acceso.usuario (id),
    subido_en        timestamptz   NOT NULL DEFAULT now()
);
COMMENT ON TABLE  sistema.archivo IS 'Archivos guardados: balanzas cargadas, papeles, estados financieros, cédulas PDF y evidencias.';
COMMENT ON COLUMN sistema.archivo.id              IS 'Identificador interno.';
COMMENT ON COLUMN sistema.archivo.uid             IS 'Identificador público para las ligas de descarga (no expone el id).';
COMMENT ON COLUMN sistema.archivo.categoria       IS 'BALANZA, PAPEL, ESTADO_FINANCIERO, CEDULA, SUA u OTRO.';
COMMENT ON COLUMN sistema.archivo.nombre_original IS 'Nombre con el que se subió o se descargará.';
COMMENT ON COLUMN sistema.archivo.tipo_mime       IS 'Tipo de contenido (xlsx, pdf…).';
COMMENT ON COLUMN sistema.archivo.tamano_bytes    IS 'Tamaño en bytes.';
COMMENT ON COLUMN sistema.archivo.sha256          IS 'Huella del contenido: detecta duplicados y prueba que no cambió.';
COMMENT ON COLUMN sistema.archivo.ruta            IS 'Ubicación en el almacenamiento (carpeta local o S3).';
COMMENT ON COLUMN sistema.archivo.subido_por      IS 'Quién lo subió o generó.';
COMMENT ON COLUMN sistema.archivo.subido_en       IS 'Fecha de carga.';

CREATE TABLE sistema.parametro (
    clave            varchar(50)   PRIMARY KEY,
    valor            varchar(200)  NOT NULL,
    descripcion      varchar(300)  NOT NULL,
    actualizado_por  bigint        REFERENCES acceso.usuario (id),
    actualizado_en   timestamptz   NOT NULL DEFAULT now()
);
COMMENT ON TABLE  sistema.parametro IS 'Parámetros generales que administra el SA (p. ej. tolerancia de $5.00).';
COMMENT ON COLUMN sistema.parametro.clave           IS 'Nombre del parámetro, p. ej. TOLERANCIA_MXN.';
COMMENT ON COLUMN sistema.parametro.valor           IS 'Valor como texto; la API lo convierte y valida.';
COMMENT ON COLUMN sistema.parametro.descripcion     IS 'Para qué sirve.';
COMMENT ON COLUMN sistema.parametro.actualizado_por IS 'Último usuario que lo cambió.';
COMMENT ON COLUMN sistema.parametro.actualizado_en  IS 'Fecha del último cambio.';


-- =============================================================================
-- 3. CARTERA (empresas)
-- =============================================================================

CREATE TABLE catalogo.tipo_sociedad (
    id       smallint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clave    varchar(30)   NOT NULL UNIQUE,
    nombre   varchar(120)  NOT NULL,
    persona  varchar(6)    NOT NULL CHECK (persona IN ('MORAL', 'FISICA')),
    activo   boolean       NOT NULL DEFAULT true,
    UNIQUE (id, persona)
);
COMMENT ON TABLE  catalogo.tipo_sociedad IS 'Tipos de sociedad que puede tener una empresa cliente. Los administra el SA.';
COMMENT ON COLUMN catalogo.tipo_sociedad.id      IS 'Identificador del tipo de sociedad.';
COMMENT ON COLUMN catalogo.tipo_sociedad.clave   IS 'Abreviatura que se imprime, p. ej. S.A. DE C.V.';
COMMENT ON COLUMN catalogo.tipo_sociedad.nombre  IS 'Nombre completo, p. ej. Sociedad Anónima de Capital Variable.';
COMMENT ON COLUMN catalogo.tipo_sociedad.persona IS 'MORAL o FISICA. Define la longitud del RFC de la empresa: 12 moral, 13 física.';
COMMENT ON COLUMN catalogo.tipo_sociedad.activo  IS 'false = ya no se ofrece al dar de alta empresas. No se borra si alguna empresa lo usa.';

CREATE TABLE catalogo.regimen_fiscal (
    id             smallint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clave          char(3)       NOT NULL UNIQUE CHECK (clave ~ '^6[0-9]{2}$'),
    descripcion    varchar(200)  NOT NULL,
    aplica_moral   boolean       NOT NULL DEFAULT false,
    aplica_fisica  boolean       NOT NULL DEFAULT false,
    activo         boolean       NOT NULL DEFAULT true,
    CHECK (aplica_moral OR aplica_fisica)
);
COMMENT ON TABLE  catalogo.regimen_fiscal IS 'Regímenes fiscales del SAT (catálogo c_RegimenFiscal) que se asignan a las empresas. Los administra el SA.';
COMMENT ON COLUMN catalogo.regimen_fiscal.id            IS 'Identificador del régimen.';
COMMENT ON COLUMN catalogo.regimen_fiscal.clave         IS 'Clave del SAT de 3 dígitos, p. ej. 601, 612, 626.';
COMMENT ON COLUMN catalogo.regimen_fiscal.descripcion   IS 'Nombre del régimen según el SAT.';
COMMENT ON COLUMN catalogo.regimen_fiscal.aplica_moral  IS 'true = lo pueden tener personas morales.';
COMMENT ON COLUMN catalogo.regimen_fiscal.aplica_fisica IS 'true = lo pueden tener personas físicas. Al menos uno de los dos debe ser true.';
COMMENT ON COLUMN catalogo.regimen_fiscal.activo        IS 'false = ya no se ofrece al dar de alta empresas. No se borra si alguna empresa lo usa.';

CREATE TABLE cartera.empresa (
    id                 bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rfc                varchar(13)   NOT NULL UNIQUE
                       CHECK (rfc ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$'),
    razon_social       varchar(200)  NOT NULL,
    tipo_sociedad_id   smallint      NOT NULL,
    persona            varchar(6)    NOT NULL GENERATED ALWAYS AS
                       (CASE WHEN length(rfc) = 12 THEN 'MORAL' ELSE 'FISICA' END) STORED,
    regimen_fiscal_id  smallint      REFERENCES catalogo.regimen_fiscal (id),
    registro_patronal  varchar(11)   CHECK (registro_patronal ~ '^[A-Z0-9]{11}$'),
    acceso_cliente     boolean       NOT NULL DEFAULT false,
    formato_ef         jsonb         NOT NULL DEFAULT '{}',
    ejercicio_inicio   smallint      NOT NULL CHECK (ejercicio_inicio BETWEEN 2000 AND 2100),
    mes_inicio         smallint      NOT NULL CHECK (mes_inicio BETWEEN 1 AND 12),
    activa             boolean       NOT NULL DEFAULT true,
    creada_por         bigint        REFERENCES acceso.usuario (id),
    creada_en          timestamptz   NOT NULL DEFAULT now(),
    FOREIGN KEY (tipo_sociedad_id, persona) REFERENCES catalogo.tipo_sociedad (id, persona)
);
COMMENT ON TABLE  cartera.empresa IS 'Empresas cliente del despacho. No se borran: se desactivan.';
COMMENT ON COLUMN cartera.empresa.id                IS 'Identificador de la empresa.';
COMMENT ON COLUMN cartera.empresa.rfc               IS 'RFC en mayúsculas: 12 posiciones persona moral, 13 persona física.';
COMMENT ON COLUMN cartera.empresa.razon_social      IS 'Nombre o razón social.';
COMMENT ON COLUMN cartera.empresa.tipo_sociedad_id  IS 'Tipo de sociedad (S.A. DE C.V., S.C., persona física…). Debe ser de la misma persona que indica el RFC.';
COMMENT ON COLUMN cartera.empresa.persona           IS 'MORAL o FISICA. Se calcula sola con la longitud del RFC; junto con tipo_sociedad_id forma la FK, así un RFC de 12 posiciones no puede llevar un tipo de persona física.';
COMMENT ON COLUMN cartera.empresa.regimen_fiscal_id IS 'Régimen fiscal del SAT (601 General de Ley PM, 612 PF con actividad empresarial, 626 RESICO…). Debe aplicar a su tipo de persona.';
COMMENT ON COLUMN cartera.empresa.registro_patronal IS 'Registro patronal IMSS (11 caracteres). Si tiene, la empresa tiene trabajadores y se genera la cédula IMSS.';
COMMENT ON COLUMN cartera.empresa.acceso_cliente    IS 'true = el cliente puede entrar al portal de cédulas.';
COMMENT ON COLUMN cartera.empresa.formato_ef        IS 'Formato de los estados financieros: color, nivel de detalle, firmas y leyenda (del cliente y del supervisor).';
COMMENT ON COLUMN cartera.empresa.ejercicio_inicio  IS 'Ejercicio del primer periodo que se trabaja en el sistema.';
COMMENT ON COLUMN cartera.empresa.mes_inicio        IS 'Mes (1 a 12) del primer periodo que se trabaja.';
COMMENT ON COLUMN cartera.empresa.activa            IS 'false = empresa dada de baja.';
COMMENT ON COLUMN cartera.empresa.creada_por        IS 'Usuario que la dio de alta.';
COMMENT ON COLUMN cartera.empresa.creada_en         IS 'Fecha de alta.';

CREATE TABLE cartera.empresa_usuario (
    id             bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id     bigint       NOT NULL REFERENCES cartera.empresa (id) ON DELETE CASCADE,
    usuario_id     bigint       NOT NULL REFERENCES acceso.usuario (id),
    funcion        varchar(10)  NOT NULL CHECK (funcion IN ('ELABORA', 'REVISA', 'AUTORIZA', 'CONSULTA')),
    vigente_desde  date         NOT NULL DEFAULT current_date,
    vigente_hasta  date,
    CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde)
);
CREATE UNIQUE INDEX empresa_usuario_vigente_uq ON cartera.empresa_usuario (empresa_id, usuario_id, funcion)
    WHERE vigente_hasta IS NULL;
CREATE UNIQUE INDEX empresa_usuario_un_elabora_uq ON cartera.empresa_usuario (empresa_id)
    WHERE funcion = 'ELABORA' AND vigente_hasta IS NULL;
COMMENT ON TABLE  cartera.empresa_usuario IS 'Quién trabaja cada empresa (elabora, revisa, autoriza) y qué clientes la pueden consultar.';
COMMENT ON COLUMN cartera.empresa_usuario.id            IS 'Identificador de la asignación.';
COMMENT ON COLUMN cartera.empresa_usuario.empresa_id    IS 'Empresa asignada.';
COMMENT ON COLUMN cartera.empresa_usuario.usuario_id    IS 'Usuario asignado.';
COMMENT ON COLUMN cartera.empresa_usuario.funcion       IS 'ELABORA, REVISA o AUTORIZA (personal interno; un solo ELABORA vigente por empresa) o CONSULTA (cliente).';
COMMENT ON COLUMN cartera.empresa_usuario.vigente_desde IS 'Inicio de la asignación.';
COMMENT ON COLUMN cartera.empresa_usuario.vigente_hasta IS 'Vacío = vigente. Se cierra en lugar de borrar para conservar quién firmó periodos anteriores.';

CREATE TABLE cartera.ejercicio_fiscal (
    empresa_id             bigint         NOT NULL REFERENCES cartera.empresa (id) ON DELETE CASCADE,
    ejercicio              smallint       NOT NULL CHECK (ejercicio BETWEEN 2000 AND 2100),
    coeficiente_utilidad   numeric(6,4)   CHECK (coeficiente_utilidad >= 0),
    tasa_isr               numeric(5,4)   NOT NULL DEFAULT 0.30 CHECK (tasa_isr BETWEEN 0 AND 1),
    cufin_inicial          numeric(18,2)  NOT NULL DEFAULT 0,
    cuca_inicial           numeric(18,2)  NOT NULL DEFAULT 0,
    saldos_actualizados_al date,
    perdidas               jsonb          NOT NULL DEFAULT '[]',
    PRIMARY KEY (empresa_id, ejercicio)
);
COMMENT ON TABLE  cartera.ejercicio_fiscal IS 'Datos fiscales de cada empresa por ejercicio que usan los cálculos del M2.';
COMMENT ON COLUMN cartera.ejercicio_fiscal.empresa_id             IS 'Empresa.';
COMMENT ON COLUMN cartera.ejercicio_fiscal.ejercicio              IS 'Año fiscal.';
COMMENT ON COLUMN cartera.ejercicio_fiscal.coeficiente_utilidad   IS 'Coeficiente de utilidad para los pagos provisionales de ISR.';
COMMENT ON COLUMN cartera.ejercicio_fiscal.tasa_isr               IS 'Tasa de ISR del ejercicio (0.30 = 30 %).';
COMMENT ON COLUMN cartera.ejercicio_fiscal.cufin_inicial          IS 'Saldo inicial de la CUFIN.';
COMMENT ON COLUMN cartera.ejercicio_fiscal.cuca_inicial           IS 'Saldo inicial de la CUCA.';
COMMENT ON COLUMN cartera.ejercicio_fiscal.saldos_actualizados_al IS 'Fecha a la que están actualizados los saldos de CUFIN y CUCA.';
COMMENT ON COLUMN cartera.ejercicio_fiscal.perdidas               IS 'Pérdidas fiscales pendientes de amortizar: lista de {ejercicio, monto, amortizado}.';

CREATE TABLE catalogo.cuenta (
    id             bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id     bigint        REFERENCES cartera.empresa (id) ON DELETE CASCADE,
    clave          varchar(16)   NOT NULL CHECK (clave ~ '^[1-9][0-9]{15}$'),
    descripcion    varchar(150)  NOT NULL,
    naturaleza     char(1)       NOT NULL CHECK (naturaleza IN ('D', 'A')),
    nivel          smallint      NOT NULL GENERATED ALWAYS AS (
                       CASE WHEN substr(clave, 5)  = '000000000000' THEN 1
                            WHEN substr(clave, 9)  = '00000000'     THEN 2
                            WHEN substr(clave, 13) = '0000'         THEN 3
                            ELSE 4 END) STORED,
    agrupador_sat  varchar(10),
    activa         boolean       NOT NULL DEFAULT true,
    UNIQUE NULLS NOT DISTINCT (empresa_id, clave)
);
COMMENT ON TABLE  catalogo.cuenta IS 'Catálogo de cuentas: el general del despacho (empresa vacía) y el propio de cada empresa, que se copia del general.';
COMMENT ON COLUMN catalogo.cuenta.id            IS 'Identificador de la cuenta.';
COMMENT ON COLUMN catalogo.cuenta.empresa_id    IS 'Vacío = catálogo general. Con valor = catálogo propio de esa empresa.';
COMMENT ON COLUMN catalogo.cuenta.clave         IS 'Clave de 16 dígitos = 4 niveles × 4 dígitos (rubro-grupo-cuenta-subcuenta), p. ej. 1000-1100-1102-0000. No cambia.';
COMMENT ON COLUMN catalogo.cuenta.descripcion   IS 'Nombre de la cuenta. En la empresa solo se edita en subcuentas de activo.';
COMMENT ON COLUMN catalogo.cuenta.naturaleza    IS 'D deudora o A acreedora. No cambia.';
COMMENT ON COLUMN catalogo.cuenta.nivel         IS '1 rubro, 2 grupo, 3 cuenta, 4 subcuenta. Se calcula solo con la clave.';
COMMENT ON COLUMN catalogo.cuenta.agrupador_sat IS 'Código agrupador del SAT (contabilidad electrónica).';
COMMENT ON COLUMN catalogo.cuenta.activa        IS 'false = ya no se usa. Las cuentas no se borran.';

CREATE TABLE cartera.activo_fijo (
    id                 bigint         GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id         bigint         NOT NULL REFERENCES cartera.empresa (id) ON DELETE CASCADE,
    cuenta_id          bigint         NOT NULL REFERENCES catalogo.cuenta (id),
    descripcion        varchar(150)   NOT NULL,
    moi                numeric(18,2)  NOT NULL CHECK (moi > 0),
    fecha_adquisicion  date           NOT NULL,
    fecha_baja         date,
    tasa_contable      numeric(5,4)   NOT NULL CHECK (tasa_contable BETWEEN 0 AND 1),
    tasa_fiscal        numeric(5,4)   NOT NULL CHECK (tasa_fiscal BETWEEN 0 AND 1),
    CHECK (fecha_baja IS NULL OR fecha_baja >= fecha_adquisicion)
);
COMMENT ON TABLE  cartera.activo_fijo IS 'Activos fijos de cada empresa para la depreciación contable y fiscal del M2.';
COMMENT ON COLUMN cartera.activo_fijo.id                IS 'Identificador del activo.';
COMMENT ON COLUMN cartera.activo_fijo.empresa_id        IS 'Empresa dueña del activo.';
COMMENT ON COLUMN cartera.activo_fijo.cuenta_id         IS 'Subcuenta de activo de la misma empresa.';
COMMENT ON COLUMN cartera.activo_fijo.descripcion       IS 'Descripción del bien.';
COMMENT ON COLUMN cartera.activo_fijo.moi               IS 'Monto original de la inversión.';
COMMENT ON COLUMN cartera.activo_fijo.fecha_adquisicion IS 'Fecha de compra.';
COMMENT ON COLUMN cartera.activo_fijo.fecha_baja        IS 'Fecha de venta o baja. Vacío = en uso.';
COMMENT ON COLUMN cartera.activo_fijo.tasa_contable     IS 'Tasa anual de depreciación contable (0.10 = 10 %).';
COMMENT ON COLUMN cartera.activo_fijo.tasa_fiscal       IS 'Tasa anual de depreciación fiscal (LISR).';

CREATE TABLE catalogo.inpc (
    periodo      date           PRIMARY KEY CHECK (extract(day FROM periodo) = 1),
    valor        numeric(12,6)  NOT NULL CHECK (valor > 0),
    fuente       varchar(8)     NOT NULL DEFAULT 'BANXICO' CHECK (fuente IN ('BANXICO', 'MANUAL', 'MUESTRA')),
    obtenido_en  timestamptz    NOT NULL DEFAULT now()
);
COMMENT ON TABLE  catalogo.inpc IS 'Índice Nacional de Precios al Consumidor (serie SP1 de Banxico), un valor por mes.';
COMMENT ON COLUMN catalogo.inpc.periodo     IS 'Primer día del mes al que corresponde.';
COMMENT ON COLUMN catalogo.inpc.valor       IS 'Valor del índice.';
COMMENT ON COLUMN catalogo.inpc.fuente      IS 'BANXICO (descarga automática), MANUAL (capturado) o MUESTRA (sin token, solo demo).';
COMMENT ON COLUMN catalogo.inpc.obtenido_en IS 'Cuándo se descargó o capturó.';


-- =============================================================================
-- 4. CIERRE (periodo, flujo y módulos M1–M4)
-- =============================================================================

CREATE TABLE cierre.periodo (
    id                  bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id          bigint        NOT NULL REFERENCES cartera.empresa (id),
    ejercicio           smallint      NOT NULL CHECK (ejercicio BETWEEN 2000 AND 2100),
    mes                 smallint      NOT NULL CHECK (mes BETWEEN 1 AND 12),
    estado              varchar(12)   NOT NULL DEFAULT 'CAPTURA'
                        CHECK (estado IN ('CAPTURA', 'EN_REVISION', 'APROBADO', 'PUBLICADO')),
    estado_desde        timestamptz   NOT NULL DEFAULT now(),
    requiere_recalculo  boolean       NOT NULL DEFAULT false,
    abierto_por         bigint        REFERENCES acceso.usuario (id),
    abierto_en          timestamptz   NOT NULL DEFAULT now(),
    UNIQUE (empresa_id, ejercicio, mes)
);
COMMENT ON TABLE  cierre.periodo IS 'Cierre mensual de una empresa y su estado en el flujo.';
COMMENT ON COLUMN cierre.periodo.id                 IS 'Identificador del periodo.';
COMMENT ON COLUMN cierre.periodo.empresa_id         IS 'Empresa. Un solo periodo por empresa, ejercicio y mes.';
COMMENT ON COLUMN cierre.periodo.ejercicio          IS 'Año.';
COMMENT ON COLUMN cierre.periodo.mes                IS 'Mes (1 a 12).';
COMMENT ON COLUMN cierre.periodo.estado             IS 'CAPTURA → EN_REVISION → APROBADO → PUBLICADO. Solo cambia junto con un evento en periodo_evento.';
COMMENT ON COLUMN cierre.periodo.estado_desde       IS 'Desde cuándo está en el estado actual.';
COMMENT ON COLUMN cierre.periodo.requiere_recalculo IS 'true = se detuvo la emisión y hay que volver a generar papeles.';
COMMENT ON COLUMN cierre.periodo.abierto_por        IS 'Quién inició el periodo.';
COMMENT ON COLUMN cierre.periodo.abierto_en         IS 'Fecha de inicio.';

CREATE TABLE cierre.periodo_evento (
    id            bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id    bigint        NOT NULL REFERENCES cierre.periodo (id) ON DELETE CASCADE,
    tipo          varchar(16)   NOT NULL
                  CHECK (tipo IN ('ABRIR', 'ENVIAR_REVISION', 'APROBAR', 'DEVOLVER',
                                  'DETENER_EMISION', 'PUBLICAR', 'OBSERVACION')),
    de_estado     varchar(12)   CHECK (de_estado IN ('CAPTURA', 'EN_REVISION', 'APROBADO', 'PUBLICADO')),
    a_estado      varchar(12)   CHECK (a_estado  IN ('CAPTURA', 'EN_REVISION', 'APROBADO', 'PUBLICADO')),
    comentario    text,
    usuario_id    bigint        REFERENCES acceso.usuario (id),
    fecha         timestamptz   NOT NULL DEFAULT now(),
    atendida_por  bigint        REFERENCES acceso.usuario (id),
    atendida_en   timestamptz,
    CHECK ((tipo = 'OBSERVACION') = (a_estado IS NULL)),
    CHECK (tipo NOT IN ('DEVOLVER', 'DETENER_EMISION', 'OBSERVACION') OR comentario IS NOT NULL),
    CHECK ((atendida_por IS NULL) = (atendida_en IS NULL))
);
COMMENT ON TABLE  cierre.periodo_evento IS 'Historial del periodo: cada cambio de estado (quién, cuándo y por qué) y las observaciones del revisor.';
COMMENT ON COLUMN cierre.periodo_evento.id           IS 'Identificador del evento.';
COMMENT ON COLUMN cierre.periodo_evento.periodo_id   IS 'Periodo al que pertenece.';
COMMENT ON COLUMN cierre.periodo_evento.tipo         IS 'ABRIR, ENVIAR_REVISION, APROBAR, DEVOLVER, DETENER_EMISION, PUBLICAR u OBSERVACION.';
COMMENT ON COLUMN cierre.periodo_evento.de_estado    IS 'Estado anterior (vacío al abrir y en observaciones).';
COMMENT ON COLUMN cierre.periodo_evento.a_estado     IS 'Estado nuevo. Vacío solo en observaciones.';
COMMENT ON COLUMN cierre.periodo_evento.comentario   IS 'Motivo u observación. Obligatorio al devolver, detener la emisión y en observaciones.';
COMMENT ON COLUMN cierre.periodo_evento.usuario_id   IS 'Quién hizo el cambio o la observación. De aquí salen elaboró, revisó y autorizó.';
COMMENT ON COLUMN cierre.periodo_evento.fecha        IS 'Fecha y hora del evento.';
COMMENT ON COLUMN cierre.periodo_evento.atendida_por IS 'Observaciones: quién la atendió.';
COMMENT ON COLUMN cierre.periodo_evento.atendida_en  IS 'Observaciones: cuándo se atendió. Vacío = pendiente.';

CREATE TABLE cierre.balanza_carga (
    id              bigint         GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id      bigint         NOT NULL REFERENCES cierre.periodo (id) ON DELETE CASCADE,
    version         smallint       NOT NULL CHECK (version >= 1),
    archivo_id      bigint         REFERENCES sistema.archivo (id),
    estado          varchar(16)    NOT NULL DEFAULT 'CON_INCIDENCIAS'
                    CHECK (estado IN ('CON_INCIDENCIAS', 'VALIDA', 'GUARDADA', 'REEMPLAZADA')),
    tolerancia      numeric(18,2)  NOT NULL,
    total_deudor    numeric(18,2),
    total_acreedor  numeric(18,2),
    validacion      jsonb,
    cargado_por     bigint         REFERENCES acceso.usuario (id),
    cargado_en      timestamptz    NOT NULL DEFAULT now(),
    UNIQUE (periodo_id, version)
);
CREATE UNIQUE INDEX balanza_carga_guardada_uq ON cierre.balanza_carga (periodo_id) WHERE estado = 'GUARDADA';
COMMENT ON TABLE  cierre.balanza_carga IS 'M1: cada archivo de balanza que se sube para un periodo y el resultado de sus validaciones.';
COMMENT ON COLUMN cierre.balanza_carga.id             IS 'Identificador de la carga.';
COMMENT ON COLUMN cierre.balanza_carga.periodo_id     IS 'Periodo.';
COMMENT ON COLUMN cierre.balanza_carga.version        IS 'Número de carga dentro del periodo (1, 2, 3…).';
COMMENT ON COLUMN cierre.balanza_carga.archivo_id     IS 'Archivo Excel original.';
COMMENT ON COLUMN cierre.balanza_carga.estado         IS 'CON_INCIDENCIAS, VALIDA, GUARDADA (la que usa el periodo; solo una) o REEMPLAZADA.';
COMMENT ON COLUMN cierre.balanza_carga.tolerancia     IS 'Tolerancia con la que se validó (copia del parámetro, normalmente $5.00).';
COMMENT ON COLUMN cierre.balanza_carga.total_deudor   IS 'Suma de saldos deudores.';
COMMENT ON COLUMN cierre.balanza_carga.total_acreedor IS 'Suma de saldos acreedores.';
COMMENT ON COLUMN cierre.balanza_carga.validacion     IS 'Resultado de las validaciones V0 a V5 con cada incidencia (cuenta, diferencia, mensaje).';
COMMENT ON COLUMN cierre.balanza_carga.cargado_por    IS 'Quién la subió.';
COMMENT ON COLUMN cierre.balanza_carga.cargado_en     IS 'Fecha de carga.';

CREATE TABLE cierre.balanza_renglon (
    id             bigint         GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    carga_id       bigint         NOT NULL REFERENCES cierre.balanza_carga (id) ON DELETE CASCADE,
    fila           integer        NOT NULL,
    clave          varchar(16)    NOT NULL,
    descripcion    varchar(200)   NOT NULL,
    cuenta_id      bigint         REFERENCES catalogo.cuenta (id),
    saldo_inicial  numeric(18,2)  NOT NULL DEFAULT 0,
    cargos         numeric(18,2)  NOT NULL DEFAULT 0,
    abonos         numeric(18,2)  NOT NULL DEFAULT 0,
    saldo_final    numeric(18,2)  NOT NULL DEFAULT 0,
    UNIQUE (carga_id, clave)
);
COMMENT ON TABLE  cierre.balanza_renglon IS 'Renglones de cada balanza. Los de la carga GUARDADA son los saldos oficiales del periodo.';
COMMENT ON COLUMN cierre.balanza_renglon.id            IS 'Identificador del renglón.';
COMMENT ON COLUMN cierre.balanza_renglon.carga_id      IS 'Carga a la que pertenece.';
COMMENT ON COLUMN cierre.balanza_renglon.fila          IS 'Fila del Excel (para señalar errores).';
COMMENT ON COLUMN cierre.balanza_renglon.clave         IS 'Clave de cuenta tal como viene en el archivo.';
COMMENT ON COLUMN cierre.balanza_renglon.descripcion   IS 'Descripción tal como viene en el archivo.';
COMMENT ON COLUMN cierre.balanza_renglon.cuenta_id     IS 'Cuenta del catálogo de la empresa. Vacío si la clave no existe en el catálogo (incidencia V1).';
COMMENT ON COLUMN cierre.balanza_renglon.saldo_inicial IS 'Saldo inicial.';
COMMENT ON COLUMN cierre.balanza_renglon.cargos        IS 'Cargos del mes.';
COMMENT ON COLUMN cierre.balanza_renglon.abonos        IS 'Abonos del mes.';
COMMENT ON COLUMN cierre.balanza_renglon.saldo_final   IS 'Saldo final.';

CREATE TABLE cierre.cifra (
    periodo_id      bigint         NOT NULL REFERENCES cierre.periodo (id) ON DELETE CASCADE,
    modulo          char(2)        NOT NULL CHECK (modulo IN ('M1', 'M2', 'M3', 'M4')),
    clave           varchar(40)    NOT NULL CHECK (clave ~ '^[A-Z0-9_]+$'),
    valor           numeric(18,6)  NOT NULL,
    origen          varchar(8)     NOT NULL CHECK (origen IN ('CALCULO', 'MANUAL', 'ARCHIVO', 'BANXICO')),
    archivo_id      bigint         REFERENCES sistema.archivo (id),
    registrado_por  bigint         REFERENCES acceso.usuario (id),
    registrado_en   timestamptz    NOT NULL DEFAULT now(),
    PRIMARY KEY (periodo_id, modulo, clave)
);
COMMENT ON TABLE  cierre.cifra IS 'Cifras clave del periodo: las que calcula cada módulo y los datos que se capturan a mano. El M4 las cruza.';
COMMENT ON COLUMN cierre.cifra.periodo_id     IS 'Periodo.';
COMMENT ON COLUMN cierre.cifra.modulo         IS 'Módulo que la produce o la pide: M1, M2, M3 o M4.';
COMMENT ON COLUMN cierre.cifra.clave          IS 'Concepto, p. ej. ISR_A_PAGAR, IVA_A_CARGO, SUA_IMPORTE, INPC_MES. La lista vive en la API.';
COMMENT ON COLUMN cierre.cifra.valor          IS 'Importe, factor o índice (6 decimales).';
COMMENT ON COLUMN cierre.cifra.origen         IS 'CALCULO (sistema), MANUAL (capturado), ARCHIVO (p. ej. SUA) o BANXICO.';
COMMENT ON COLUMN cierre.cifra.archivo_id     IS 'Evidencia cuando el dato viene de un archivo.';
COMMENT ON COLUMN cierre.cifra.registrado_por IS 'Quién la capturó (vacío si la calculó el sistema).';
COMMENT ON COLUMN cierre.cifra.registrado_en  IS 'Fecha de registro.';

CREATE TABLE cierre.documento (
    id                 bigint         GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id         bigint         NOT NULL REFERENCES cierre.periodo (id) ON DELETE CASCADE,
    tipo               varchar(20)    NOT NULL
                       CHECK (tipo IN ('PAPEL_TRABAJO', 'EF_BG', 'EF_ER', 'EF_ECC', 'EF_EFE', 'CHECKLIST',
                                       'CEDULA_RESUMEN', 'CEDULA_EF', 'CEDULA_ISR', 'CEDULA_IVA',
                                       'CEDULA_IMSS', 'CEDULA_CHECKLIST')),
    version            smallint       NOT NULL DEFAULT 1 CHECK (version >= 1),
    es_vigente         boolean        NOT NULL DEFAULT true,
    contenido          jsonb          NOT NULL,
    cuadra             boolean,
    diferencia         numeric(18,2),
    archivo_id         bigint         REFERENCES sistema.archivo (id),
    huella             char(64)       CHECK (huella ~ '^[0-9a-f]{64}$'),
    generado_por       bigint         REFERENCES acceso.usuario (id),
    generado_en        timestamptz    NOT NULL DEFAULT now(),
    publicado_por      bigint         REFERENCES acceso.usuario (id),
    publicado_en       timestamptz,
    revocado_en        timestamptz,
    motivo_revocacion  varchar(300),
    UNIQUE (periodo_id, tipo, version),
    CHECK ((publicado_por IS NULL) = (publicado_en IS NULL)),
    CHECK (publicado_en IS NULL OR (tipo LIKE 'CEDULA%' AND huella IS NOT NULL)),
    CHECK ((revocado_en IS NULL) = (motivo_revocacion IS NULL))
);
CREATE UNIQUE INDEX documento_vigente_uq ON cierre.documento (periodo_id, tipo) WHERE es_vigente;
COMMENT ON TABLE  cierre.documento IS 'Todo lo que genera el cierre, con versiones: papeles de trabajo (M2), estados financieros (M3), checklist (M4) y cédulas publicadas al cliente.';
COMMENT ON COLUMN cierre.documento.id                IS 'Identificador del documento.';
COMMENT ON COLUMN cierre.documento.periodo_id        IS 'Periodo.';
COMMENT ON COLUMN cierre.documento.tipo              IS 'PAPEL_TRABAJO; EF_BG, EF_ER, EF_ECC, EF_EFE (estados financieros); CHECKLIST; CEDULA_RESUMEN, CEDULA_EF, CEDULA_ISR, CEDULA_IVA, CEDULA_IMSS, CEDULA_CHECKLIST.';
COMMENT ON COLUMN cierre.documento.version           IS 'Versión dentro del periodo; sube cada vez que se vuelve a generar.';
COMMENT ON COLUMN cierre.documento.es_vigente        IS 'true = la versión que cuenta. Solo una vigente por periodo y tipo.';
COMMENT ON COLUMN cierre.documento.contenido         IS 'Documento armado: renglones, totales, formato y plantilla usada, cruces del checklist o firmas de la cédula (nombre y puesto al publicar).';
COMMENT ON COLUMN cierre.documento.cuadra            IS 'Estados financieros y checklist: true si cuadra dentro de la tolerancia.';
COMMENT ON COLUMN cierre.documento.diferencia        IS 'Diferencia de cuadre o diferencia máxima de los cruces.';
COMMENT ON COLUMN cierre.documento.archivo_id        IS 'PDF o Excel generado.';
COMMENT ON COLUMN cierre.documento.huella            IS 'Cédulas: SHA-256 del contenido; se imprime en el PDF para verificar que es auténtico.';
COMMENT ON COLUMN cierre.documento.generado_por      IS 'Quién lo generó.';
COMMENT ON COLUMN cierre.documento.generado_en       IS 'Fecha de generación.';
COMMENT ON COLUMN cierre.documento.publicado_por     IS 'Cédulas: quién autorizó la publicación al cliente.';
COMMENT ON COLUMN cierre.documento.publicado_en      IS 'Cédulas: fecha de publicación. Vacío = no publicada.';
COMMENT ON COLUMN cierre.documento.revocado_en       IS 'Cédulas: fecha de revocación. Una cédula publicada no se modifica; solo se revoca.';
COMMENT ON COLUMN cierre.documento.motivo_revocacion IS 'Motivo de la revocación (obligatorio al revocar).';


-- =============================================================================
-- 5. SISTEMA (bitácora y notificaciones)
-- =============================================================================

CREATE TABLE sistema.bitacora (
    id          bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha       timestamptz   NOT NULL DEFAULT now(),
    usuario_id  bigint,
    accion      varchar(80)   NOT NULL,
    entidad     varchar(60),
    entidad_id  varchar(40),
    empresa_id  bigint,
    periodo_id  bigint,
    detalle     varchar(600),
    antes       jsonb,
    despues     jsonb,
    ip          inet
);
COMMENT ON TABLE  sistema.bitacora IS 'Registro de todo lo que pasa: acciones de usuarios, cambios con antes/después, descargas de cédulas y procesos automáticos (INPC). Sin FK a propósito: se conserva aunque cambien los datos.';
COMMENT ON COLUMN sistema.bitacora.id         IS 'Identificador del registro.';
COMMENT ON COLUMN sistema.bitacora.fecha      IS 'Fecha y hora.';
COMMENT ON COLUMN sistema.bitacora.usuario_id IS 'Usuario que hizo la acción (vacío si fue el sistema).';
COMMENT ON COLUMN sistema.bitacora.accion     IS 'Qué pasó, p. ej. LOGIN, CARGAR_BALANZA, DESCARGAR_CEDULA, SINCRONIZAR_INPC.';
COMMENT ON COLUMN sistema.bitacora.entidad    IS 'Tabla o tipo de dato afectado.';
COMMENT ON COLUMN sistema.bitacora.entidad_id IS 'Identificador del registro afectado.';
COMMENT ON COLUMN sistema.bitacora.empresa_id IS 'Empresa relacionada, para filtrar.';
COMMENT ON COLUMN sistema.bitacora.periodo_id IS 'Periodo relacionado, para filtrar.';
COMMENT ON COLUMN sistema.bitacora.detalle    IS 'Descripción legible.';
COMMENT ON COLUMN sistema.bitacora.antes      IS 'Valores anteriores en cambios de configuración sensible.';
COMMENT ON COLUMN sistema.bitacora.despues    IS 'Valores nuevos.';
COMMENT ON COLUMN sistema.bitacora.ip         IS 'Dirección IP de origen.';

CREATE TABLE sistema.notificacion (
    id          bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id  bigint        NOT NULL REFERENCES acceso.usuario (id) ON DELETE CASCADE,
    titulo      varchar(150)  NOT NULL,
    mensaje     varchar(500)  NOT NULL,
    url         varchar(300),
    periodo_id  bigint        REFERENCES cierre.periodo (id) ON DELETE CASCADE,
    creada_en   timestamptz   NOT NULL DEFAULT now(),
    leida_en    timestamptz
);
COMMENT ON TABLE  sistema.notificacion IS 'Avisos para cada usuario dentro de la app (y por push si tiene suscripción).';
COMMENT ON COLUMN sistema.notificacion.id         IS 'Identificador del aviso.';
COMMENT ON COLUMN sistema.notificacion.usuario_id IS 'Destinatario.';
COMMENT ON COLUMN sistema.notificacion.titulo     IS 'Título corto.';
COMMENT ON COLUMN sistema.notificacion.mensaje    IS 'Texto del aviso.';
COMMENT ON COLUMN sistema.notificacion.url        IS 'Pantalla a la que lleva al tocarlo.';
COMMENT ON COLUMN sistema.notificacion.periodo_id IS 'Periodo relacionado, si aplica.';
COMMENT ON COLUMN sistema.notificacion.creada_en  IS 'Fecha de envío.';
COMMENT ON COLUMN sistema.notificacion.leida_en   IS 'Fecha de lectura. Vacío = no leída.';


-- =============================================================================
-- 6. DATOS DE REFERENCIA
-- =============================================================================

INSERT INTO acceso.rol (id, clave, nombre, tipo_usuario, permisos) VALUES
 (1, 'SA',       'SUPERADMINISTRADOR', 'INTERNO',
  '{aprobar,capturar,cedulas,checklist,consultar,enviarRevision,formatoSupervisor,generarEF,gestionarEmpresas,nuevoPeriodo,parametros,publicar}'),
 (2, 'SOCIO',    'SOCIO',    'INTERNO', '{aprobar,cedulas,checklist,consultar,formatoSupervisor,generarEF,publicar}'),
 (3, 'ASESOR',   'ASESOR',   'INTERNO', '{aprobar,cedulas,checklist,consultar,formatoSupervisor,generarEF}'),
 (4, 'CONTADOR', 'CONTADOR', 'INTERNO', '{capturar,cedulas,checklist,consultar,enviarRevision,generarEF,nuevoPeriodo}'),
 (5, 'CLIENTE',  'CLIENTE',  'CLIENTE', '{cedulas}');

INSERT INTO catalogo.tipo_sociedad (clave, nombre, persona) VALUES
 ('S.A. DE C.V.',       'Sociedad Anónima de Capital Variable',                       'MORAL'),
 ('S. DE R.L. DE C.V.', 'Sociedad de Responsabilidad Limitada de Capital Variable',   'MORAL'),
 ('S.A.P.I. DE C.V.',   'Sociedad Anónima Promotora de Inversión de Capital Variable', 'MORAL'),
 ('S.A.S.',             'Sociedad por Acciones Simplificada',                         'MORAL'),
 ('S.C.',               'Sociedad Civil',                                             'MORAL'),
 ('PERSONA FÍSICA',     'Persona física con actividad empresarial o profesional',     'FISICA');

INSERT INTO catalogo.regimen_fiscal (clave, descripcion, aplica_moral, aplica_fisica) VALUES
 ('601', 'General de Ley Personas Morales',                                true,  false),
 ('603', 'Personas Morales con Fines no Lucrativos',                       true,  false),
 ('612', 'Personas Físicas con Actividades Empresariales y Profesionales', false, true),
 ('626', 'Régimen Simplificado de Confianza',                              true,  true);

INSERT INTO sistema.parametro (clave, valor, descripcion) VALUES
 ('TOLERANCIA_MXN', '5.00', 'Diferencia máxima tolerada en M1 (cuadre) y M4 (cruces), en pesos.');
