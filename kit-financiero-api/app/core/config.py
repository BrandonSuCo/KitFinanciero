from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parents[2]  # carpeta kit-financiero-api


class Settings(BaseSettings):
    """Configuración por variables de entorno (archivo .env en desarrollo)."""

    model_config = SettingsConfigDict(env_file=BASE_DIR / ".env", env_file_encoding="utf-8-sig", extra="ignore")

    app_nombre: str = "API Kit Financiero 2026"
    entorno: Literal["desarrollo", "pruebas", "produccion"] = "desarrollo"
    database_url: str = "sqlite:///./kitfin.db"
    sql_echo: bool = False

    # Seguridad
    jwt_secret: str = "cambiar-en-produccion"
    jwt_minutos: int = 30
    refresh_dias: int = 7
    cookie_segura: bool = False  # True en producción (HTTPS)
    cors_origenes: list[str] = ["http://localhost:5174", "http://127.0.0.1:5174"]

    # Base de datos de personal (SQL Server). DEMO usa empleados de prueba locales.
    personal_proveedor: Literal["DEMO", "SQLSERVER"] = "DEMO"
    personal_odbc: str = ""  # DRIVER={ODBC Driver 18 for SQL Server};SERVER=...;DATABASE=...;UID=...;PWD=...;TrustServerCertificate=yes
    # Debe regresar UNA fila (empleado_id, usuario, nombre, correo, puesto, activo) si las credenciales son válidas.
    personal_sql_validar: str = "EXEC dbo.sp_KitValidarCredenciales @usuario = ?, @password = ?"
    # Vista de solo lectura para búsquedas y sincronización.
    personal_sql_vista: str = "dbo.vw_KitEmpleados"

    # Banxico (SIE API)
    banxico_url: str = "https://www.banxico.org.mx/SieAPIRest/service/v1"
    banxico_token: str = ""
    banxico_serie_inpc: str = "SP1"
    programador_activo: bool = True

    # Archivos generados / cargados
    almacenamiento_dir: str = str(BASE_DIR / "almacenamiento")

    # Modo demostración: balanzas de ejemplo y usuarios de prueba
    demo: bool = True

    # Notificaciones push (PWA)
    vapid_publica: str = ""
    vapid_privada: str = ""
    vapid_correo: str = "mailto:admin@ejemplo.com"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
