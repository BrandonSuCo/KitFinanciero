import hashlib
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError
from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.errores import ErrorNegocio, prohibido
from app.modelos import AsignacionEmpresa, ClienteEmpresa, Empresa, Usuario

_ph = PasswordHasher()
_bearer = HTTPBearer(auto_error=False)
ALGORITMO = "HS256"


def hash_password(p: str) -> str:
    return _ph.hash(p)


def verificar_password(hash_: str, p: str) -> bool:
    try:
        return _ph.verify(hash_, p)
    except VerificationError:
        return False
    except Exception:  # hash corrupto
        return False


def crear_access_token(usuario: Usuario) -> str:
    ahora = datetime.now(timezone.utc)
    payload = {"sub": str(usuario.id), "rol": usuario.rol.clave, "iat": ahora, "exp": ahora + timedelta(minutes=settings.jwt_minutos)}
    return jwt.encode(payload, settings.jwt_secret, algorithm=ALGORITMO)


def nuevo_refresh() -> tuple[str, str]:
    """Regresa (token en claro para la cookie, hash sha256 para la BD)."""
    t = secrets.token_urlsafe(48)
    return t, hashlib.sha256(t.encode()).hexdigest()


def hash_refresh(t: str) -> str:
    return hashlib.sha256(t.encode()).hexdigest()


def usuario_actual(
    cred: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> Usuario:
    if not cred:
        raise ErrorNegocio(401, "SESIÓN REQUERIDA", "INICIE SESIÓN PARA CONTINUAR")
    try:
        payload = jwt.decode(cred.credentials, settings.jwt_secret, algorithms=[ALGORITMO])
    except jwt.ExpiredSignatureError as e:
        raise ErrorNegocio(401, "SESIÓN EXPIRADA", "VUELVA A INICIAR SESIÓN") from e
    except jwt.PyJWTError as e:
        raise ErrorNegocio(401, "TOKEN INVÁLIDO") from e
    u = db.get(Usuario, int(payload["sub"]))
    if not u or not u.activo:
        raise ErrorNegocio(401, "USUARIO INACTIVO")
    return u


def requiere(*permisos: str):
    """Dependencia: el usuario debe tener al menos uno de los permisos indicados."""

    def _dep(u: Usuario = Depends(usuario_actual)) -> Usuario:
        if not (u.permisos & set(permisos)):
            raise prohibido()
        return u

    return _dep


def puede(u: Usuario, permiso: str) -> bool:
    return permiso in u.permisos


def empresas_visibles(db: Session, u: Usuario):
    """Consulta de ids de empresa visibles para el usuario."""
    if u.rol.clave == "SA":
        return select(Empresa.id)
    if u.tipo == "CLIENTE":
        return select(ClienteEmpresa.empresa_id).where(ClienteEmpresa.usuario_id == u.id)
    return select(AsignacionEmpresa.empresa_id).where(AsignacionEmpresa.usuario_id == u.id, AsignacionEmpresa.vigente.is_(True))


def verificar_empresa(db: Session, u: Usuario, empresa_id: int) -> Empresa:
    e = db.get(Empresa, empresa_id)
    if not e:
        raise ErrorNegocio(404, "EMPRESA NO ENCONTRADA")
    if u.rol.clave != "SA" and empresa_id not in set(db.scalars(empresas_visibles(db, u))):
        raise prohibido("NO TIENE ASIGNADA ESTA EMPRESA")
    return e


def ip_cliente(request: Request) -> str | None:
    fwd = request.headers.get("x-forwarded-for")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else None)
