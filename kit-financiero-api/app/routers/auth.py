import time
from collections import defaultdict
from datetime import timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import ahora, get_db
from app.core.errores import ErrorNegocio
from app.core.seguridad import crear_access_token, hash_password, hash_refresh, ip_cliente, nuevo_refresh, usuario_actual, verificar_password
from app.esquemas import LoginIn, PasswordIn
from app.integraciones.personal import proveedor
from app.modelos import CredencialCliente, TokenRefresco, Usuario
from app.servicios import sistema

router = APIRouter(prefix="/auth", tags=["Autenticación"])
COOKIE = "kitfin_refresh"
_fallos: dict[str, list[float]] = defaultdict(list)


def usuario_dict(u: Usuario) -> dict:
    return {
        "id": u.id,
        "tipo": u.tipo,
        "usuario": u.usuario,
        "nombre": u.nombre,
        "correo": u.correo,
        "puesto": u.puesto,
        "rol": u.rol.clave,
        "rolNombre": u.rol.nombre,
        "permisos": sorted(u.permisos),
        "empleadoId": u.empleado_id,
        "activo": u.activo,
        "ultimoAcceso": u.ultimo_acceso,
    }


def _limitar(clave: str) -> None:
    ahora_s = time.time()
    _fallos[clave] = [t for t in _fallos[clave] if ahora_s - t < 300]
    if len(_fallos[clave]) >= 10:
        raise ErrorNegocio(429, "DEMASIADOS INTENTOS", "ESPERE 5 MINUTOS E INTENTE DE NUEVO.")


def _emitir(db: Session, u: Usuario, response: Response) -> dict:
    t, h = nuevo_refresh()
    db.add(TokenRefresco(usuario_id=u.id, token_hash=h, expira=ahora() + timedelta(days=settings.refresh_dias)))
    response.set_cookie(COOKIE, t, httponly=True, samesite="lax", secure=settings.cookie_segura, path="/api/v1/auth", max_age=settings.refresh_dias * 86400)
    return {"accessToken": crear_access_token(u), "expiraEn": settings.jwt_minutos * 60, "usuario": usuario_dict(u)}


@router.post("/login", summary="Login: internos contra la BD de personal (SQL Server); clientes con credencial local")
def login(datos: LoginIn, request: Request, response: Response, db: Session = Depends(get_db)):
    ip = ip_cliente(request) or "?"
    clave = datos.usuario.strip()
    _limitar(f"{ip}|{clave.lower()}")
    invalido = ErrorNegocio(401, "ACCESO DENEGADO: CREDENCIALES INVÁLIDAS")
    if "@" in clave:
        u = db.scalar(select(Usuario).where(Usuario.usuario == clave.lower(), Usuario.tipo == "CLIENTE"))
        cred = db.get(CredencialCliente, u.id) if u else None
        if cred and cred.bloqueado_hasta and cred.bloqueado_hasta > ahora():
            raise ErrorNegocio(423, "CUENTA BLOQUEADA TEMPORALMENTE", "DEMASIADOS INTENTOS FALLIDOS. INTENTE EN 15 MINUTOS.")
        if not u or not cred or not verificar_password(cred.password_hash, datos.password):
            _fallos[f"{ip}|{clave.lower()}"].append(time.time())
            if cred:
                cred.intentos_fallidos += 1
                if cred.intentos_fallidos >= 5:
                    cred.bloqueado_hasta, cred.intentos_fallidos = ahora() + timedelta(minutes=15), 0
                db.commit()
            raise invalido
        if not u.activo:
            raise ErrorNegocio(403, "USUARIO INACTIVO")
        cred.intentos_fallidos = 0
    else:
        try:
            emp = proveedor().validar(clave, datos.password)
        except Exception as e:  # noqa: BLE001
            raise ErrorNegocio(503, "BASE DE DATOS DE PERSONAL NO DISPONIBLE", "INTENTE MÁS TARDE O CONTACTE A SISTEMAS.") from e
        if not emp:
            _fallos[f"{ip}|{clave.lower()}"].append(time.time())
            raise invalido
        u = db.scalar(select(Usuario).where(Usuario.empleado_id == emp.empleado_id))
        if not u or not u.activo:
            raise ErrorNegocio(403, "SIN ACCESO AL SISTEMA", "SU USUARIO DE PERSONAL ES VÁLIDO, PERO NO TIENE ALTA EN KIT FINANCIERO. SOLICÍTELA AL ADMINISTRADOR.")
        u.nombre, u.correo, u.puesto, u.sincronizado_en = emp.nombre, emp.correo, emp.puesto, ahora()
    u.ultimo_acceso = ahora()
    resp = _emitir(db, u, response)
    sistema.registrar(db, u, "INICIO DE SESIÓN", u.tipo, ip=ip)
    db.commit()
    return resp


@router.post("/refresh", summary="Renueva el token de acceso con la cookie httpOnly (rotación)")
def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    t = request.cookies.get(COOKIE)
    fila = db.scalar(select(TokenRefresco).where(TokenRefresco.token_hash == hash_refresh(t))) if t else None
    if not fila or fila.revocado or fila.expira < ahora():
        response.delete_cookie(COOKIE, path="/api/v1/auth")
        raise ErrorNegocio(401, "SESIÓN EXPIRADA", "VUELVA A INICIAR SESIÓN")
    u = db.get(Usuario, fila.usuario_id)
    if not u or not u.activo:
        raise ErrorNegocio(401, "USUARIO INACTIVO")
    fila.revocado = True
    resp = _emitir(db, u, response)
    db.commit()
    return resp


@router.post("/logout", status_code=204)
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    t = request.cookies.get(COOKIE)
    if t:
        fila = db.scalar(select(TokenRefresco).where(TokenRefresco.token_hash == hash_refresh(t)))
        if fila:
            fila.revocado = True
            db.commit()
    response.delete_cookie(COOKIE, path="/api/v1/auth")


@router.get("/me")
def me(u: Usuario = Depends(usuario_actual)):
    return usuario_dict(u)


@router.post("/password", status_code=204, summary="Cambio de contraseña (solo clientes; los internos la cambian en el sistema de personal)")
def cambiar_password(datos: PasswordIn, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    if u.tipo != "CLIENTE":
        raise ErrorNegocio(409, "LA CONTRASEÑA DEL PERSONAL SE ADMINISTRA EN EL SISTEMA DE PERSONAL")
    cred = db.get(CredencialCliente, u.id)
    if not datos.password_actual or not verificar_password(cred.password_hash, datos.password_actual):
        raise ErrorNegocio(401, "CONTRASEÑA ACTUAL INCORRECTA")
    cred.password_hash, cred.actualizado_en = hash_password(datos.password), ahora()
    sistema.registrar(db, u, "CONTRASEÑA ACTUALIZADA")
    db.commit()
