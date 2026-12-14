/* ===========================================================================
   Objetos que el área de sistemas debe crear en la BD de PERSONAL (SQL Server)
   para que Kit Financiero valide el login SIN copiar contraseñas.

   La API se conecta con un usuario de SOLO LECTURA (kitfin_lectura) y usa:
     - dbo.vw_KitEmpleados            → búsqueda y sincronización nocturna
     - dbo.sp_KitValidarCredenciales  → validación de usuario/contraseña

   IMPORTANTE: la comparación de la contraseña depende de cómo la guarda hoy
   el sistema de personal (hash, sal, algoritmo). Ajuste el bloque marcado.
   Si el personal se autentica con Active Directory, se recomienda usar LDAP/SSO
   en lugar de este procedimiento.
   =========================================================================== */

-- 1) Vista con las columnas que espera la API (nombres y orden exactos)
CREATE OR ALTER VIEW dbo.vw_KitEmpleados AS
SELECT
    CAST(e.IdEmpleado AS NVARCHAR(40))  AS empleado_id,
    UPPER(e.Usuario)                     AS usuario,
    UPPER(e.NombreCompleto)              AS nombre,
    e.CorreoInstitucional                AS correo,
    UPPER(p.NombrePuesto)                AS puesto,
    CAST(CASE WHEN e.Estatus = 'ACTIVO' THEN 1 ELSE 0 END AS BIT) AS activo
FROM dbo.Empleados e
LEFT JOIN dbo.Puestos p ON p.IdPuesto = e.IdPuesto;   -- <- adaptar a las tablas reales
GO

-- 2) Procedimiento de validación: regresa UNA fila si las credenciales son válidas
CREATE OR ALTER PROCEDURE dbo.sp_KitValidarCredenciales
    @usuario  NVARCHAR(120),
    @password NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    SELECT v.empleado_id, v.usuario, v.nombre, v.correo, v.puesto, v.activo
    FROM dbo.vw_KitEmpleados v
    JOIN dbo.Empleados e ON CAST(e.IdEmpleado AS NVARCHAR(40)) = v.empleado_id
    WHERE v.usuario = UPPER(@usuario)
      AND v.activo = 1
      /* ---- ADAPTAR: comparación de contraseña según el esquema actual ---- */
      AND e.PasswordHash = HASHBYTES('SHA2_256', CONCAT(e.PasswordSal, @password));
END
GO

-- 3) Usuario de solo lectura para la API
-- CREATE LOGIN kitfin_lectura WITH PASSWORD = '***';
-- CREATE USER  kitfin_lectura FOR LOGIN kitfin_lectura;
-- GRANT SELECT  ON dbo.vw_KitEmpleados TO kitfin_lectura;
-- GRANT EXECUTE ON dbo.sp_KitValidarCredenciales TO kitfin_lectura;
