-- =============================================================================
--  KIT FINANCIERO 2026 · MODELO DE DATOS v2 (producción) · PostgreSQL 17
-- =============================================================================
--  Ejecutar en una base vacía y en UNA sola transacción:
--      psql -v ON_ERROR_STOP=1 -1 -d kit_financiero -f db/modelo_v2.sql
--
--  Convenciones
--  · 6 esquemas por dominio: acceso, catalogo, cartera, cierre, publicacion, sistema.
--  · Tablas y columnas en español, singular y snake_case. PK "id" bigint IDENTITY
--    (smallint en catálogos chicos). Fechas en timestamptz (UTC en el servidor).
--  · Importes en el dominio "dinero" = numeric(18,2). Nunca float.
--  · Estados y tipos fijos con CHECK; catálogos que el SA administra, en tabla.
--  · Nada se borra en la operación: se desactiva (activa/activo = false), se
--    versiona (version + es_vigente) o se revoca (cédulas).
--  · La aplicación identifica al usuario en cada transacción con:
--        SET LOCAL kitfin.usuario_id = '<id>';
--    Los disparadores de auditoría y del flujo lo leen con sistema.usuario_actual().
--  · Migración de periodos anteriores (sin checklist ni cédulas):
--        SET LOCAL kitfin.carga_historica = 'on';
--    El flujo sigue validando la máquina de estados pero omite los requisitos de cada paso.
-- =============================================================================

SET client_min_messages = warning;

-- -----------------------------------------------------------------------------
-- 0. Esquemas, dominios y funciones comunes
-- -----------------------------------------------------------------------------

CREATE SCHEMA acceso;
CREATE SCHEMA catalogo;
CREATE SCHEMA cartera;
CREATE SCHEMA cierre;
CREATE SCHEMA publicacion;
CREATE SCHEMA sistema;

COMMENT ON SCHEMA acceso      IS 'Usuarios, roles, permisos y sesiones.';
COMMENT ON SCHEMA catalogo    IS 'Catálogos maestros del despacho: cuentas, sociedades, regímenes, plantillas, formatos, conceptos e INPC.';
COMMENT ON SCHEMA cartera     IS 'Empresas cliente y su configuración: catálogo propio, asignaciones, datos fiscales y activos.';
COMMENT ON SCHEMA cierre      IS 'Cierre mensual: periodo, flujo de estados y módulos M1 a M4.';
COMMENT ON SCHEMA publicacion IS 'Cédulas autorizadas para el cliente, firmas y descargas.';
COMMENT ON SCHEMA sistema     IS 'Parámetros, archivos, bitácora, auditoría, notificaciones, trabajos y datos de demostración.';

-- Dominios compartidos (en public para usarlos sin calificar)
CREATE DOMAIN dinero        AS numeric(18,2);
CREATE DOMAIN clave_cuenta  AS varchar(16) CHECK (VALUE ~ '^[1-9][0-9]{15}$');
CREATE DOMAIN rfc_mx        AS varchar(13) CHECK (VALUE ~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$');
CREATE DOMAIN mes_num       AS smallint    CHECK (VALUE BETWEEN 1 AND 12);
CREATE DOMAIN ejercicio_num AS smallint    CHECK (VALUE BETWEEN 2000 AND 2100);
CREATE DOMAIN hash_sha256   AS char(64)    CHECK (VALUE ~ '^[0-9a-f]{64}$');

COMMENT ON DOMAIN dinero       IS 'Importe en pesos con 2 decimales.';
COMMENT ON DOMAIN clave_cuenta IS 'Clave digital de 16 dígitos = 4 niveles × 4 dígitos (RUBRO-GRUPO-CUENTA-SUBCUENTA).';
COMMENT ON DOMAIN rfc_mx       IS 'RFC en mayúsculas: 12 posiciones persona moral, 13 persona física.';

CREATE FUNCTION sistema.usuario_actual() RETURNS bigint
LANGUAGE sql STABLE AS $$
    SELECT nullif(current_setting('kitfin.usuario_id', true), '')::bigint
$$;
COMMENT ON FUNCTION sistema.usuario_actual() IS 'Usuario de la transacción (SET LOCAL kitfin.usuario_id). NULL en procesos del sistema.';

CREATE FUNCTION sistema.fn_tocar_actualizado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    NEW.actualizado_en := now();
    RETURN NEW;
END $$;

CREATE FUNCTION sistema.fn_solo_insercion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION '%.%: REGISTRO INMUTABLE (SOLO SE PERMITE INSERTAR)', TG_TABLE_SCHEMA, TG_TABLE_NAME
        USING ERRCODE = 'integrity_constraint_violation';
END $$;

-- Expresiones de la jerarquía de la clave de 16 dígitos (inmutables: se usan en columnas generadas)
CREATE FUNCTION catalogo.nivel_clave(c text) RETURNS smallint
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE WHEN substr(c, 13, 4) <> '0000' THEN 4
                WHEN substr(c,  9, 4) <> '0000' THEN 3
                WHEN substr(c,  5, 4) <> '0000' THEN 2
                ELSE 1 END::smallint
$$;

CREATE FUNCTION catalogo.clave_padre(c text) RETURNS varchar(16)
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE catalogo.nivel_clave(c)
                WHEN 4 THEN substr(c, 1, 12) || '0000'
                WHEN 3 THEN substr(c, 1, 8)  || '00000000'
                WHEN 2 THEN substr(c, 1, 4)  || '000000000000'
           END
$$;

CREATE FUNCTION catalogo.codigo_mayor(c text) RETURNS char(4)
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
    SELECT CASE catalogo.nivel_clave(c)
                WHEN 1 THEN substr(c, 1, 4)
                WHEN 2 THEN substr(c, 5, 4)
                ELSE substr(c, 9, 4)
           END
$$;
COMMENT ON FUNCTION catalogo.codigo_mayor(text) IS 'Código de 4 dígitos de la cuenta de mayor (en N4 regresa el de su cuenta N3).';


-- =============================================================================
-- 1. ACCESO
-- =============================================================================

CREATE TABLE acceso.rol (
    id            smallint     PRIMARY KEY,
    clave         varchar(20)  NOT NULL UNIQUE,
    nombre        varchar(80)  NOT NULL,
    descripcion   varchar(300) NOT NULL DEFAULT '',
    tipo_usuario  varchar(10)  NOT NULL,
    CONSTRAINT ck_rol_clave CHECK (clave IN ('SA','SOCIO','ASESOR','CONTADOR','CLIENTE')),
    CONSTRAINT ck_rol_tipo  CHECK (tipo_usuario IN ('INTERNO','CLIENTE')),
    CONSTRAINT uq_rol_tipo  UNIQUE (id, tipo_usuario)
);
COMMENT ON TABLE  acceso.rol IS 'Los 5 roles fijos del sistema. El CHECK impide crear otros.';
COMMENT ON COLUMN acceso.rol.tipo_usuario IS 'INTERNO (personal del despacho) o CLIENTE. Un usuario solo puede tener un rol de su mismo tipo.';

CREATE TABLE acceso.permiso (
    id            smallint     PRIMARY KEY,
    clave         varchar(50)  NOT NULL UNIQUE,
    descripcion   varchar(200) NOT NULL,
    ambito        varchar(10)  NOT NULL DEFAULT 'INTERNO',
    protegido_sa  boolean      NOT NULL DEFAULT false,
    CONSTRAINT ck_permiso_ambito CHECK (ambito IN ('INTERNO','CLIENTE','AMBOS'))
);
COMMENT ON TABLE  acceso.permiso IS 'Acciones del sistema. La matriz rol-permiso la administra el SA.';
COMMENT ON COLUMN acceso.permiso.ambito IS 'A qué tipo de rol se puede asignar: INTERNO, CLIENTE o AMBOS.';
COMMENT ON COLUMN acceso.permiso.protegido_sa IS 'true = el SA no lo puede perder (gestión de empresas, parámetros, consulta).';

CREATE TABLE acceso.rol_permiso (
    rol_id      smallint NOT NULL REFERENCES acceso.rol(id) ON DELETE CASCADE,
    permiso_id  smallint NOT NULL REFERENCES acceso.permiso(id) ON DELETE CASCADE,
    PRIMARY KEY (rol_id, permiso_id)
);
CREATE INDEX ix_rol_permiso_permiso ON acceso.rol_permiso (permiso_id);
COMMENT ON TABLE acceso.rol_permiso IS 'Matriz de permisos. Un disparador valida el ámbito y los permisos protegidos del SA.';

CREATE TABLE acceso.usuario (
    id               bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo             varchar(10)  NOT NULL,
    rol_id           smallint     NOT NULL,
    empleado_id      varchar(40)  UNIQUE,
    usuario          varchar(120) NOT NULL,
    nombre           varchar(150) NOT NULL,
    correo           varchar(150),
    puesto           varchar(120),
    activo           boolean      NOT NULL DEFAULT true,
    sincronizado_en  timestamptz,
    ultimo_acceso    timestamptz,
    creado_en        timestamptz  NOT NULL DEFAULT now(),
    actualizado_en   timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_usuario_tipo     CHECK (tipo IN ('INTERNO','CLIENTE')),
    CONSTRAINT fk_usuario_rol      FOREIGN KEY (rol_id, tipo) REFERENCES acceso.rol(id, tipo_usuario),
    CONSTRAINT ck_usuario_empleado CHECK ((tipo = 'INTERNO') = (empleado_id IS NOT NULL)),
    CONSTRAINT ck_usuario_correo   CHECK (correo IS NULL OR correo ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
    CONSTRAINT ck_usuario_cliente_correo CHECK (tipo <> 'CLIENTE' OR correo IS NOT NULL),
    CONSTRAINT uq_usuario_tipo     UNIQUE (id, tipo)
);
CREATE UNIQUE INDEX uq_usuario_login ON acceso.usuario (lower(usuario));
CREATE INDEX ix_usuario_rol ON acceso.usuario (rol_id) WHERE activo;
COMMENT ON TABLE  acceso.usuario IS 'Usuarios del sistema. Internos: la contraseña vive en la BD de personal (SQL Server). Clientes: credencial local.';
COMMENT ON COLUMN acceso.usuario.empleado_id IS 'Enlace lógico con la BD de personal (SQL Server). No es FK: son bases distintas. Obligatorio para INTERNO.';
COMMENT ON COLUMN acceso.usuario.usuario IS 'Login. Único sin distinguir mayúsculas. Para CLIENTE es su correo.';
COMMENT ON COLUMN acceso.usuario.nombre IS 'Copia (caché) de personal; se refresca en el login y en la sincronización nocturna.';

CREATE TABLE acceso.credencial_cliente (
    usuario_id         bigint       PRIMARY KEY,
    tipo_usuario       varchar(10)  NOT NULL DEFAULT 'CLIENTE',
    password_hash      varchar(255) NOT NULL,
    intentos_fallidos  smallint     NOT NULL DEFAULT 0,
    bloqueado_hasta    timestamptz,
    debe_cambiar       boolean      NOT NULL DEFAULT true,
    actualizado_en     timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_credencial_tipo     CHECK (tipo_usuario = 'CLIENTE'),
    CONSTRAINT ck_credencial_intentos CHECK (intentos_fallidos >= 0),
    CONSTRAINT fk_credencial_usuario  FOREIGN KEY (usuario_id, tipo_usuario)
        REFERENCES acceso.usuario(id, tipo) ON DELETE CASCADE
);
COMMENT ON TABLE  acceso.credencial_cliente IS 'Contraseña Argon2 solo para usuarios CLIENTE (la FK compuesta impide crearla para internos).';

CREATE TABLE acceso.sesion (
    id           bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id   bigint       NOT NULL REFERENCES acceso.usuario(id) ON DELETE CASCADE,
    familia      uuid         NOT NULL,
    token_hash   hash_sha256  NOT NULL UNIQUE,
    creado_en    timestamptz  NOT NULL DEFAULT now(),
    expira_en    timestamptz  NOT NULL,
    usado_en     timestamptz,
    revocado_en  timestamptz,
    ip           inet,
    agente       varchar(300),
    CONSTRAINT ck_sesion_expira CHECK (expira_en > creado_en)
);
CREATE INDEX ix_sesion_usuario ON acceso.sesion (usuario_id) WHERE revocado_en IS NULL;
CREATE INDEX ix_sesion_familia ON acceso.sesion (familia);
COMMENT ON TABLE  acceso.sesion IS 'Tokens de refresco (cookie httpOnly) con rotación.';
COMMENT ON COLUMN acceso.sesion.familia IS 'Cadena de rotación: si llega un token ya usado se revoca toda la familia (robo de token).';


-- =============================================================================
-- 2. SISTEMA (archivos; el resto al final porque depende de otras áreas)
-- =============================================================================

CREATE TABLE sistema.archivo (
    id               bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    uid              uuid         NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    categoria        varchar(20)  NOT NULL,
    nombre_original  varchar(255) NOT NULL,
    tipo_mime        varchar(120) NOT NULL,
    tamano_bytes     bigint       NOT NULL,
    sha256           hash_sha256  NOT NULL,
    almacen          varchar(10)  NOT NULL DEFAULT 'LOCAL',
    ruta             varchar(500) NOT NULL,
    subido_por       bigint       REFERENCES acceso.usuario(id),
    subido_en        timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_archivo_categoria CHECK (categoria IN ('BALANZA','PLANTILLA','PAPEL','ESTADO_FINANCIERO','CEDULA','SUA','OTRO')),
    CONSTRAINT ck_archivo_almacen   CHECK (almacen IN ('LOCAL','S3')),
    CONSTRAINT ck_archivo_tamano    CHECK (tamano_bytes >= 0),
    CONSTRAINT uq_archivo_ruta      UNIQUE (almacen, ruta)
);
CREATE INDEX ix_archivo_sha256 ON sistema.archivo (sha256);
CREATE TRIGGER trg_archivo_inmutable BEFORE UPDATE ON sistema.archivo
    FOR EACH ROW EXECUTE FUNCTION sistema.fn_solo_insercion();
COMMENT ON TABLE  sistema.archivo IS 'Metadatos de todo archivo cargado o generado. El contenido vive en disco o S3/MinIO; aquí solo ruta y huella.';
COMMENT ON COLUMN sistema.archivo.uid IS 'Identificador público (URLs de descarga) para no exponer el id secuencial.';
COMMENT ON COLUMN sistema.archivo.sha256 IS 'Huella del contenido: detecta duplicados y prueba que el archivo no cambió.';


-- =============================================================================
-- 3. CATÁLOGO
-- =============================================================================

CREATE TABLE catalogo.tipo_sociedad (
    id            smallint    GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clave         varchar(30) NOT NULL UNIQUE,
    persona       varchar(6)  NOT NULL,
    longitud_rfc  smallint    GENERATED ALWAYS AS (CASE persona WHEN 'MORAL' THEN 12 ELSE 13 END) STORED,
    activo        boolean     NOT NULL DEFAULT true,
    CONSTRAINT ck_tipo_sociedad_persona CHECK (persona IN ('MORAL','FISICA')),
    CONSTRAINT uq_tipo_sociedad_persona UNIQUE (id, persona)
);
COMMENT ON TABLE catalogo.tipo_sociedad IS 'S.A. de C.V., S. de R.L., S.A.P.I., S.A.S., S.C., persona física…';

CREATE TABLE catalogo.regimen_fiscal (
    clave          char(3)      PRIMARY KEY,
    descripcion    varchar(200) NOT NULL,
    aplica_moral   boolean      NOT NULL,
    aplica_fisica  boolean      NOT NULL,
    vigente        boolean      NOT NULL DEFAULT true,
    CONSTRAINT ck_regimen_aplica CHECK (aplica_moral OR aplica_fisica),
    CONSTRAINT ck_regimen_clave  CHECK (clave ~ '^[0-9]{3}$')
);
COMMENT ON TABLE catalogo.regimen_fiscal IS 'Catálogo c_RegimenFiscal del SAT.';

CREATE TABLE catalogo.agrupador_sat (
    codigo         varchar(10)  PRIMARY KEY,
    descripcion    varchar(250) NOT NULL,
    nivel          smallint     NOT NULL,
    codigo_padre   varchar(10)  REFERENCES catalogo.agrupador_sat(codigo),
    CONSTRAINT ck_agrupador_codigo CHECK (codigo ~ '^[0-9]{3}(\.[0-9]{1,2})?$'),
    CONSTRAINT ck_agrupador_nivel  CHECK (nivel IN (1, 2))
);
COMMENT ON TABLE catalogo.agrupador_sat IS 'Código agrupador del SAT (Anexo 24, contabilidad electrónica). Se carga del catálogo oficial.';

CREATE TABLE catalogo.cuenta_general (
    id             integer      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clave          clave_cuenta NOT NULL UNIQUE,
    nombre         varchar(150) NOT NULL,
    naturaleza     char(1)      NOT NULL,
    agrupador_sat  varchar(10)  REFERENCES catalogo.agrupador_sat(codigo),
    nota           varchar(300),
    activa         boolean      NOT NULL DEFAULT true,
    nivel          smallint     GENERATED ALWAYS AS (catalogo.nivel_clave(clave)) STORED,
    rubro          smallint     GENERATED ALWAYS AS (substr(clave, 1, 1)::smallint) STORED,
    codigo         char(4)      GENERATED ALWAYS AS (catalogo.codigo_mayor(clave)) STORED,
    clave_padre    varchar(16)  GENERATED ALWAYS AS (catalogo.clave_padre(clave)) STORED,
    CONSTRAINT ck_cg_naturaleza CHECK (naturaleza IN ('D','A')),
    CONSTRAINT ck_cg_sin_huecos CHECK (
        NOT (substr(clave, 5, 4) = '0000' AND substr(clave, 9, 8) <> '00000000') AND
        NOT (substr(clave, 9, 4) = '0000' AND substr(clave, 13, 4) <> '0000')),
    CONSTRAINT fk_cg_padre FOREIGN KEY (clave_padre) REFERENCES catalogo.cuenta_general(clave)
        DEFERRABLE INITIALLY IMMEDIATE
);
CREATE INDEX ix_cg_padre ON catalogo.cuenta_general (clave_padre);
COMMENT ON TABLE  catalogo.cuenta_general IS 'Catálogo precargado del despacho (N1 a N3 y subcuentas N4 por defecto). Cada empresa recibe una copia.';
COMMENT ON COLUMN catalogo.cuenta_general.clave IS 'Clave digital de 16 dígitos, p. ej. 1000-1100-1102-0000.';
COMMENT ON COLUMN catalogo.cuenta_general.nivel IS 'Calculado de la clave: 1 RUBRO, 2 GRUPO, 3 CUENTA, 4 SUBCUENTA.';
COMMENT ON COLUMN catalogo.cuenta_general.clave_padre IS 'Calculada de la clave. La FK garantiza que todo nivel tenga a su padre.';
COMMENT ON COLUMN catalogo.cuenta_general.naturaleza IS 'D deudora / A acreedora.';

CREATE TABLE catalogo.plantilla_papel (
    id                smallint     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tipo_sociedad_id  smallint     NOT NULL REFERENCES catalogo.tipo_sociedad(id),
    version           smallint     NOT NULL,
    nombre            varchar(200) NOT NULL,
    vigente_desde     date         NOT NULL,
    archivo_id        bigint       REFERENCES sistema.archivo(id),
    responsable_id    bigint       REFERENCES acceso.usuario(id),
    activa            boolean      NOT NULL DEFAULT true,
    creada_en         timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_plantilla_version CHECK (version >= 1),
    CONSTRAINT uq_plantilla_version UNIQUE (tipo_sociedad_id, version)
);
CREATE UNIQUE INDEX uq_plantilla_activa ON catalogo.plantilla_papel (tipo_sociedad_id) WHERE activa;
COMMENT ON TABLE catalogo.plantilla_papel IS 'Plantilla Excel de papeles de trabajo (M2) por tipo de sociedad, versionada. Una sola activa por tipo.';

CREATE TABLE catalogo.formato_ef (
    id              integer      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nombre          varchar(120) NOT NULL,
    origen          varchar(10)  NOT NULL,
    empresa_id      bigint,                       -- FK a cartera.empresa (se agrega en la sección 4)
    copiado_de_id   integer      REFERENCES catalogo.formato_ef(id),
    color           varchar(10)  NOT NULL DEFAULT 'AZUL',
    detalle         varchar(10)  NOT NULL DEFAULT 'CUENTA',
    firmas          boolean      NOT NULL DEFAULT true,
    leyenda         varchar(200) NOT NULL DEFAULT 'CIFRAS EXPRESADAS EN PESOS MEXICANOS',
    activo          boolean      NOT NULL DEFAULT true,
    creado_por      bigint       REFERENCES acceso.usuario(id),
    creado_en       timestamptz  NOT NULL DEFAULT now(),
    actualizado_en  timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_formato_origen   CHECK (origen IN ('CLIENTE','SUPERVISOR')),
    CONSTRAINT ck_formato_empresa  CHECK ((origen = 'CLIENTE') = (empresa_id IS NOT NULL)),
    CONSTRAINT ck_formato_color    CHECK (color IN ('AZUL','VERDE','GRIS','VINO')),
    CONSTRAINT ck_formato_detalle  CHECK (detalle IN ('GRUPO','CUENTA','SUBCUENTA'))
);
CREATE INDEX ix_formato_empresa ON catalogo.formato_ef (empresa_id) WHERE activo;
COMMENT ON TABLE  catalogo.formato_ef IS 'Formatos de estados financieros (M3). CLIENTE: propio de una empresa (o copiado de otra). SUPERVISOR: del despacho, para todas.';
COMMENT ON COLUMN catalogo.formato_ef.copiado_de_id IS 'Formato de otro cliente del que se copió (opción "copiar de otro cliente").';

CREATE TABLE catalogo.tipo_cedula (
    clave                  varchar(12)  PRIMARY KEY,
    nombre                 varchar(120) NOT NULL,
    requiere_trabajadores  boolean      NOT NULL DEFAULT false,
    orden                  smallint     NOT NULL,
    activo                 boolean      NOT NULL DEFAULT true
);
COMMENT ON TABLE catalogo.tipo_cedula IS 'Cédulas que se publican al cliente. IMSS solo aplica si la empresa tiene trabajadores.';

CREATE TABLE catalogo.concepto (
    clave        varchar(40)  PRIMARY KEY,
    descripcion  varchar(200) NOT NULL,
    uso          varchar(10)  NOT NULL,
    unidad       varchar(8)   NOT NULL,
    CONSTRAINT ck_concepto_uso    CHECK (uso IN ('CAPTURA','CIFRA')),
    CONSTRAINT ck_concepto_unidad CHECK (unidad IN ('MXN','FACTOR','TASA','INDICE'))
);
COMMENT ON TABLE catalogo.concepto IS 'Diccionario único de conceptos: datos que se capturan en M2 y cifras clave que generan M1/M2/M3 y cruza el M4.';

CREATE TABLE catalogo.transicion_periodo (
    accion               varchar(20)  PRIMARY KEY,
    de_estado            varchar(12),
    a_estado             varchar(12)  NOT NULL,
    permiso_clave        varchar(50)  NOT NULL REFERENCES acceso.permiso(clave),
    requiere_comentario  boolean      NOT NULL DEFAULT false,
    descripcion          varchar(200) NOT NULL,
    CONSTRAINT uq_transicion UNIQUE (de_estado, a_estado),
    CONSTRAINT ck_transicion_estados CHECK (
        (de_estado IS NULL OR de_estado IN ('CAPTURA','EN_REVISION','APROBADO','PUBLICADO')) AND
        a_estado IN ('CAPTURA','EN_REVISION','APROBADO','PUBLICADO'))
);
COMMENT ON TABLE catalogo.transicion_periodo IS 'Máquina de estados del periodo. Solo estas transiciones existen; el disparador del flujo las valida.';

CREATE TABLE catalogo.indicador (
    id             smallint     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    clave          varchar(20)  NOT NULL UNIQUE,
    serie_banxico  varchar(20)  NOT NULL,
    descripcion    varchar(200) NOT NULL,
    base           varchar(80)
);
COMMENT ON TABLE catalogo.indicador IS 'Indicadores económicos (INPC = serie SP1 de Banxico).';

CREATE TABLE catalogo.indicador_valor (
    indicador_id   smallint      NOT NULL REFERENCES catalogo.indicador(id) ON DELETE CASCADE,
    periodo        date          NOT NULL,
    valor          numeric(12,6) NOT NULL,
    fuente         varchar(10)   NOT NULL,
    obtenido_en    timestamptz   NOT NULL DEFAULT now(),
    capturado_por  bigint        REFERENCES acceso.usuario(id),
    PRIMARY KEY (indicador_id, periodo),
    CONSTRAINT ck_indicador_periodo CHECK (extract(day FROM periodo) = 1),
    CONSTRAINT ck_indicador_fuente  CHECK (fuente IN ('BANXICO','MANUAL','MUESTRA')),
    CONSTRAINT ck_indicador_valor   CHECK (valor > 0),
    CONSTRAINT ck_indicador_manual  CHECK (fuente <> 'MANUAL' OR capturado_por IS NOT NULL)
);
COMMENT ON TABLE  catalogo.indicador_valor IS 'Valor mensual del indicador. El oficial (BANXICO) sustituye a MUESTRA/MANUAL.';
COMMENT ON COLUMN catalogo.indicador_valor.periodo IS 'Primer día del mes al que corresponde el valor.';

CREATE TABLE catalogo.indicador_sincronizacion (
    id            bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    indicador_id  smallint     NOT NULL REFERENCES catalogo.indicador(id) ON DELETE CASCADE,
    ejecutado_en  timestamptz  NOT NULL DEFAULT now(),
    estado        varchar(10)  NOT NULL,
    registros     integer      NOT NULL DEFAULT 0,
    mensaje       varchar(500) NOT NULL DEFAULT '',
    CONSTRAINT ck_sinc_estado CHECK (estado IN ('OK','SIN_DATOS','ERROR'))
);
CREATE INDEX ix_sinc_indicador ON catalogo.indicador_sincronizacion (indicador_id, ejecutado_en DESC);
COMMENT ON TABLE catalogo.indicador_sincronizacion IS 'Historial de descargas de Banxico (tarea diaria del 8 al 15 de cada mes).';


-- =============================================================================
-- 4. CARTERA (empresas)
-- =============================================================================

CREATE TABLE cartera.empresa (
    id                  bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rfc                 rfc_mx       NOT NULL UNIQUE,
    razon_social        varchar(200) NOT NULL,
    tipo_sociedad_id    smallint     NOT NULL,
    persona             varchar(6)   NOT NULL,
    regimen_clave       char(3)      REFERENCES catalogo.regimen_fiscal(clave),
    tiene_trabajadores  boolean      NOT NULL DEFAULT false,
    registro_patronal   varchar(11),
    acceso_cliente      boolean      NOT NULL DEFAULT false,
    activa              boolean      NOT NULL DEFAULT true,
    ejercicio_inicio    ejercicio_num NOT NULL,
    mes_inicio          mes_num      NOT NULL,
    creada_por          bigint       REFERENCES acceso.usuario(id),
    creada_en           timestamptz  NOT NULL DEFAULT now(),
    actualizado_en      timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT fk_empresa_tipo_sociedad FOREIGN KEY (tipo_sociedad_id, persona)
        REFERENCES catalogo.tipo_sociedad(id, persona),
    CONSTRAINT ck_empresa_rfc_longitud CHECK (length(rfc) = CASE persona WHEN 'MORAL' THEN 12 ELSE 13 END),
    CONSTRAINT ck_empresa_registro_patronal CHECK (registro_patronal IS NULL OR
        (tiene_trabajadores AND registro_patronal ~ '^[A-Z0-9]{11}$'))
);
CREATE INDEX ix_empresa_razon ON cartera.empresa (razon_social) WHERE activa;
COMMENT ON TABLE  cartera.empresa IS 'Empresas cliente del despacho. No se borran: se desactivan.';
COMMENT ON COLUMN cartera.empresa.persona IS 'MORAL/FISICA, copiada del tipo de sociedad (FK compuesta) para validar la longitud del RFC.';
COMMENT ON COLUMN cartera.empresa.ejercicio_inicio IS 'Ejercicio y mes del primer periodo que se trabaja en el sistema.';

ALTER TABLE catalogo.formato_ef
    ADD CONSTRAINT fk_formato_empresa FOREIGN KEY (empresa_id) REFERENCES cartera.empresa(id) ON DELETE CASCADE;

CREATE TABLE cartera.asignacion_empresa (
    id             bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id     bigint      NOT NULL REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    usuario_id     bigint      NOT NULL,
    tipo_usuario   varchar(10) NOT NULL DEFAULT 'INTERNO',
    funcion        varchar(10) NOT NULL,
    vigente_desde  date        NOT NULL DEFAULT current_date,
    vigente_hasta  date,
    asignado_por   bigint      REFERENCES acceso.usuario(id),
    CONSTRAINT ck_asignacion_funcion CHECK (funcion IN ('ELABORA','REVISA','AUTORIZA')),
    CONSTRAINT ck_asignacion_tipo    CHECK (tipo_usuario = 'INTERNO'),
    CONSTRAINT ck_asignacion_fechas  CHECK (vigente_hasta IS NULL OR vigente_hasta >= vigente_desde),
    CONSTRAINT fk_asignacion_usuario FOREIGN KEY (usuario_id, tipo_usuario) REFERENCES acceso.usuario(id, tipo)
);
CREATE UNIQUE INDEX uq_asignacion_vigente ON cartera.asignacion_empresa (empresa_id, funcion, usuario_id) WHERE vigente_hasta IS NULL;
CREATE UNIQUE INDEX uq_asignacion_elabora ON cartera.asignacion_empresa (empresa_id) WHERE funcion = 'ELABORA' AND vigente_hasta IS NULL;
CREATE INDEX ix_asignacion_usuario ON cartera.asignacion_empresa (usuario_id) WHERE vigente_hasta IS NULL;
COMMENT ON TABLE  cartera.asignacion_empresa IS 'Quién elabora, revisa y autoriza cada empresa, con vigencia. De aquí salen las firmas y la bandeja de pendientes.';
COMMENT ON COLUMN cartera.asignacion_empresa.vigente_hasta IS 'NULL = vigente. Se cierra en lugar de borrar para conservar quién firmó en periodos anteriores.';

CREATE TABLE cartera.cliente_empresa (
    usuario_id    bigint      NOT NULL,
    tipo_usuario  varchar(10) NOT NULL DEFAULT 'CLIENTE',
    empresa_id    bigint      NOT NULL REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    otorgado_por  bigint      REFERENCES acceso.usuario(id),
    otorgado_en   timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (usuario_id, empresa_id),
    CONSTRAINT ck_cliente_empresa_tipo CHECK (tipo_usuario = 'CLIENTE'),
    CONSTRAINT fk_cliente_empresa_usuario FOREIGN KEY (usuario_id, tipo_usuario)
        REFERENCES acceso.usuario(id, tipo) ON DELETE CASCADE
);
CREATE INDEX ix_cliente_empresa_empresa ON cartera.cliente_empresa (empresa_id);
COMMENT ON TABLE cartera.cliente_empresa IS 'Empresas que puede consultar cada usuario CLIENTE en el portal de cédulas.';

CREATE TABLE cartera.cuenta_empresa (
    id                 bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id         bigint       NOT NULL REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    clave              clave_cuenta NOT NULL,
    cuenta_general_id  integer      REFERENCES catalogo.cuenta_general(id),
    descripcion        varchar(150) NOT NULL,
    naturaleza         char(1)      NOT NULL,
    activa             boolean      NOT NULL DEFAULT true,
    nivel              smallint     GENERATED ALWAYS AS (catalogo.nivel_clave(clave)) STORED,
    rubro              smallint     GENERATED ALWAYS AS (substr(clave, 1, 1)::smallint) STORED,
    codigo             char(4)      GENERATED ALWAYS AS (catalogo.codigo_mayor(clave)) STORED,
    clave_padre        varchar(16)  GENERATED ALWAYS AS (catalogo.clave_padre(clave)) STORED,
    creada_por         bigint       REFERENCES acceso.usuario(id),
    creada_en          timestamptz  NOT NULL DEFAULT now(),
    actualizado_en     timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_ce_naturaleza CHECK (naturaleza IN ('D','A')),
    CONSTRAINT ck_ce_sin_huecos CHECK (
        NOT (substr(clave, 5, 4) = '0000' AND substr(clave, 9, 8) <> '00000000') AND
        NOT (substr(clave, 9, 4) = '0000' AND substr(clave, 13, 4) <> '0000')),
    CONSTRAINT ck_ce_mayor_del_general CHECK (nivel = 4 OR cuenta_general_id IS NOT NULL),
    CONSTRAINT uq_ce_clave   UNIQUE (empresa_id, clave),
    CONSTRAINT uq_ce_empresa UNIQUE (id, empresa_id),
    CONSTRAINT fk_ce_padre FOREIGN KEY (empresa_id, clave_padre) REFERENCES cartera.cuenta_empresa(empresa_id, clave)
        DEFERRABLE INITIALLY IMMEDIATE
);
COMMENT ON TABLE  cartera.cuenta_empresa IS 'Catálogo propio de cada empresa: copia del general (N1-N3) más sus subcuentas N4.';
COMMENT ON COLUMN cartera.cuenta_empresa.descripcion IS 'Lo único editable (en la app: solo subcuentas de activo). Clave y naturaleza son inmutables (disparador).';
COMMENT ON CONSTRAINT ck_ce_mayor_del_general ON cartera.cuenta_empresa IS 'Las cuentas de mayor (N1-N3) siempre vienen del catálogo general; la empresa solo crea subcuentas.';

CREATE TABLE cartera.parametro_anual (
    empresa_id            bigint        NOT NULL REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    ejercicio             ejercicio_num NOT NULL,
    coeficiente_utilidad  numeric(6,4),
    tasa_isr              numeric(5,4)  NOT NULL DEFAULT 0.30,
    PRIMARY KEY (empresa_id, ejercicio),
    CONSTRAINT ck_parametro_cu   CHECK (coeficiente_utilidad IS NULL OR coeficiente_utilidad BETWEEN 0 AND 1),
    CONSTRAINT ck_parametro_tasa CHECK (tasa_isr BETWEEN 0 AND 1)
);
COMMENT ON TABLE cartera.parametro_anual IS 'Parámetros fiscales por empresa y ejercicio (coeficiente de utilidad, tasa ISR).';

CREATE TABLE cartera.perdida_fiscal (
    id                 bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id         bigint        NOT NULL REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    ejercicio_origen   ejercicio_num NOT NULL,
    monto              dinero        NOT NULL,
    amortizado_previo  dinero        NOT NULL DEFAULT 0,
    CONSTRAINT ck_perdida_monto CHECK (monto > 0 AND amortizado_previo BETWEEN 0 AND monto),
    CONSTRAINT uq_perdida UNIQUE (empresa_id, ejercicio_origen)
);
COMMENT ON TABLE cartera.perdida_fiscal IS 'Pérdidas fiscales de ejercicios anteriores pendientes de amortizar.';

CREATE TABLE cartera.saldo_fiscal (
    empresa_id             bigint        NOT NULL REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    ejercicio              ejercicio_num NOT NULL,
    tipo                   varchar(5)    NOT NULL,
    saldo_inicial          dinero        NOT NULL,
    periodo_actualizacion  date          NOT NULL,
    PRIMARY KEY (empresa_id, ejercicio, tipo),
    CONSTRAINT ck_saldo_fiscal_tipo CHECK (tipo IN ('CUFIN','CUCA'))
);
COMMENT ON TABLE cartera.saldo_fiscal IS 'Saldos iniciales de CUFIN y CUCA por ejercicio y fecha de su última actualización.';

CREATE TABLE cartera.activo_fijo (
    id                 bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id         bigint       NOT NULL REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    cuenta_empresa_id  bigint       NOT NULL,
    descripcion        varchar(150) NOT NULL,
    moi                dinero       NOT NULL,
    fecha_adquisicion  date         NOT NULL,
    fecha_baja         date,
    tasa_contable      numeric(5,4) NOT NULL,
    tasa_fiscal        numeric(5,4) NOT NULL,
    CONSTRAINT fk_activo_cuenta FOREIGN KEY (cuenta_empresa_id, empresa_id) REFERENCES cartera.cuenta_empresa(id, empresa_id),
    CONSTRAINT ck_activo_moi    CHECK (moi > 0),
    CONSTRAINT ck_activo_tasas  CHECK (tasa_contable BETWEEN 0 AND 1 AND tasa_fiscal BETWEEN 0 AND 1),
    CONSTRAINT ck_activo_baja   CHECK (fecha_baja IS NULL OR fecha_baja >= fecha_adquisicion)
);
CREATE INDEX ix_activo_empresa ON cartera.activo_fijo (empresa_id) WHERE fecha_baja IS NULL;
COMMENT ON TABLE  cartera.activo_fijo IS 'Activos fijos para depreciación contable y fiscal (M2, cierre fiscal).';
COMMENT ON COLUMN cartera.activo_fijo.moi IS 'Monto original de la inversión.';


-- =============================================================================
-- 5. CIERRE (periodo, flujo y módulos M1–M4)
-- =============================================================================

CREATE TABLE cierre.periodo (
    id                  bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    empresa_id          bigint        NOT NULL REFERENCES cartera.empresa(id),
    ejercicio           ejercicio_num NOT NULL,
    mes                 mes_num       NOT NULL,
    estado              varchar(12)   NOT NULL DEFAULT 'CAPTURA',
    estado_desde        timestamptz   NOT NULL DEFAULT now(),
    requiere_recalculo  boolean       NOT NULL DEFAULT false,
    plantilla_id        smallint      REFERENCES catalogo.plantilla_papel(id),
    fecha_corte         date          GENERATED ALWAYS AS ((make_date(ejercicio, mes, 1) + interval '1 month' - interval '1 day')::date) STORED,
    abierto_por         bigint        REFERENCES acceso.usuario(id),
    abierto_en          timestamptz   NOT NULL DEFAULT now(),
    CONSTRAINT ck_periodo_estado  CHECK (estado IN ('CAPTURA','EN_REVISION','APROBADO','PUBLICADO')),
    CONSTRAINT uq_periodo         UNIQUE (empresa_id, ejercicio, mes),
    CONSTRAINT uq_periodo_empresa UNIQUE (id, empresa_id)
);
CREATE INDEX ix_periodo_bandeja ON cierre.periodo (estado, empresa_id) WHERE estado <> 'PUBLICADO';
COMMENT ON TABLE  cierre.periodo IS 'Cierre mensual de una empresa. El estado solo cambia insertando en cierre.periodo_transicion.';
COMMENT ON COLUMN cierre.periodo.estado IS 'CAPTURA → EN_REVISION → APROBADO → PUBLICADO (devolver / detener emisión regresan a CAPTURA).';
COMMENT ON COLUMN cierre.periodo.requiere_recalculo IS 'Se enciende al detener la emisión y se apaga al generar papeles nuevos; bloquea el envío a revisión.';
COMMENT ON COLUMN cierre.periodo.plantilla_id IS 'Plantilla de papeles seleccionada en el M2 para este periodo.';
COMMENT ON COLUMN cierre.periodo.fecha_corte IS 'Último día del mes (calculado). Para encabezados "al 31 de octubre de 2026".';

CREATE TABLE cierre.periodo_transicion (
    id          bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id  bigint       NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    accion      varchar(20)  NOT NULL REFERENCES catalogo.transicion_periodo(accion),
    de_estado   varchar(12),
    a_estado    varchar(12)  NOT NULL,
    usuario_id  bigint       REFERENCES acceso.usuario(id),
    comentario  text,
    fecha       timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_transicion_periodo ON cierre.periodo_transicion (periodo_id, fecha);
COMMENT ON TABLE  cierre.periodo_transicion IS 'Historial del flujo y ÚNICA vía para cambiar el estado: insertar aquí valida la transición, sus requisitos y actualiza el periodo.';
COMMENT ON COLUMN cierre.periodo_transicion.de_estado IS 'Lo llena el disparador con el estado real del periodo.';

CREATE TABLE cierre.observacion (
    id                      bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id              bigint       NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    tipo                    varchar(12)  NOT NULL,
    texto                   text         NOT NULL,
    checklist_ejecucion_id  bigint,      -- FK al final de la sección
    creada_por              bigint       REFERENCES acceso.usuario(id),
    creada_en               timestamptz  NOT NULL DEFAULT now(),
    atendida_por            bigint       REFERENCES acceso.usuario(id),
    atendida_en             timestamptz,
    CONSTRAINT ck_observacion_tipo     CHECK (tipo IN ('DEVOLUCION','DISCREPANCIA')),
    CONSTRAINT ck_observacion_atendida CHECK ((atendida_por IS NULL) = (atendida_en IS NULL))
);
CREATE INDEX ix_observacion_pendiente ON cierre.observacion (periodo_id) WHERE atendida_en IS NULL;
COMMENT ON TABLE cierre.observacion IS 'Observaciones del revisor (devolución) y discrepancias del M4 que el contador debe atender.';

-- ---- M1 · Balanza ----------------------------------------------------------

CREATE TABLE cierre.balanza_carga (
    id                  bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id          bigint       NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    version             smallint     NOT NULL,
    archivo_id          bigint       REFERENCES sistema.archivo(id),
    estado              varchar(16)  NOT NULL DEFAULT 'CON_INCIDENCIAS',
    es_vigente          boolean      NOT NULL DEFAULT true,
    tolerancia          dinero       NOT NULL,
    total_deudor        dinero,
    total_acreedor      dinero,
    resumen_validacion  jsonb,
    cargado_por         bigint       REFERENCES acceso.usuario(id),
    cargado_en          timestamptz  NOT NULL DEFAULT now(),
    guardado_por        bigint       REFERENCES acceso.usuario(id),
    guardado_en         timestamptz,
    CONSTRAINT ck_balanza_version  CHECK (version >= 1),
    CONSTRAINT ck_balanza_estado   CHECK (estado IN ('CON_INCIDENCIAS','VALIDA','GUARDADA','REEMPLAZADA')),
    CONSTRAINT ck_balanza_vigente  CHECK (NOT (es_vigente AND estado = 'REEMPLAZADA')),
    CONSTRAINT ck_balanza_guardada CHECK (estado <> 'GUARDADA' OR (guardado_en IS NOT NULL AND guardado_por IS NOT NULL)),
    CONSTRAINT uq_balanza_version  UNIQUE (periodo_id, version),
    CONSTRAINT uq_balanza_periodo  UNIQUE (id, periodo_id)
);
CREATE UNIQUE INDEX uq_balanza_vigente ON cierre.balanza_carga (periodo_id) WHERE es_vigente;
COMMENT ON TABLE  cierre.balanza_carga IS 'Cada archivo de balanza cargado (versionado). Solo una vigente por periodo.';
COMMENT ON COLUMN cierre.balanza_carga.tolerancia IS 'Tolerancia vigente al validar (copia del parámetro) para poder reproducir el resultado.';
COMMENT ON COLUMN cierre.balanza_carga.resumen_validacion IS 'Resultado completo de V0-V5 para mostrar en pantalla (las incidencias también están en validacion_incidencia).';

CREATE TABLE cierre.balanza_renglon (
    id                   bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    carga_id             bigint       NOT NULL REFERENCES cierre.balanza_carga(id) ON DELETE CASCADE,
    fila                 integer      NOT NULL,
    clave                clave_cuenta NOT NULL,
    descripcion_archivo  varchar(200) NOT NULL DEFAULT '',
    saldo_inicial        dinero,
    cargos               dinero,
    abonos               dinero,
    saldo_final          dinero,
    cuenta_empresa_id    bigint       REFERENCES cartera.cuenta_empresa(id) ON DELETE RESTRICT,
    CONSTRAINT ck_renglon_fila  CHECK (fila > 0),
    CONSTRAINT uq_renglon_clave UNIQUE (carga_id, clave)
);
CREATE INDEX ix_renglon_cuenta ON cierre.balanza_renglon (cuenta_empresa_id);
COMMENT ON TABLE  cierre.balanza_renglon IS 'Renglones tal como vienen en el archivo (área de preparación). Importes NULL = faltan datos (V0).';
COMMENT ON COLUMN cierre.balanza_renglon.cuenta_empresa_id IS 'NULL mientras la clave no exista en el catálogo de la empresa (V1).';

CREATE TABLE cierre.validacion_incidencia (
    id          bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    carga_id    bigint       NOT NULL REFERENCES cierre.balanza_carga(id) ON DELETE CASCADE,
    validacion  varchar(3)   NOT NULL,
    severidad   varchar(10)  NOT NULL,
    clave       clave_cuenta,
    diferencia  dinero,
    mensaje     varchar(300) NOT NULL,
    CONSTRAINT ck_incidencia_validacion CHECK (validacion IN ('V0','V1','V2','V3','V4','V5')),
    CONSTRAINT ck_incidencia_severidad  CHECK (severidad IN ('ERROR','TOLERADO'))
);
CREATE INDEX ix_incidencia_carga ON cierre.validacion_incidencia (carga_id, validacion);
COMMENT ON TABLE  cierre.validacion_incidencia IS 'Incidencias por validación: V0 completitud, V1 clave en catálogo, V2 mayor vs subcuentas, V3 cuadre de saldos, V4 S.I. vs S.F. anterior, V5 reglas de edición.';

CREATE TABLE cierre.saldo_cuenta (
    periodo_id         bigint NOT NULL,
    empresa_id         bigint NOT NULL,
    cuenta_empresa_id  bigint NOT NULL,
    balanza_carga_id   bigint NOT NULL,
    saldo_inicial      dinero NOT NULL DEFAULT 0,
    cargos             dinero NOT NULL DEFAULT 0,
    abonos             dinero NOT NULL DEFAULT 0,
    saldo_final        dinero NOT NULL DEFAULT 0,
    PRIMARY KEY (periodo_id, cuenta_empresa_id),
    CONSTRAINT fk_saldo_periodo FOREIGN KEY (periodo_id, empresa_id)
        REFERENCES cierre.periodo(id, empresa_id) ON DELETE CASCADE,
    CONSTRAINT fk_saldo_cuenta  FOREIGN KEY (cuenta_empresa_id, empresa_id)
        REFERENCES cartera.cuenta_empresa(id, empresa_id) ON DELETE RESTRICT,
    CONSTRAINT fk_saldo_carga   FOREIGN KEY (balanza_carga_id, periodo_id)
        REFERENCES cierre.balanza_carga(id, periodo_id) ON DELETE CASCADE
);
CREATE INDEX ix_saldo_cuenta ON cierre.saldo_cuenta (cuenta_empresa_id);
CREATE INDEX ix_saldo_carga  ON cierre.saldo_cuenta (balanza_carga_id);
COMMENT ON TABLE cierre.saldo_cuenta IS 'Balanza DEFINITIVA del periodo: un renglón por cuenta hoja, se escribe al "Guardar balanza". Es la fuente de M2, M3, M4 y de V4 del mes siguiente.';
COMMENT ON COLUMN cierre.saldo_cuenta.empresa_id IS 'Redundante a propósito: las FK compuestas garantizan que periodo y cuenta sean de la misma empresa.';

-- ---- M2 · Papeles de trabajo ----------------------------------------------

CREATE TABLE cierre.dato_adicional (
    periodo_id      bigint        NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    concepto_clave  varchar(40)   NOT NULL REFERENCES catalogo.concepto(clave),
    valor           numeric(18,6) NOT NULL,
    fuente          varchar(10)   NOT NULL DEFAULT 'MANUAL',
    archivo_id      bigint        REFERENCES sistema.archivo(id),
    capturado_por   bigint        REFERENCES acceso.usuario(id),
    capturado_en    timestamptz   NOT NULL DEFAULT now(),
    PRIMARY KEY (periodo_id, concepto_clave),
    CONSTRAINT ck_dato_fuente CHECK (fuente IN ('MANUAL','ARCHIVO','BANXICO','SISTEMA'))
);
COMMENT ON TABLE cierre.dato_adicional IS 'Datos que el M2 pide solo si faltan: INPC no publicado, coeficiente de utilidad, importe del SUA…';

CREATE TABLE cierre.papel_trabajo (
    id                bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id        bigint       NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    version           smallint     NOT NULL,
    es_vigente        boolean      NOT NULL DEFAULT true,
    plantilla_id      smallint     NOT NULL REFERENCES catalogo.plantilla_papel(id),
    balanza_carga_id  bigint       NOT NULL,
    ajuste_resultado  dinero       NOT NULL DEFAULT 0,
    resultado         jsonb        NOT NULL,
    archivo_id        bigint       REFERENCES sistema.archivo(id),
    generado_por      bigint       REFERENCES acceso.usuario(id),
    generado_en       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_papel_version CHECK (version >= 1),
    CONSTRAINT uq_papel_version UNIQUE (periodo_id, version),
    CONSTRAINT uq_papel_periodo UNIQUE (id, periodo_id),
    CONSTRAINT fk_papel_balanza FOREIGN KEY (balanza_carga_id, periodo_id) REFERENCES cierre.balanza_carga(id, periodo_id)
);
CREATE UNIQUE INDEX uq_papel_vigente ON cierre.papel_trabajo (periodo_id) WHERE es_vigente;
COMMENT ON TABLE  cierre.papel_trabajo IS 'Corrida de papeles de trabajo (ISR, IVA, seguridad social, fiscal, informativas, cierre fiscal). Versionada.';
COMMENT ON COLUMN cierre.papel_trabajo.balanza_carga_id IS 'Balanza con la que se calculó (trazabilidad: si cambia la balanza, se sabe que el papel quedó viejo).';
COMMENT ON COLUMN cierre.papel_trabajo.resultado IS 'Detalle completo del cálculo para desplegar y exportar. Las cifras clave se guardan además en cierre.cifra.';
COMMENT ON COLUMN cierre.papel_trabajo.ajuste_resultado IS 'Ajuste manual registrado en la plantilla (el M4 lo detecta como diferencia contra contabilidad).';

-- ---- Cifras clave (M1/M2/M3) para cruces del M4 y tableros ----------------

CREATE TABLE cierre.cifra (
    periodo_id      bigint      NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    modulo          char(2)     NOT NULL,
    concepto_clave  varchar(40) NOT NULL REFERENCES catalogo.concepto(clave),
    valor           dinero      NOT NULL,
    generado_en     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (periodo_id, modulo, concepto_clave),
    CONSTRAINT ck_cifra_modulo CHECK (modulo IN ('M1','M2','M3'))
);
CREATE INDEX ix_cifra_concepto ON cierre.cifra (concepto_clave, modulo);
COMMENT ON TABLE cierre.cifra IS 'Cifras clave que produce cada módulo (resultado contable, CDV, ISR a pagar, IVA…). El M4 cruza el mismo concepto entre módulos; también alimentan tableros de la cartera.';

-- ---- M3 · Estados financieros ---------------------------------------------

CREATE TABLE cierre.estado_financiero (
    id                 bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id         bigint       NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    tipo               varchar(3)   NOT NULL,
    version            smallint     NOT NULL,
    es_vigente         boolean      NOT NULL DEFAULT true,
    formato_ef_id      integer      NOT NULL REFERENCES catalogo.formato_ef(id),
    alcance            varchar(10)  NOT NULL,
    mes_desde          mes_num      NOT NULL,
    mes_hasta          mes_num      NOT NULL,
    balanza_carga_id   bigint       NOT NULL,
    papel_trabajo_id   bigint,
    cuadra             boolean      NOT NULL,
    diferencia_cuadre  dinero       NOT NULL DEFAULT 0,
    contenido          jsonb        NOT NULL,
    archivo_id         bigint       REFERENCES sistema.archivo(id),
    generado_por       bigint       REFERENCES acceso.usuario(id),
    generado_en        timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_ef_tipo     CHECK (tipo IN ('BG','ER','ECC','EFE')),
    CONSTRAINT ck_ef_alcance  CHECK (alcance IN ('MENSUAL','PERIODO')),
    CONSTRAINT ck_ef_meses    CHECK (mes_desde <= mes_hasta),
    CONSTRAINT ck_ef_version  CHECK (version >= 1),
    CONSTRAINT uq_ef_version  UNIQUE (periodo_id, tipo, version),
    CONSTRAINT fk_ef_balanza  FOREIGN KEY (balanza_carga_id, periodo_id) REFERENCES cierre.balanza_carga(id, periodo_id),
    CONSTRAINT fk_ef_papel    FOREIGN KEY (papel_trabajo_id, periodo_id) REFERENCES cierre.papel_trabajo(id, periodo_id)
);
CREATE UNIQUE INDEX uq_ef_vigente ON cierre.estado_financiero (periodo_id, tipo) WHERE es_vigente;
COMMENT ON TABLE  cierre.estado_financiero IS 'Estados generados en M3: BG balance general, ER resultados, ECC variaciones en el capital, EFE flujo de efectivo.';
COMMENT ON COLUMN cierre.estado_financiero.alcance IS 'MENSUAL = comparativo mes a mes; PERIODO = periodo específico (mes_desde a mes_hasta).';
COMMENT ON COLUMN cierre.estado_financiero.contenido IS 'Documento ya armado (columnas, renglones, totales y formato aplicado). Es una foto inmutable; se regenera con una versión nueva.';

-- ---- M4 · Checklist y cruces ----------------------------------------------

CREATE TABLE cierre.checklist_ejecucion (
    id                 bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    periodo_id         bigint       NOT NULL REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    tolerancia         dinero       NOT NULL,
    diferencia_maxima  dinero       NOT NULL,
    resultado          varchar(10)  NOT NULL,
    papel_trabajo_id   bigint,
    detalle            jsonb        NOT NULL,
    ejecutado_por      bigint       REFERENCES acceso.usuario(id),
    ejecutado_en       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_checklist_resultado CHECK (resultado IN ('OK','BLOQUEADO')),
    CONSTRAINT ck_checklist_coherente CHECK ((resultado = 'OK') = (diferencia_maxima <= tolerancia)),
    CONSTRAINT fk_checklist_papel FOREIGN KEY (papel_trabajo_id, periodo_id) REFERENCES cierre.papel_trabajo(id, periodo_id)
);
CREATE INDEX ix_checklist_periodo ON cierre.checklist_ejecucion (periodo_id, ejecutado_en DESC);
COMMENT ON TABLE  cierre.checklist_ejecucion IS 'Cada corrida del M4. BLOQUEADO = bloqueo de auditoría (diferencia mayor a la tolerancia).';
COMMENT ON CONSTRAINT ck_checklist_coherente ON cierre.checklist_ejecucion IS 'El resultado no puede contradecir a la tolerancia.';

CREATE TABLE cierre.checklist_cruce (
    ejecucion_id  bigint       NOT NULL REFERENCES cierre.checklist_ejecucion(id) ON DELETE CASCADE,
    numero        smallint     NOT NULL,
    concepto      varchar(200) NOT NULL,
    valor_a       dinero       NOT NULL,
    valor_b       dinero       NOT NULL,
    valor_c       dinero,
    diferencia    dinero       NOT NULL,
    estado        varchar(10)  NOT NULL,
    PRIMARY KEY (ejecucion_id, numero),
    CONSTRAINT ck_cruce_estado CHECK (estado IN ('OK','TOLERADO','ERROR'))
);
COMMENT ON TABLE cierre.checklist_cruce IS 'Cruces del M4: resultado ER vs fiscal vs BG, CDV, papeles vs balanza.';

ALTER TABLE cierre.observacion
    ADD CONSTRAINT fk_observacion_checklist FOREIGN KEY (checklist_ejecucion_id)
        REFERENCES cierre.checklist_ejecucion(id) ON DELETE SET NULL;


-- =============================================================================
-- 6. PUBLICACIÓN
-- =============================================================================

CREATE TABLE publicacion.cedula (
    id                 bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    uid                uuid         NOT NULL DEFAULT gen_random_uuid() UNIQUE,
    periodo_id         bigint       NOT NULL,
    empresa_id         bigint       NOT NULL,
    tipo_cedula        varchar(12)  NOT NULL REFERENCES catalogo.tipo_cedula(clave),
    version            smallint     NOT NULL DEFAULT 1,
    contenido          jsonb        NOT NULL,
    huella             hash_sha256  NOT NULL,
    archivo_id         bigint       REFERENCES sistema.archivo(id),
    autorizado_por     bigint       NOT NULL REFERENCES acceso.usuario(id),
    autorizado_en      timestamptz  NOT NULL DEFAULT now(),
    revocada_en        timestamptz,
    revocada_por       bigint       REFERENCES acceso.usuario(id),
    motivo_revocacion  varchar(300),
    CONSTRAINT fk_cedula_periodo  FOREIGN KEY (periodo_id, empresa_id) REFERENCES cierre.periodo(id, empresa_id),
    CONSTRAINT ck_cedula_version  CHECK (version >= 1),
    CONSTRAINT ck_cedula_revocada CHECK (
        (revocada_en IS NULL AND revocada_por IS NULL AND motivo_revocacion IS NULL) OR
        (revocada_en IS NOT NULL AND revocada_por IS NOT NULL AND motivo_revocacion IS NOT NULL)),
    CONSTRAINT uq_cedula_version  UNIQUE (periodo_id, tipo_cedula, version)
);
CREATE UNIQUE INDEX uq_cedula_vigente ON publicacion.cedula (periodo_id, tipo_cedula) WHERE revocada_en IS NULL;
CREATE INDEX ix_cedula_empresa ON publicacion.cedula (empresa_id, autorizado_en DESC);
COMMENT ON TABLE  publicacion.cedula IS 'Cédulas autorizadas y publicadas al cliente. Inmutables: solo se pueden revocar (una vez) y se emite una versión nueva.';
COMMENT ON COLUMN publicacion.cedula.uid IS 'Identificador público que usa el portal del cliente.';
COMMENT ON COLUMN publicacion.cedula.huella IS 'SHA-256 del contenido: se imprime en el PDF para verificar su autenticidad.';

CREATE TABLE publicacion.cedula_firma (
    cedula_id   bigint       NOT NULL REFERENCES publicacion.cedula(id),
    funcion     varchar(10)  NOT NULL,
    usuario_id  bigint       REFERENCES acceso.usuario(id),
    nombre      varchar(150) NOT NULL,
    puesto      varchar(120),
    PRIMARY KEY (cedula_id, funcion),
    CONSTRAINT ck_firma_funcion CHECK (funcion IN ('ELABORO','REVISO','AUTORIZO'))
);
COMMENT ON TABLE publicacion.cedula_firma IS 'Elaboró / Revisó / Autorizó congelados al publicar (nombre y puesto de ese momento).';

CREATE TABLE publicacion.cedula_descarga (
    id          bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cedula_id   bigint       NOT NULL REFERENCES publicacion.cedula(id),
    usuario_id  bigint       REFERENCES acceso.usuario(id),
    formato     varchar(5)   NOT NULL,
    ip          inet,
    agente      varchar(300),
    fecha       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_descarga_formato CHECK (formato IN ('PDF','XLSX','CSV','ZIP'))
);
CREATE INDEX ix_descarga_cedula ON publicacion.cedula_descarga (cedula_id, fecha DESC);
COMMENT ON TABLE publicacion.cedula_descarga IS 'Quién descargó cada cédula, cuándo y en qué formato.';


-- =============================================================================
-- 7. SISTEMA (resto)
-- =============================================================================

CREATE TABLE sistema.parametro (
    clave           varchar(50)  PRIMARY KEY,
    valor           varchar(200) NOT NULL,
    tipo            varchar(10)  NOT NULL,
    minimo          numeric,
    maximo          numeric,
    descripcion     varchar(300) NOT NULL DEFAULT '',
    actualizado_por bigint       REFERENCES acceso.usuario(id),
    actualizado_en  timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_parametro_tipo CHECK (tipo IN ('DINERO','ENTERO','DECIMAL','TEXTO','BOOLEANO')),
    CONSTRAINT ck_parametro_valor CHECK (
        CASE tipo
            WHEN 'TEXTO'    THEN true
            WHEN 'BOOLEANO' THEN valor IN ('true','false')
            ELSE CASE
                WHEN valor !~ CASE tipo WHEN 'DINERO' THEN '^[0-9]+(\.[0-9]{1,2})?$'
                                        WHEN 'ENTERO' THEN '^-?[0-9]+$'
                                        ELSE '^-?[0-9]+(\.[0-9]+)?$' END THEN false
                ELSE (minimo IS NULL OR valor::numeric >= minimo) AND (maximo IS NULL OR valor::numeric <= maximo)
            END
        END)
);
COMMENT ON TABLE sistema.parametro IS 'Parámetros que administra el SA (p. ej. TOLERANCIA_MXN = 5.00). El CHECK valida tipo y rango.';

CREATE TABLE sistema.bitacora (
    id              bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha           timestamptz  NOT NULL DEFAULT now(),
    usuario_id      bigint,
    usuario_nombre  varchar(150),
    empresa_id      bigint,
    periodo_id      bigint,
    accion          varchar(80)  NOT NULL,
    entidad         varchar(60),
    entidad_id      varchar(40),
    detalle         varchar(600),
    datos           jsonb,
    ip              inet,
    agente          varchar(300)
);
CREATE INDEX ix_bitacora_fecha   ON sistema.bitacora USING brin (fecha);
CREATE INDEX ix_bitacora_empresa ON sistema.bitacora (empresa_id, fecha DESC);
CREATE INDEX ix_bitacora_usuario ON sistema.bitacora (usuario_id, fecha DESC);
CREATE TRIGGER trg_bitacora_solo_insercion BEFORE UPDATE OR DELETE ON sistema.bitacora
    FOR EACH ROW EXECUTE FUNCTION sistema.fn_solo_insercion();
COMMENT ON TABLE  sistema.bitacora IS 'Bitácora de acciones de negocio (lo que ve el SA en Auditoría). Solo inserción; sin FK para que sobreviva a cualquier borrado.';
COMMENT ON COLUMN sistema.bitacora.usuario_nombre IS 'Nombre al momento de la acción (no cambia si después se renombra al usuario).';

CREATE TABLE sistema.auditoria_cambio (
    id          bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fecha       timestamptz  NOT NULL DEFAULT now(),
    tabla       varchar(80)  NOT NULL,
    operacion   varchar(6)   NOT NULL,
    registro_id varchar(60),
    usuario_id  bigint,
    antes       jsonb,
    despues     jsonb,
    CONSTRAINT ck_auditoria_operacion CHECK (operacion IN ('INSERT','UPDATE','DELETE'))
);
CREATE INDEX ix_auditoria_fecha ON sistema.auditoria_cambio USING brin (fecha);
CREATE INDEX ix_auditoria_tabla ON sistema.auditoria_cambio (tabla, registro_id);
CREATE TRIGGER trg_auditoria_solo_insercion BEFORE UPDATE OR DELETE ON sistema.auditoria_cambio
    FOR EACH ROW EXECUTE FUNCTION sistema.fn_solo_insercion();
COMMENT ON TABLE sistema.auditoria_cambio IS 'Antes/después automático (disparador) de tablas de configuración sensibles: empresas, catálogos, asignaciones, permisos, parámetros.';

CREATE TABLE sistema.notificacion (
    id          bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id  bigint       NOT NULL REFERENCES acceso.usuario(id) ON DELETE CASCADE,
    tipo        varchar(30)  NOT NULL DEFAULT 'FLUJO',
    titulo      varchar(150) NOT NULL,
    mensaje     varchar(500) NOT NULL,
    url         varchar(300),
    empresa_id  bigint       REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    periodo_id  bigint       REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    creada_en   timestamptz  NOT NULL DEFAULT now(),
    leida_en    timestamptz
);
CREATE INDEX ix_notificacion_pendiente ON sistema.notificacion (usuario_id, creada_en DESC) WHERE leida_en IS NULL;
COMMENT ON TABLE sistema.notificacion IS 'Avisos de la campana (por revisar, aprobado, devuelto, publicado).';

CREATE TABLE sistema.suscripcion_push (
    id              bigint       GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario_id      bigint       NOT NULL REFERENCES acceso.usuario(id) ON DELETE CASCADE,
    endpoint        varchar(600) NOT NULL UNIQUE,
    p256dh          varchar(200) NOT NULL,
    auth            varchar(100) NOT NULL,
    agente          varchar(300),
    creada_en       timestamptz  NOT NULL DEFAULT now(),
    ultima_entrega  timestamptz
);
CREATE INDEX ix_push_usuario ON sistema.suscripcion_push (usuario_id);
COMMENT ON TABLE sistema.suscripcion_push IS 'Dispositivos suscritos a notificaciones push (Web Push / VAPID).';

CREATE TABLE sistema.trabajo (
    id            uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
    tipo          varchar(40)  NOT NULL,
    estado        varchar(12)  NOT NULL DEFAULT 'PENDIENTE',
    progreso      smallint     NOT NULL DEFAULT 0,
    mensaje       varchar(300) NOT NULL DEFAULT '',
    parametros    jsonb,
    resultado     jsonb,
    periodo_id    bigint       REFERENCES cierre.periodo(id) ON DELETE SET NULL,
    creado_por    bigint       REFERENCES acceso.usuario(id),
    creado_en     timestamptz  NOT NULL DEFAULT now(),
    iniciado_en   timestamptz,
    terminado_en  timestamptz,
    CONSTRAINT ck_trabajo_estado   CHECK (estado IN ('PENDIENTE','EN_PROCESO','TERMINADO','ERROR')),
    CONSTRAINT ck_trabajo_progreso CHECK (progreso BETWEEN 0 AND 100)
);
CREATE INDEX ix_trabajo_activo ON sistema.trabajo (creado_en) WHERE estado IN ('PENDIENTE','EN_PROCESO');
COMMENT ON TABLE sistema.trabajo IS 'Procesos en segundo plano (generar documentos, publicar). Sirve igual con BackgroundTasks que con Celery/RQ.';

CREATE TABLE sistema.demo_empresa (
    empresa_id    bigint       PRIMARY KEY REFERENCES cartera.empresa(id) ON DELETE CASCADE,
    escala        numeric(6,2) NOT NULL DEFAULT 1,
    cuenta_nueva  boolean      NOT NULL DEFAULT false
);
CREATE TABLE sistema.demo_periodo (
    periodo_id  bigint      PRIMARY KEY REFERENCES cierre.periodo(id) ON DELETE CASCADE,
    escenario   varchar(12) NOT NULL,
    CONSTRAINT ck_demo_escenario CHECK (escenario IN ('LIMPIO','INCIDENCIAS','HISTORICO'))
);
COMMENT ON TABLE sistema.demo_empresa IS 'Solo con DEMO=true: semilla para generar balanzas de ejemplo. Fuera de las tablas de negocio.';
COMMENT ON TABLE sistema.demo_periodo IS 'Solo con DEMO=true: escenario de la balanza de ejemplo del periodo.';


-- =============================================================================
-- 8. REGLAS EN LA BASE (disparadores)
-- =============================================================================

-- 8.1 actualizado_en automático
CREATE TRIGGER trg_usuario_actualizado    BEFORE UPDATE ON acceso.usuario        FOR EACH ROW EXECUTE FUNCTION sistema.fn_tocar_actualizado();
CREATE TRIGGER trg_empresa_actualizado    BEFORE UPDATE ON cartera.empresa       FOR EACH ROW EXECUTE FUNCTION sistema.fn_tocar_actualizado();
CREATE TRIGGER trg_cuenta_actualizado     BEFORE UPDATE ON cartera.cuenta_empresa FOR EACH ROW EXECUTE FUNCTION sistema.fn_tocar_actualizado();
CREATE TRIGGER trg_formato_actualizado    BEFORE UPDATE ON catalogo.formato_ef   FOR EACH ROW EXECUTE FUNCTION sistema.fn_tocar_actualizado();
CREATE TRIGGER trg_parametro_actualizado  BEFORE UPDATE ON sistema.parametro     FOR EACH ROW EXECUTE FUNCTION sistema.fn_tocar_actualizado();
CREATE TRIGGER trg_credencial_actualizado BEFORE UPDATE ON acceso.credencial_cliente FOR EACH ROW EXECUTE FUNCTION sistema.fn_tocar_actualizado();

-- 8.2 Matriz de permisos: ámbito y permisos protegidos del SA
CREATE FUNCTION acceso.fn_validar_rol_permiso() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    r acceso.rol%ROWTYPE;
    p acceso.permiso%ROWTYPE;
BEGIN
    IF TG_OP = 'INSERT' THEN
        SELECT * INTO r FROM acceso.rol WHERE id = NEW.rol_id;
        SELECT * INTO p FROM acceso.permiso WHERE id = NEW.permiso_id;
        IF p.ambito <> 'AMBOS' AND p.ambito <> r.tipo_usuario THEN
            RAISE EXCEPTION 'EL PERMISO % NO SE PUEDE ASIGNAR AL ROL %', p.clave, r.clave
                USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    -- DELETE
    SELECT * INTO r FROM acceso.rol WHERE id = OLD.rol_id;
    SELECT * INTO p FROM acceso.permiso WHERE id = OLD.permiso_id;
    IF r.clave = 'SA' AND p.protegido_sa THEN
        RAISE EXCEPTION 'EL SA CONSERVA SIEMPRE EL PERMISO %', p.clave USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
END $$;

CREATE TRIGGER trg_rol_permiso_validar BEFORE INSERT OR DELETE ON acceso.rol_permiso
    FOR EACH ROW EXECUTE FUNCTION acceso.fn_validar_rol_permiso();

-- 8.3 Catálogo de la empresa: clave, naturaleza y origen son inmutables
CREATE FUNCTION cartera.fn_cuenta_inmutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.empresa_id <> OLD.empresa_id OR NEW.clave <> OLD.clave
       OR NEW.naturaleza <> OLD.naturaleza
       OR NEW.cuenta_general_id IS DISTINCT FROM OLD.cuenta_general_id THEN
        RAISE EXCEPTION 'SOLO SE PUEDE MODIFICAR LA DESCRIPCIÓN O DESACTIVAR LA CUENTA %', OLD.clave
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_cuenta_inmutable BEFORE UPDATE ON cartera.cuenta_empresa
    FOR EACH ROW EXECUTE FUNCTION cartera.fn_cuenta_inmutable();

-- 8.4 Flujo del periodo: la única vía para cambiar el estado es insertar una transición
CREATE FUNCTION cierre.fn_aplicar_transicion() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_periodo cierre.periodo%ROWTYPE;
    v_t       catalogo.transicion_periodo%ROWTYPE;
    v_ult     cierre.checklist_ejecucion%ROWTYPE;
    v_historica boolean := coalesce(current_setting('kitfin.carga_historica', true), '') = 'on';
BEGIN
    SELECT * INTO v_t FROM catalogo.transicion_periodo WHERE accion = NEW.accion;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'ACCIÓN DE FLUJO DESCONOCIDA: %', NEW.accion USING ERRCODE = 'foreign_key_violation';
    END IF;
    SELECT * INTO v_periodo FROM cierre.periodo WHERE id = NEW.periodo_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'PERIODO % INEXISTENTE', NEW.periodo_id USING ERRCODE = 'foreign_key_violation';
    END IF;

    NEW.usuario_id := coalesce(NEW.usuario_id, sistema.usuario_actual());
    NEW.a_estado   := v_t.a_estado;

    IF v_t.de_estado IS NULL THEN            -- ABRIR: lo inserta el disparador de alta del periodo
        IF EXISTS (SELECT 1 FROM cierre.periodo_transicion WHERE periodo_id = NEW.periodo_id) THEN
            RAISE EXCEPTION 'EL PERIODO YA ESTÁ ABIERTO' USING ERRCODE = 'check_violation';
        END IF;
        NEW.de_estado := NULL;
        RETURN NEW;
    END IF;

    IF v_t.de_estado <> v_periodo.estado THEN
        RAISE EXCEPTION 'TRANSICIÓN NO PERMITIDA: % DESDE %', NEW.accion, v_periodo.estado
            USING ERRCODE = 'check_violation';
    END IF;
    IF v_t.requiere_comentario AND coalesce(btrim(NEW.comentario), '') = '' THEN
        RAISE EXCEPTION '% REQUIERE UN COMENTARIO', NEW.accion USING ERRCODE = 'check_violation';
    END IF;

    -- Requisitos de cada paso (en carga histórica solo se valida la máquina de estados)
    IF v_historica THEN
        NEW.comentario := coalesce(NEW.comentario, 'CARGA HISTÓRICA');
    ELSIF v_t.a_estado = 'EN_REVISION' THEN
        IF NOT EXISTS (SELECT 1 FROM cierre.balanza_carga
                        WHERE periodo_id = NEW.periodo_id AND es_vigente AND estado = 'GUARDADA') THEN
            RAISE EXCEPTION 'PARA ENVIAR A REVISIÓN SE REQUIERE LA BALANZA GUARDADA (M1)' USING ERRCODE = 'check_violation';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM cierre.papel_trabajo WHERE periodo_id = NEW.periodo_id AND es_vigente) THEN
            RAISE EXCEPTION 'PARA ENVIAR A REVISIÓN SE REQUIEREN LOS PAPELES DE TRABAJO (M2)' USING ERRCODE = 'check_violation';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM cierre.papel_trabajo pt
                         JOIN cierre.balanza_carga b ON b.id = pt.balanza_carga_id
                        WHERE pt.periodo_id = NEW.periodo_id AND pt.es_vigente AND b.es_vigente) THEN
            RAISE EXCEPTION 'LOS PAPELES DE TRABAJO SE CALCULARON CON OTRA BALANZA: RECALCULE' USING ERRCODE = 'check_violation';
        END IF;
        IF v_periodo.requiere_recalculo THEN
            RAISE EXCEPTION 'HAY QUE RECALCULAR LOS PAPELES DE TRABAJO ANTES DE ENVIAR A REVISIÓN' USING ERRCODE = 'check_violation';
        END IF;
    ELSIF v_t.a_estado = 'PUBLICADO' THEN
        SELECT * INTO v_ult FROM cierre.checklist_ejecucion
         WHERE periodo_id = NEW.periodo_id ORDER BY ejecutado_en DESC, id DESC LIMIT 1;
        IF v_ult.id IS NULL OR v_ult.resultado <> 'OK' OR v_ult.ejecutado_en < v_periodo.estado_desde THEN
            RAISE EXCEPTION 'PARA PUBLICAR SE REQUIERE UN CHECKLIST (M4) SIN BLOQUEO POSTERIOR A LA APROBACIÓN'
                USING ERRCODE = 'check_violation';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM publicacion.cedula WHERE periodo_id = NEW.periodo_id AND revocada_en IS NULL) THEN
            RAISE EXCEPTION 'PARA PUBLICAR SE REQUIEREN LAS CÉDULAS AUTORIZADAS' USING ERRCODE = 'check_violation';
        END IF;
    END IF;

    NEW.de_estado := v_periodo.estado;
    UPDATE cierre.periodo
       SET estado = v_t.a_estado,
           estado_desde = NEW.fecha,
           requiere_recalculo = CASE WHEN NEW.accion = 'DETENER_EMISION' THEN true ELSE requiere_recalculo END
     WHERE id = NEW.periodo_id;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_transicion_aplicar BEFORE INSERT ON cierre.periodo_transicion
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_aplicar_transicion();
CREATE TRIGGER trg_transicion_inmutable BEFORE UPDATE ON cierre.periodo_transicion
    FOR EACH ROW EXECUTE FUNCTION sistema.fn_solo_insercion();

CREATE FUNCTION cierre.fn_periodo_abrir() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    INSERT INTO cierre.periodo_transicion (periodo_id, accion, usuario_id, fecha)
    VALUES (NEW.id, 'ABRIR', coalesce(NEW.abierto_por, sistema.usuario_actual()), NEW.abierto_en);
    RETURN NULL;
END $$;

CREATE FUNCTION cierre.fn_periodo_proteger() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.estado <> 'CAPTURA' THEN
            RAISE EXCEPTION 'UN PERIODO NUEVO SIEMPRE INICIA EN CAPTURA' USING ERRCODE = 'check_violation';
        END IF;
        RETURN NEW;
    END IF;
    IF TG_OP = 'DELETE' THEN
        IF OLD.estado <> 'CAPTURA' THEN
            RAISE EXCEPTION 'SOLO SE PUEDE ELIMINAR UN PERIODO EN CAPTURA' USING ERRCODE = 'check_violation';
        END IF;
        RETURN OLD;
    END IF;
    IF OLD.estado = 'PUBLICADO' THEN
        RAISE EXCEPTION 'EL PERIODO %-% ESTÁ PUBLICADO: ES INMUTABLE', OLD.ejercicio, OLD.mes USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.estado IS DISTINCT FROM OLD.estado AND pg_trigger_depth() < 2 THEN
        RAISE EXCEPTION 'EL ESTADO SOLO CAMBIA INSERTANDO EN cierre.periodo_transicion' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.empresa_id <> OLD.empresa_id OR NEW.ejercicio <> OLD.ejercicio OR NEW.mes <> OLD.mes THEN
        RAISE EXCEPTION 'EMPRESA, EJERCICIO Y MES DEL PERIODO NO SE MODIFICAN' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_periodo_proteger BEFORE INSERT OR UPDATE OR DELETE ON cierre.periodo
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_periodo_proteger();
CREATE TRIGGER trg_periodo_abrir AFTER INSERT ON cierre.periodo
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_periodo_abrir();

-- 8.5 Cada módulo solo escribe en su fase; nada cambia en un periodo publicado
--     Argumentos: estados del periodo en los que se permite escribir en la tabla.
CREATE FUNCTION cierre.fn_validar_fase() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_periodo_id bigint;
    v_estado     varchar(12);
BEGIN
    v_periodo_id := CASE WHEN TG_OP = 'DELETE' THEN OLD.periodo_id ELSE NEW.periodo_id END;
    SELECT estado INTO v_estado FROM cierre.periodo WHERE id = v_periodo_id;
    IF v_estado IS NOT NULL AND NOT (v_estado = ANY (TG_ARGV)) THEN
        RAISE EXCEPTION '%.%: NO SE PUEDE % CON EL PERIODO EN %', TG_TABLE_SCHEMA, TG_TABLE_NAME,
              CASE TG_OP WHEN 'INSERT' THEN 'INSERTAR' WHEN 'UPDATE' THEN 'MODIFICAR' ELSE 'ELIMINAR' END, v_estado
            USING ERRCODE = 'check_violation',
                  HINT = 'PERMITIDO EN: ' || array_to_string(TG_ARGV, ', ');
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.balanza_carga
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('CAPTURA');
CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.saldo_cuenta
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('CAPTURA');
CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.dato_adicional
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('CAPTURA');
CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.papel_trabajo
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('CAPTURA');
CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.cifra
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('CAPTURA', 'APROBADO');
CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.estado_financiero
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('APROBADO');
CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.checklist_ejecucion
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('APROBADO');
CREATE TRIGGER trg_fase BEFORE INSERT OR UPDATE OR DELETE ON cierre.observacion
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('CAPTURA', 'EN_REVISION', 'APROBADO');
CREATE TRIGGER trg_fase BEFORE INSERT ON publicacion.cedula
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_validar_fase('APROBADO');

-- Papeles nuevos apagan la marca de recálculo
CREATE FUNCTION cierre.fn_papel_recalculado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE cierre.periodo SET requiere_recalculo = false
     WHERE id = NEW.periodo_id AND requiere_recalculo;
    RETURN NULL;
END $$;

CREATE TRIGGER trg_papel_recalculado AFTER INSERT ON cierre.papel_trabajo
    FOR EACH ROW EXECUTE FUNCTION cierre.fn_papel_recalculado();

-- 8.6 Cédulas: inmutables, solo se revocan una vez
CREATE FUNCTION publicacion.fn_cedula_proteger() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    revocacion constant text[] := ARRAY['revocada_en','revocada_por','motivo_revocacion'];
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'LAS CÉDULAS NO SE ELIMINAN: SE REVOCAN' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF OLD.revocada_en IS NOT NULL THEN
        RAISE EXCEPTION 'LA CÉDULA YA ESTÁ REVOCADA' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    IF (to_jsonb(NEW) - revocacion) <> (to_jsonb(OLD) - revocacion) THEN
        RAISE EXCEPTION 'UNA CÉDULA AUTORIZADA NO SE MODIFICA; SOLO SE PUEDE REVOCAR' USING ERRCODE = 'integrity_constraint_violation';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER trg_cedula_proteger BEFORE UPDATE OR DELETE ON publicacion.cedula
    FOR EACH ROW EXECUTE FUNCTION publicacion.fn_cedula_proteger();
CREATE TRIGGER trg_firma_inmutable BEFORE UPDATE OR DELETE ON publicacion.cedula_firma
    FOR EACH ROW EXECUTE FUNCTION sistema.fn_solo_insercion();
CREATE TRIGGER trg_descarga_inmutable BEFORE UPDATE OR DELETE ON publicacion.cedula_descarga
    FOR EACH ROW EXECUTE FUNCTION sistema.fn_solo_insercion();

-- 8.7 Auditoría antes/después de la configuración sensible
CREATE FUNCTION sistema.fn_auditar() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    v_antes   jsonb := CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END;
    v_despues jsonb := CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END;
BEGIN
    IF TG_OP = 'UPDATE' AND (v_antes - 'actualizado_en') = (v_despues - 'actualizado_en') THEN
        RETURN NULL;
    END IF;
    INSERT INTO sistema.auditoria_cambio (tabla, operacion, registro_id, usuario_id, antes, despues)
    VALUES (TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME, TG_OP,
            coalesce(v_despues ->> 'id', v_antes ->> 'id', v_despues ->> 'clave', v_antes ->> 'clave'),
            sistema.usuario_actual(), v_antes, v_despues);
    RETURN NULL;
END $$;

CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON acceso.usuario            FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON acceso.rol_permiso        FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON cartera.empresa           FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON cartera.asignacion_empresa FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON cartera.cliente_empresa   FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER UPDATE OR DELETE ON cartera.cuenta_empresa              FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON catalogo.cuenta_general   FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON catalogo.plantilla_papel  FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON catalogo.indicador_valor  FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();
CREATE TRIGGER trg_auditar AFTER INSERT OR UPDATE OR DELETE ON sistema.parametro         FOR EACH ROW EXECUTE FUNCTION sistema.fn_auditar();


-- =============================================================================
-- 9. VISTAS
-- =============================================================================

-- Balanza definitiva en todos los niveles (los mayores se calculan de las hojas)
CREATE VIEW cierre.v_balanza AS
SELECT s.periodo_id,
       c.empresa_id,
       m.id           AS cuenta_empresa_id,
       m.clave,
       m.nivel,
       m.descripcion,
       m.naturaleza,
       sum(CASE WHEN c.naturaleza = m.naturaleza THEN s.saldo_inicial ELSE -s.saldo_inicial END)::dinero AS saldo_inicial,
       sum(s.cargos)::dinero AS cargos,
       sum(s.abonos)::dinero AS abonos,
       sum(CASE WHEN c.naturaleza = m.naturaleza THEN s.saldo_final ELSE -s.saldo_final END)::dinero AS saldo_final
  FROM cierre.saldo_cuenta s
  JOIN cartera.cuenta_empresa c ON c.id = s.cuenta_empresa_id
 CROSS JOIN LATERAL (VALUES (1, rpad(substr(c.clave, 1, 4), 16, '0')),
                            (2, rpad(substr(c.clave, 1, 8), 16, '0')),
                            (3, rpad(substr(c.clave, 1, 12), 16, '0')),
                            (4, c.clave::text)) AS a(nivel, clave)
  JOIN cartera.cuenta_empresa m ON m.empresa_id = c.empresa_id AND m.clave = a.clave
 WHERE a.nivel <= c.nivel
 GROUP BY s.periodo_id, c.empresa_id, m.id, m.clave, m.nivel, m.descripcion, m.naturaleza;
COMMENT ON VIEW cierre.v_balanza IS 'Balanza definitiva con mayores acumulados desde las hojas (las cuentas de naturaleza contraria restan).';

-- Firmas vigentes por empresa
CREATE VIEW cartera.v_firma_vigente AS
SELECT a.empresa_id, a.funcion, u.id AS usuario_id, u.nombre, u.puesto
  FROM cartera.asignacion_empresa a
  JOIN acceso.usuario u ON u.id = a.usuario_id
 WHERE a.vigente_hasta IS NULL AND u.activo;
COMMENT ON VIEW cartera.v_firma_vigente IS 'Elabora / revisa / autoriza vigentes de cada empresa.';

-- Situación actual de la cartera (Inicio: catálogo de empresas y bandejas)
CREATE VIEW cierre.v_periodo_actual AS
SELECT DISTINCT ON (p.empresa_id)
       p.empresa_id, e.razon_social, e.rfc, p.id AS periodo_id, p.ejercicio, p.mes,
       p.estado, p.estado_desde, p.requiere_recalculo,
       (SELECT count(*) FROM cierre.observacion o WHERE o.periodo_id = p.id AND o.atendida_en IS NULL) AS observaciones_pendientes
  FROM cierre.periodo p
  JOIN cartera.empresa e ON e.id = p.empresa_id AND e.activa
 ORDER BY p.empresa_id, p.ejercicio DESC, p.mes DESC;
COMMENT ON VIEW cierre.v_periodo_actual IS 'Último periodo de cada empresa activa con su estado.';

-- Portal del cliente: solo cédulas vigentes de sus empresas
CREATE VIEW publicacion.v_cedula_cliente AS
SELECT ce.usuario_id, c.uid, c.empresa_id, e.razon_social, p.ejercicio, p.mes,
       c.tipo_cedula, t.nombre AS tipo_nombre, c.version, c.autorizado_en, c.archivo_id
  FROM publicacion.cedula c
  JOIN cierre.periodo p           ON p.id = c.periodo_id AND p.estado = 'PUBLICADO'
  JOIN cartera.empresa e          ON e.id = c.empresa_id AND e.acceso_cliente
  JOIN cartera.cliente_empresa ce ON ce.empresa_id = c.empresa_id
  JOIN catalogo.tipo_cedula t     ON t.clave = c.tipo_cedula
 WHERE c.revocada_en IS NULL;
COMMENT ON VIEW publicacion.v_cedula_cliente IS 'Lo que puede ver cada usuario CLIENTE (filtrar por usuario_id).';


-- =============================================================================
-- 10. DATOS DE REFERENCIA (los que las reglas de la base necesitan)
-- =============================================================================

INSERT INTO acceso.rol (id, clave, nombre, descripcion, tipo_usuario) VALUES
    (1, 'SA',       'SUPERADMINISTRADOR', 'CONTROL TOTAL: ALTA DE EMPRESAS, PARÁMETROS, CAPTURA, REVISIÓN Y PUBLICACIÓN.', 'INTERNO'),
    (2, 'SOCIO',    'SOCIO',    'APRUEBA LA REVISIÓN Y AUTORIZA LA EMISIÓN Y PUBLICACIÓN DE CÉDULAS AL CLIENTE.',       'INTERNO'),
    (3, 'ASESOR',   'ASESOR',   'SUPERVISA: REVISA LA CAPTURA, APRUEBA O DEVUELVE CON OBSERVACIONES Y DEFINE FORMATOS.', 'INTERNO'),
    (4, 'CONTADOR', 'CONTADOR', 'OPERATIVO: CARGA BALANZA (M1), PAPELES DE TRABAJO (M2), GENERA ESTADOS (M3) Y CHECKLIST (M4).', 'INTERNO'),
    (5, 'CLIENTE',  'CLIENTE',  'CONSULTA EL CATÁLOGO DE CÉDULAS Y DESCARGA LAS CÉDULAS AUTORIZADAS.',                  'CLIENTE');

INSERT INTO acceso.permiso (id, clave, descripcion, ambito, protegido_sa) VALUES
    ( 1, 'gestionarEmpresas', 'ALTA / EDICIÓN DE EMPRESAS, USUARIOS Y ACCESO DEL CLIENTE', 'INTERNO', true),
    ( 2, 'parametros',        'PARÁMETROS DEL SISTEMA (TOLERANCIA, PLANTILLAS, INPC)',     'INTERNO', true),
    ( 3, 'consultar',         'CONSULTAR EMPRESAS, CATÁLOGO Y PROCESO',                    'INTERNO', true),
    ( 4, 'capturar',          'M1 CARGAR / VALIDAR BALANZA · M2 GENERAR PAPELES',          'INTERNO', false),
    ( 5, 'enviarRevision',    'ENVIAR A REVISIÓN (ROL SUPERIOR)',                          'INTERNO', false),
    ( 6, 'aprobar',           'APROBAR O DEVOLVER EL PROCESO',                             'INTERNO', false),
    ( 7, 'generarEF',         'M3 GENERAR ESTADOS FINANCIEROS',                            'INTERNO', false),
    ( 8, 'formatoSupervisor', 'M3 CREAR FORMATO DE SUPERVISOR / GERENTE',                  'INTERNO', false),
    ( 9, 'checklist',         'M4 EJECUTAR CRUCES Y CHECKLIST FINAL',                      'INTERNO', false),
    (10, 'publicar',          'AUTORIZAR Y PUBLICAR EN CATÁLOGO DE CÉDULAS',               'INTERNO', false),
    (11, 'nuevoPeriodo',      'INICIAR SIGUIENTE PERIODO',                                 'INTERNO', false),
    (12, 'cedulas',           'CONSULTAR / DESCARGAR CÉDULAS AUTORIZADAS',                 'AMBOS',   false);

INSERT INTO acceso.rol_permiso (rol_id, permiso_id)
SELECT r.id, p.id
  FROM (VALUES
        ('gestionarEmpresas', '{SA}'),
        ('parametros',        '{SA}'),
        ('consultar',         '{SA,SOCIO,ASESOR,CONTADOR}'),
        ('capturar',          '{SA,CONTADOR}'),
        ('enviarRevision',    '{SA,CONTADOR}'),
        ('aprobar',           '{SA,SOCIO,ASESOR}'),
        ('generarEF',         '{SA,SOCIO,ASESOR,CONTADOR}'),
        ('formatoSupervisor', '{SA,SOCIO,ASESOR}'),
        ('checklist',         '{SA,SOCIO,ASESOR,CONTADOR}'),
        ('publicar',          '{SA,SOCIO}'),
        ('nuevoPeriodo',      '{SA,CONTADOR}'),
        ('cedulas',           '{SA,SOCIO,ASESOR,CONTADOR,CLIENTE}')
       ) AS m(permiso, roles)
  JOIN acceso.permiso p ON p.clave = m.permiso
  JOIN acceso.rol r     ON r.clave = ANY (m.roles::text[]);

INSERT INTO catalogo.transicion_periodo (accion, de_estado, a_estado, permiso_clave, requiere_comentario, descripcion) VALUES
    ('ABRIR',           NULL,          'CAPTURA',     'nuevoPeriodo',   false, 'ALTA DEL PERIODO (AUTOMÁTICA AL INSERTAR EL PERIODO)'),
    ('ENVIAR_REVISION', 'CAPTURA',     'EN_REVISION', 'enviarRevision', false, 'EL CONTADOR ENVÍA BALANZA Y PAPELES AL ROL SUPERIOR'),
    ('APROBAR',         'EN_REVISION', 'APROBADO',    'aprobar',        false, 'EL REVISOR APRUEBA; SE HABILITAN M3 Y M4'),
    ('DEVOLVER',        'EN_REVISION', 'CAPTURA',     'aprobar',        true,  'EL REVISOR DEVUELVE CON OBSERVACIONES'),
    ('DETENER_EMISION', 'APROBADO',    'CAPTURA',     'checklist',      true,  'BLOQUEO DE AUDITORÍA DEL M4: SE REPORTAN DISCREPANCIAS Y SE EXIGE RECÁLCULO'),
    ('PUBLICAR',        'APROBADO',    'PUBLICADO',   'publicar',       false, 'EL SOCIO AUTORIZA Y PUBLICA LAS CÉDULAS AL CLIENTE');

INSERT INTO catalogo.tipo_sociedad (clave, persona) VALUES
    ('S.A. DE C.V.', 'MORAL'), ('S. DE R.L. DE C.V.', 'MORAL'), ('S.A.P.I. DE C.V.', 'MORAL'),
    ('S.A.S.', 'MORAL'), ('S.C.', 'MORAL'), ('PERSONA FÍSICA', 'FISICA');

INSERT INTO catalogo.regimen_fiscal (clave, descripcion, aplica_moral, aplica_fisica) VALUES
    ('601', 'GENERAL DE LEY PERSONAS MORALES', true, false),
    ('603', 'PERSONAS MORALES CON FINES NO LUCRATIVOS', true, false),
    ('612', 'PERSONAS FÍSICAS CON ACTIVIDADES EMPRESARIALES Y PROFESIONALES', false, true),
    ('626', 'RÉGIMEN SIMPLIFICADO DE CONFIANZA', true, true);

INSERT INTO catalogo.tipo_cedula (clave, nombre, requiere_trabajadores, orden) VALUES
    ('RESUMEN',   'RESUMEN EJECUTIVO MENSUAL',             false, 1),
    ('EF',        'ESTADOS FINANCIEROS',                   false, 2),
    ('ISR',       'CÉDULA DE PAGO PROVISIONAL ISR',        false, 3),
    ('IVA',       'CÉDULA DE PAGO DEFINITIVO IVA',         false, 4),
    ('IMSS',      'CÉDULA DE CUOTAS IMSS / INFONAVIT',     true,  5),
    ('CHECKLIST', 'CHECKLIST FINAL DE CONTROL DE CALIDAD', false, 6);

INSERT INTO catalogo.concepto (clave, descripcion, uso, unidad) VALUES
    ('INPC_MES',                 'INPC DEL MES (SI BANXICO AÚN NO LO PUBLICA)',  'CAPTURA', 'INDICE'),
    ('INPC_DIC_ANTERIOR',        'INPC DE DICIEMBRE DEL EJERCICIO ANTERIOR',     'CAPTURA', 'INDICE'),
    ('COEFICIENTE_UTILIDAD',     'COEFICIENTE DE UTILIDAD',                      'CAPTURA', 'FACTOR'),
    ('SUA_IMPORTE',              'IMPORTE TOTAL PAGADO SEGÚN SUA',               'CAPTURA', 'MXN'),
    ('SUMA_DEUDORAS',            'SUMA DE SALDOS DEUDORES (BALANZA)',            'CIFRA',   'MXN'),
    ('SUMA_ACREEDORAS',          'SUMA DE SALDOS ACREEDORES (BALANZA)',          'CIFRA',   'MXN'),
    ('RESULTADO_CONTABLE',       'RESULTADO CONTABLE DEL PERIODO',              'CIFRA',   'MXN'),
    ('COSTO_VENDIDO',            'COSTO DE LO VENDIDO',                          'CIFRA',   'MXN'),
    ('INGRESOS_ACUMULADOS',      'INGRESOS ACUMULADOS DEL EJERCICIO',            'CIFRA',   'MXN'),
    ('IVA_TRASLADADO_ACUMULADO', 'IVA TRASLADADO ACUMULADO',                     'CIFRA',   'MXN'),
    ('SUELDOS_ACUMULADOS',       'SUELDOS Y SALARIOS ACUMULADOS',                'CIFRA',   'MXN'),
    ('ISR_A_PAGAR',              'PAGO PROVISIONAL DE ISR DEL MES',              'CIFRA',   'MXN'),
    ('IVA_A_CARGO',              'IVA A CARGO (O A FAVOR, NEGATIVO) DEL MES',    'CIFRA',   'MXN'),
    ('IMSS_TOTAL',               'CUOTAS IMSS / INFONAVIT DEL MES',              'CIFRA',   'MXN');

INSERT INTO catalogo.indicador (clave, serie_banxico, descripcion, base) VALUES
    ('INPC', 'SP1', 'ÍNDICE NACIONAL DE PRECIOS AL CONSUMIDOR', '2A. QUINCENA JULIO 2018 = 100');

INSERT INTO sistema.parametro (clave, valor, tipo, minimo, maximo, descripcion) VALUES
    ('TOLERANCIA_MXN', '5.00', 'DINERO', 0, 100000, 'DIFERENCIA MÁXIMA TOLERADA EN M1 (CUADRE) Y M4 (CRUCES), EN PESOS.');
