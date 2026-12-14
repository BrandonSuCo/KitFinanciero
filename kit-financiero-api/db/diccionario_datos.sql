-- =============================================================================
--  KIT FINANCIERO 2026 · DICCIONARIO DE DATOS (se genera desde la base)
-- =============================================================================
--  Ejecutar en la base donde se cargó db/modelo_v2.sql. Solo lee el catálogo
--  de PostgreSQL; no modifica nada.
--  En DBeaver: cursor dentro de una consulta + Ctrl+Enter, o Alt+X para las 3
--  (cada una abre su pestaña de resultados) y luego Exportar datos → XLSX.
--  Las descripciones salen de los COMMENT ON del script del modelo.
-- =============================================================================

-- 1) RESUMEN: una fila por tabla o vista ---------------------------------------
SELECT n.nspname::text                                   AS esquema,
       CASE c.relkind WHEN 'v' THEN 'VISTA' WHEN 'm' THEN 'VISTA MAT.' ELSE 'TABLA' END AS objeto,
       c.relname::text                                   AS tabla,
       obj_description(c.oid, 'pg_class')                AS descripcion,
       (SELECT count(*) FROM pg_attribute a
         WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columnas,
       (SELECT count(*) FROM pg_attribute a
         WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
           AND col_description(a.attrelid, a.attnum) IS NULL)              AS columnas_sin_descripcion
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('acceso', 'catalogo', 'cartera', 'cierre', 'publicacion', 'sistema')
  AND c.relkind IN ('r', 'p', 'v', 'm')
ORDER BY array_position(ARRAY['acceso','catalogo','cartera','cierre','publicacion','sistema'], n.nspname::text),
         2, 3;


-- 2) DICCIONARIO: una fila por columna -----------------------------------------
WITH obj AS (
    SELECT c.oid,
           n.nspname::text AS esquema,
           c.relname::text AS tabla,
           CASE c.relkind WHEN 'v' THEN 'VISTA' WHEN 'm' THEN 'VISTA MAT.' ELSE 'TABLA' END AS objeto,
           obj_description(c.oid, 'pg_class') AS descripcion_tabla
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('acceso', 'catalogo', 'cartera', 'cierre', 'publicacion', 'sistema')
      AND c.relkind IN ('r', 'p', 'v', 'm')
),
-- PK y únicos (constraints e índices únicos, incluidos los parciales)
idx AS (
    SELECT i.indexrelid,
           i.indrelid               AS oid,
           i.indisprimary           AS es_pk,
           i.indpred IS NOT NULL    AS parcial,
           array_agg(a.attname::text ORDER BY k.pos) AS cols,
           array_agg(k.attnum)                      AS nums
    FROM pg_index i
    CROSS JOIN LATERAL unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, pos)
    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
    WHERE i.indisunique
      AND k.pos <= i.indnkeyatts
    GROUP BY i.indexrelid, i.indrelid, i.indisprimary, i.indpred IS NOT NULL
),
llave AS (
    SELECT oid, attnum, string_agg(etiqueta, ' · ' ORDER BY orden, etiqueta) AS llave
    FROM (
        SELECT x.oid, u.attnum,
               CASE WHEN x.es_pk THEN 'PK' WHEN x.parcial THEN 'UQ parcial' ELSE 'UQ' END
               || CASE WHEN cardinality(x.cols) > 1
                       THEN ' (' || array_to_string(x.cols, ', ') || ')' ELSE '' END AS etiqueta,
               CASE WHEN x.es_pk THEN 1 ELSE 3 END AS orden
        FROM idx x
        CROSS JOIN LATERAL unnest(x.nums) AS u(attnum)
        UNION
        SELECT con.conrelid, k.attnum, 'FK', 2
        FROM pg_constraint con
        CROSS JOIN LATERAL unnest(con.conkey) AS k(attnum)
        WHERE con.contype = 'f'
    ) s
    GROUP BY oid, attnum
),
-- A qué tabla(columna) apunta cada FK y qué pasa al borrar el padre
ref AS (
    SELECT con.conrelid AS oid, k.attnum,
           string_agg(fn.nspname || '.' || fc.relname || '(' || fa.attname || ')'
                      || CASE con.confdeltype
                             WHEN 'c' THEN ' ON DELETE CASCADE'
                             WHEN 'n' THEN ' ON DELETE SET NULL'
                             WHEN 'r' THEN ' ON DELETE RESTRICT'
                             WHEN 'd' THEN ' ON DELETE SET DEFAULT'
                             ELSE '' END,
                      '; ' ORDER BY con.conname) AS referencia
    FROM pg_constraint con
    CROSS JOIN LATERAL unnest(con.conkey, con.confkey) AS k(attnum, fattnum)
    JOIN pg_class      fc ON fc.oid = con.confrelid
    JOIN pg_namespace  fn ON fn.oid = fc.relnamespace
    JOIN pg_attribute  fa ON fa.attrelid = con.confrelid AND fa.attnum = k.fattnum
    WHERE con.contype = 'f'
    GROUP BY con.conrelid, k.attnum
),
-- CHECK de la tabla que involucran a la columna
chk AS (
    SELECT con.conrelid AS oid, k.attnum,
           string_agg(pg_get_constraintdef(con.oid), '; ' ORDER BY con.conname) AS checks
    FROM pg_constraint con
    CROSS JOIN LATERAL unnest(con.conkey) AS k(attnum)
    WHERE con.contype = 'c'
    GROUP BY con.conrelid, k.attnum
)
SELECT o.esquema,
       o.objeto,
       o.tabla,
       o.descripcion_tabla,
       a.attnum                                   AS n,
       a.attname::text                            AS columna,
       replace(replace(replace(
           CASE WHEN t.typtype = 'd'
                THEN format_type(a.atttypid, a.atttypmod) || ' (' || format_type(t.typbasetype, t.typtypmod) || ')'
                ELSE format_type(a.atttypid, a.atttypmod) END,
           'character varying', 'varchar'), 'timestamp with time zone', 'timestamptz'), 'character(', 'char(') AS tipo,
       CASE WHEN o.objeto <> 'TABLA' THEN NULL
            WHEN a.attnotnull THEN 'NO' ELSE 'SÍ' END AS nulo,
       CASE WHEN a.attidentity = 'a' THEN 'IDENTITY (ALWAYS)'
            WHEN a.attidentity = 'd' THEN 'IDENTITY (BY DEFAULT)'
            WHEN a.attgenerated = 's' THEN 'GENERADA: ' || pg_get_expr(d.adbin, d.adrelid)
            ELSE pg_get_expr(d.adbin, d.adrelid) END AS valor_default,
       l.llave,
       r.referencia,
       NULLIF(regexp_replace(concat_ws('; ',
              c.checks,
              (SELECT string_agg(pg_get_constraintdef(dc.oid), '; ')   -- regla del dominio
                 FROM pg_constraint dc WHERE dc.contypid = t.oid)), '\s+', ' ', 'g'), '') AS reglas,
       col_description(a.attrelid, a.attnum)      AS descripcion
FROM obj o
JOIN pg_attribute a  ON a.attrelid = o.oid AND a.attnum > 0 AND NOT a.attisdropped
JOIN pg_type      t  ON t.oid = a.atttypid
LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
LEFT JOIN llave   l  ON l.oid = o.oid AND l.attnum = a.attnum
LEFT JOIN ref     r  ON r.oid = o.oid AND r.attnum = a.attnum
LEFT JOIN chk     c  ON c.oid = o.oid AND c.attnum = a.attnum
ORDER BY array_position(ARRAY['acceso','catalogo','cartera','cierre','publicacion','sistema'], o.esquema),
         o.objeto, o.tabla, a.attnum;


-- 3) DOMINIOS (tipos propios: dinero, rfc_mx, clave_cuenta…) -------------------
SELECT t.typname::text                                 AS dominio,
       replace(replace(format_type(t.typbasetype, t.typtypmod),
               'character varying', 'varchar'), 'character(', 'char(') AS tipo_base,
       (SELECT string_agg(pg_get_constraintdef(dc.oid), '; ')
          FROM pg_constraint dc WHERE dc.contypid = t.oid) AS regla,
       obj_description(t.oid, 'pg_type')               AS descripcion
FROM pg_type t
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE t.typtype = 'd'
  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
ORDER BY 1;
