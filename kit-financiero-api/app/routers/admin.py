"""Usuarios y roles, personal (SQL Server), parámetros y bitácora."""

from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.db import ahora, get_db
from app.core.errores import ErrorNegocio, conflicto, no_encontrado
from app.core.seguridad import hash_password, requiere
from app.esquemas import MatrizIn, ParametrosIn, PasswordIn, UsuarioIn, UsuarioPatch
from app.integraciones.personal import proveedor
from app.modelos import AsignacionEmpresa, Bitacora, ClienteEmpresa, CredencialCliente, Empresa, Permiso, Rol, Usuario
from app.routers.auth import usuario_dict
from app.routers.comun import obtener
from app.servicios import sistema

router = APIRouter(tags=["Administración"])
SA = requiere("gestionarEmpresas")


def _rol(db: Session, clave: str) -> Rol:
    r = db.scalar(select(Rol).where(Rol.clave == clave))
    if not r:
        raise ErrorNegocio(422, "ROL INVÁLIDO")
    return r


def _usuario_lista(db: Session, u: Usuario) -> dict:
    d = usuario_dict(u)
    if u.tipo == "CLIENTE":
        d["empresas"] = list(db.scalars(select(ClienteEmpresa.empresa_id).where(ClienteEmpresa.usuario_id == u.id)))
    else:
        d["empresas"] = sorted(set(db.scalars(select(AsignacionEmpresa.empresa_id).where(AsignacionEmpresa.usuario_id == u.id, AsignacionEmpresa.vigente.is_(True)))))
    return d


@router.get("/usuarios")
def listar_usuarios(rol: str | None = None, tipo: str | None = None, activo: bool | None = None, _=Depends(requiere("consultar")), db: Session = Depends(get_db)):
    q = select(Usuario).join(Rol)
    if rol:
        q = q.where(Rol.clave == rol)
    if tipo:
        q = q.where(Usuario.tipo == tipo)
    if activo is not None:
        q = q.where(Usuario.activo.is_(activo))
    return [_usuario_lista(db, u) for u in db.scalars(q.order_by(Rol.id, Usuario.nombre))]


@router.post("/usuarios", status_code=201, summary="Alta de usuario: interno (desde la BD de personal) o cliente (credencial local)")
def crear_usuario(datos: UsuarioIn, sa: Usuario = Depends(SA), db: Session = Depends(get_db)):
    rol = _rol(db, datos.rol)
    if datos.tipo == "INTERNO":
        if rol.clave == "CLIENTE" or not datos.empleado_id:
            raise ErrorNegocio(422, "UN USUARIO INTERNO REQUIERE EMPLEADO_ID Y ROL INTERNO")
        if db.scalar(select(Usuario).where(Usuario.empleado_id == datos.empleado_id)):
            raise conflicto("EL EMPLEADO YA TIENE ALTA EN EL SISTEMA")
        emp = proveedor().obtener([datos.empleado_id]).get(datos.empleado_id)
        if not emp or not emp.activo:
            raise conflicto("EL EMPLEADO NO EXISTE O ESTÁ DADO DE BAJA EN PERSONAL")
        u = Usuario(tipo="INTERNO", empleado_id=emp.empleado_id, usuario=emp.usuario, rol_id=rol.id, nombre=emp.nombre, correo=emp.correo, puesto=emp.puesto, sincronizado_en=ahora())
        db.add(u)
    else:
        if rol.clave != "CLIENTE" or not datos.correo or not datos.password or not datos.nombre:
            raise ErrorNegocio(422, "UN CLIENTE REQUIERE CORREO, NOMBRE Y CONTRASEÑA (MÍN. 8)")
        correo = datos.correo.lower()
        if db.scalar(select(Usuario).where(Usuario.usuario == correo)):
            raise conflicto("YA EXISTE UN USUARIO CON ESE CORREO")
        u = Usuario(tipo="CLIENTE", usuario=correo, correo=correo, rol_id=rol.id, nombre=datos.nombre.upper(), puesto="CLIENTE")
        db.add(u)
        db.flush()
        db.add(CredencialCliente(usuario_id=u.id, password_hash=hash_password(datos.password)))
        for eid in datos.empresas:
            db.add(ClienteEmpresa(usuario_id=u.id, empresa_id=eid))
    db.flush()
    sistema.registrar(db, sa, "USUARIO DADO DE ALTA", f"{u.usuario} · {rol.clave}")
    db.commit()
    return _usuario_lista(db, u)


@router.patch("/usuarios/{uid}")
def editar_usuario(uid: int, datos: UsuarioPatch, sa: Usuario = Depends(SA), db: Session = Depends(get_db)):
    u = obtener(db, Usuario, uid, "USUARIO")
    if datos.rol:
        r = _rol(db, datos.rol)
        if (r.clave == "CLIENTE") != (u.tipo == "CLIENTE"):
            raise conflicto("NO SE PUEDE CAMBIAR ENTRE ROL INTERNO Y CLIENTE")
        u.rol_id = r.id
    if datos.activo is not None:
        if u.id == sa.id and not datos.activo:
            raise conflicto("NO PUEDE DESACTIVARSE A SÍ MISMO")
        u.activo = datos.activo
    if datos.nombre and u.tipo == "CLIENTE":
        u.nombre = datos.nombre.upper()
    if datos.empresas is not None and u.tipo == "CLIENTE":
        db.execute(ClienteEmpresa.__table__.delete().where(ClienteEmpresa.usuario_id == u.id))
        for eid in datos.empresas:
            db.add(ClienteEmpresa(usuario_id=u.id, empresa_id=eid))
    sistema.registrar(db, sa, "USUARIO EDITADO", u.usuario)
    db.commit()
    db.refresh(u)
    return _usuario_lista(db, u)


@router.post("/usuarios/{uid}/password", status_code=204, summary="El SA restablece la contraseña de un cliente")
def restablecer_password(uid: int, datos: PasswordIn, sa: Usuario = Depends(SA), db: Session = Depends(get_db)):
    cred = db.get(CredencialCliente, uid)
    if not cred:
        raise conflicto("SOLO LOS CLIENTES TIENEN CONTRASEÑA LOCAL")
    cred.password_hash, cred.intentos_fallidos, cred.bloqueado_hasta, cred.actualizado_en = hash_password(datos.password), 0, None, ahora()
    sistema.registrar(db, sa, "CONTRASEÑA DE CLIENTE RESTABLECIDA", str(uid))
    db.commit()


@router.get("/personal/buscar", summary="Busca empleados en la BD de personal (SQL Server, solo lectura)")
def buscar_personal(q: str = Query(min_length=2), _=Depends(SA), db: Session = Depends(get_db)):
    try:
        encontrados = proveedor().buscar(q)
    except Exception as e:  # noqa: BLE001
        raise ErrorNegocio(503, "BASE DE DATOS DE PERSONAL NO DISPONIBLE") from e
    con_alta = set(db.scalars(select(Usuario.empleado_id).where(Usuario.empleado_id.in_([e.empleado_id for e in encontrados]))))
    return [{"empleadoId": e.empleado_id, "usuario": e.usuario, "nombre": e.nombre, "correo": e.correo, "puesto": e.puesto, "conAlta": e.empleado_id in con_alta} for e in encontrados]


@router.post("/usuarios/sincronizar", summary="Refresca datos desde personal y desactiva a quienes estén dados de baja")
def sincronizar(sa: Usuario = Depends(SA), db: Session = Depends(get_db)):
    internos = db.scalars(select(Usuario).where(Usuario.tipo == "INTERNO")).all()
    try:
        datos = proveedor().obtener([u.empleado_id for u in internos if u.empleado_id])
    except Exception as e:  # noqa: BLE001
        raise ErrorNegocio(503, "BASE DE DATOS DE PERSONAL NO DISPONIBLE") from e
    actualizados, bajas = 0, 0
    for u in internos:
        emp = datos.get(u.empleado_id)
        if not emp or not emp.activo:
            if u.activo:
                u.activo, bajas = False, bajas + 1
            continue
        u.nombre, u.correo, u.puesto, u.sincronizado_en = emp.nombre, emp.correo, emp.puesto, ahora()
        actualizados += 1
    sistema.registrar(db, sa, "SINCRONIZACIÓN CON PERSONAL", f"{actualizados} ACTUALIZADOS · {bajas} DESACTIVADOS")
    db.commit()
    return {"actualizados": actualizados, "desactivados": bajas}


@router.get("/roles")
def roles(db: Session = Depends(get_db), _=Depends(requiere("consultar", "cedulas"))):
    return [{"clave": r.clave, "nombre": r.nombre, "descripcion": r.descripcion, "permisos": sorted(p.clave for p in r.permisos)} for r in db.scalars(select(Rol).order_by(Rol.id))]


# Permisos que no se pueden quitar al SA (evita que el sistema quede sin administrador)
PROTEGIDOS_SA = {"gestionarEmpresas", "parametros", "consultar"}
# El cliente solo puede consultar cédulas: nunca recibe permisos internos
PERMITIDOS_CLIENTE = {"cedulas"}


def _bloqueado(rol: str, permiso: str) -> bool:
    return (rol == "SA" and permiso in PROTEGIDOS_SA) or (rol == "CLIENTE" and permiso not in PERMITIDOS_CLIENTE)


def _matriz(db: Session) -> dict:
    roles = db.scalars(select(Rol).order_by(Rol.id)).all()
    return {
        "roles": [{"clave": r.clave, "nombre": r.nombre} for r in roles],
        "permisos": [
            {
                "clave": p.clave,
                "descripcion": p.descripcion,
                "roles": [r.clave for r in roles if p in r.permisos],
                "bloqueados": [r.clave for r in roles if _bloqueado(r.clave, p.clave)],
            }
            for p in db.scalars(select(Permiso).order_by(Permiso.id))
        ],
    }


@router.get("/roles/matriz", summary="Matriz de permisos por rol")
def matriz(db: Session = Depends(get_db), _=Depends(requiere("consultar"))):
    return _matriz(db)


@router.put("/roles/matriz", summary="Configura la matriz de permisos (SA). Cuerpo: {asignaciones: {ROL: [permisos]}}")
def guardar_matriz(datos: MatrizIn, sa: Usuario = Depends(SA), db: Session = Depends(get_db)):
    permisos = {p.clave: p for p in db.scalars(select(Permiso))}
    cambios = []
    for clave_rol, lista in datos.asignaciones.items():
        rol = _rol(db, clave_rol)
        nuevos = set(lista)
        invalidos = nuevos - permisos.keys()
        if invalidos:
            raise ErrorNegocio(422, "PERMISOS INVÁLIDOS", ", ".join(sorted(invalidos)))
        if clave_rol == "SA":
            nuevos |= PROTEGIDOS_SA
        if clave_rol == "CLIENTE" and nuevos - PERMITIDOS_CLIENTE:
            raise conflicto("EL CLIENTE SOLO PUEDE CONSULTAR CÉDULAS", "NO SE LE PUEDEN ASIGNAR PERMISOS INTERNOS.")
        actuales = {p.clave for p in rol.permisos}
        if nuevos != actuales:
            rol.permisos = [permisos[k] for k in sorted(nuevos)]
            agregados, quitados = sorted(nuevos - actuales), sorted(actuales - nuevos)
            cambios.append(f"{clave_rol}: +{','.join(agregados) or '-'} / -{','.join(quitados) or '-'}")
    if cambios:
        sistema.registrar(db, sa, "MATRIZ DE PERMISOS ACTUALIZADA", " | ".join(cambios))
    db.commit()
    return _matriz(db)


@router.get("/parametros")
def parametros(db: Session = Depends(get_db), _=Depends(requiere("consultar"))):
    return {"tolerancia": float(sistema.tolerancia(db)), "moneda": "MXN"}


@router.put("/parametros", summary="Tolerancia de cierre en pesos mexicanos (MXN, 2 decimales)")
def guardar_parametros(datos: ParametrosIn, sa: Usuario = Depends(requiere("parametros")), db: Session = Depends(get_db)):
    anterior = sistema.tolerancia(db)
    valor = datos.tolerancia.quantize(Decimal("0.01"))
    sistema.set_parametro(db, sa, "TOLERANCIA_CIERRE", f"{valor:.2f}")
    sistema.registrar(db, sa, "TOLERANCIA DE CIERRE ACTUALIZADA", f"$ {anterior:,.2f} MXN → $ {valor:,.2f} MXN")
    db.commit()
    return {"tolerancia": float(valor), "moneda": "MXN"}


@router.get("/bitacora")
def bitacora(
    empresa_id: int | None = Query(None, alias="empresaId"),
    usuario_id: int | None = Query(None, alias="usuarioId"),
    desde: datetime | None = None,
    hasta: datetime | None = None,
    limite: int = Query(200, le=1000),
    _=Depends(requiere("gestionarEmpresas", "publicar")),
    db: Session = Depends(get_db),
):
    q = select(Bitacora, Usuario.nombre, Rol.clave, Empresa.razon_social).outerjoin(Usuario, Bitacora.usuario_id == Usuario.id).outerjoin(Rol, Usuario.rol_id == Rol.id).outerjoin(Empresa, Bitacora.empresa_id == Empresa.id)
    if empresa_id:
        q = q.where(Bitacora.empresa_id == empresa_id)
    if usuario_id:
        q = q.where(Bitacora.usuario_id == usuario_id)
    if desde:
        q = q.where(Bitacora.fecha >= desde)
    if hasta:
        q = q.where(Bitacora.fecha <= hasta)
    total = db.scalar(select(func.count()).select_from(q.subquery()))
    filas = db.execute(q.order_by(Bitacora.fecha.desc(), Bitacora.id.desc()).limit(limite)).all()
    return {
        "total": total,
        "registros": [
            {"id": b.id, "fecha": b.fecha, "usuario": n, "rol": r, "empresa": e, "empresaId": b.empresa_id, "periodoId": b.periodo_id, "accion": b.accion, "detalle": b.detalle, "ip": b.ip}
            for b, n, r, e in filas
        ],
    }
