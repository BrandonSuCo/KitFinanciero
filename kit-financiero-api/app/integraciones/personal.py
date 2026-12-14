"""Enlace con la base de datos de PERSONAL (SQL Server).

La BD de personal NO se modifica: se usa un usuario de solo lectura para
  1) validar credenciales en el login (procedimiento almacenado que expone sistemas), y
  2) buscar / sincronizar empleados (vista de solo lectura).
En modo DEMO se usan empleados de prueba locales (contraseña KIT2026).
"""

from dataclasses import dataclass

from app.core.config import settings


@dataclass
class Empleado:
    empleado_id: str
    usuario: str
    nombre: str
    correo: str | None
    puesto: str | None
    activo: bool


class ProveedorPersonal:
    def validar(self, usuario: str, password: str) -> Empleado | None:  # pragma: no cover - interfaz
        raise NotImplementedError

    def buscar(self, texto: str, limite: int = 20) -> list[Empleado]:  # pragma: no cover
        raise NotImplementedError

    def obtener(self, empleado_ids: list[str]) -> dict[str, Empleado]:  # pragma: no cover
        raise NotImplementedError


# ----------------------------------------------------------------- DEMO ----

_DEMO = [
    Empleado("RH-0001", "SUPERADMIN", "ALBERTO MENDEZ", "a.mendez@despacho.demo", "ADMINISTRADOR DEL SISTEMA", True),
    Empleado("RH-0002", "SOCIO", "ROSALIA ORTEGA", "r.ortega@despacho.demo", "SOCIA DIRECTORA", True),
    Empleado("RH-0003", "ASESOR", "EDGAR LOPEZ", "e.lopez@despacho.demo", "ASESOR SENIOR", True),
    Empleado("RH-0004", "CONTADOR", "CARMEN MUÑOZ", "c.munoz@despacho.demo", "CONTADORA OPERATIVA", True),
    Empleado("RH-0005", "CONTADOR2", "JORGE NAVA PEÑA", "j.nava@despacho.demo", "CONTADOR OPERATIVO", True),
    Empleado("RH-0099", "BAJA", "EMPLEADO DADO DE BAJA", None, "AUXILIAR", False),
]
PASSWORD_DEMO = "KIT2026"


class PersonalDemo(ProveedorPersonal):
    def validar(self, usuario, password):
        e = next((x for x in _DEMO if x.usuario == usuario.upper()), None)
        return e if e and e.activo and password == PASSWORD_DEMO else None

    def buscar(self, texto, limite=20):
        t = texto.upper()
        return [e for e in _DEMO if e.activo and (t in e.nombre or t in e.usuario or t in e.empleado_id)][:limite]

    def obtener(self, empleado_ids):
        return {e.empleado_id: e for e in _DEMO if e.empleado_id in empleado_ids}


# ----------------------------------------------------------- SQL SERVER ----


class PersonalSQLServer(ProveedorPersonal):
    """Requiere: ODBC Driver 17/18 for SQL Server y que sistemas exponga:
    - settings.personal_sql_validar → procedimiento que valida usuario/contraseña y regresa
      (empleado_id, usuario, nombre, correo, puesto, activo)
    - settings.personal_sql_vista → vista con las mismas columnas.
    """

    def _con(self):
        import pyodbc

        return pyodbc.connect(settings.personal_odbc, timeout=5, readonly=True)

    @staticmethod
    def _fila(r) -> Empleado:
        return Empleado(str(r[0]), str(r[1]).upper(), str(r[2]).upper(), r[3], (r[4] or "").upper() or None, bool(r[5]))

    def validar(self, usuario, password):
        with self._con() as con:
            r = con.cursor().execute(settings.personal_sql_validar, usuario, password).fetchone()
        return self._fila(r) if r else None

    def buscar(self, texto, limite=20):
        sql = (
            f"SELECT TOP {int(limite)} empleado_id, usuario, nombre, correo, puesto, activo FROM {settings.personal_sql_vista} "
            "WHERE activo = 1 AND (nombre LIKE ? OR usuario LIKE ? OR CAST(empleado_id AS NVARCHAR(40)) = ?)"
        )
        like = f"%{texto}%"
        with self._con() as con:
            return [self._fila(r) for r in con.cursor().execute(sql, like, like, texto).fetchall()]

    def obtener(self, empleado_ids):
        if not empleado_ids:
            return {}
        marcas = ",".join("?" for _ in empleado_ids)
        sql = f"SELECT empleado_id, usuario, nombre, correo, puesto, activo FROM {settings.personal_sql_vista} WHERE CAST(empleado_id AS NVARCHAR(40)) IN ({marcas})"
        with self._con() as con:
            return {str(r[0]): self._fila(r) for r in con.cursor().execute(sql, *empleado_ids).fetchall()}


def proveedor() -> ProveedorPersonal:
    return PersonalSQLServer() if settings.personal_proveedor == "SQLSERVER" else PersonalDemo()
