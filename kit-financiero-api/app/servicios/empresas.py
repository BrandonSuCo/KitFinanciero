from sqlalchemy import select
from sqlalchemy.orm import Session

from app.contable.catalogo import NOMBRES, SUBCUENTAS_DEFAULT, clave16, codigo_de_clave, naturaleza_clave, nivel_clave
from app.modelos import AsignacionEmpresa, CuentaEmpresa, CuentaGeneral, Empresa, FormatoEF, Periodo


def crear_catalogo(db: Session, empresa: Empresa, usuario_id: int | None = None, subcuentas=SUBCUENTAS_DEFAULT) -> None:
    """Copia el catálogo general a la empresa y agrega las subcuentas analíticas por defecto."""
    for cg in db.scalars(select(CuentaGeneral).where(CuentaGeneral.activa.is_(True))):
        db.add(CuentaEmpresa(empresa_id=empresa.id, clave16=cg.clave16, cuenta_general_id=cg.id, nivel=cg.nivel, descripcion=cg.nombre, naturaleza=cg.naturaleza, creada_por=usuario_id))
    for codigo, sub, nombre in subcuentas:
        cl = clave16(codigo, sub)
        db.add(CuentaEmpresa(empresa_id=empresa.id, clave16=cl, nivel=4, descripcion=nombre, naturaleza=naturaleza_clave(cl), creada_por=usuario_id))


def catalogo(db: Session, empresa_id: int) -> dict[str, CuentaEmpresa]:
    return {c.clave16: c for c in db.scalars(select(CuentaEmpresa).where(CuentaEmpresa.empresa_id == empresa_id, CuentaEmpresa.activa.is_(True)))}


def descriptor(cat: dict[str, CuentaEmpresa]):
    def desc(cl: str) -> str:
        c = cat.get(cl)
        if c:
            return c.descripcion
        return NOMBRES.get(codigo_de_clave(cl), "") if nivel_clave(cl) < 4 else ""

    return desc


def existe_fn(cat: dict[str, CuentaEmpresa]):
    return lambda cl: cl in cat


def usuarios_funcion(db: Session, empresa_id: int, *funciones: str) -> list[int]:
    return list(
        db.scalars(
            select(AsignacionEmpresa.usuario_id).where(
                AsignacionEmpresa.empresa_id == empresa_id, AsignacionEmpresa.funcion.in_(funciones), AsignacionEmpresa.vigente.is_(True)
            )
        )
    )


def firmas(db: Session, empresa_id: int) -> dict:
    """Elaboró / Revisó / Autorizó salen de las asignaciones (BD de usuarios), no se capturan."""
    out = {"elaboro": None, "reviso": None, "autorizo": None}
    mapa = {"ELABORA": "elaboro", "REVISA": "reviso", "AUTORIZA": "autorizo"}
    for a in db.scalars(select(AsignacionEmpresa).where(AsignacionEmpresa.empresa_id == empresa_id, AsignacionEmpresa.vigente.is_(True)).order_by(AsignacionEmpresa.id)):
        k = mapa[a.funcion]
        if out[k] is None:
            out[k] = {"usuarioId": a.usuario_id, "nombre": a.usuario.nombre, "puesto": a.usuario.puesto}
    return out


def formato_cliente(db: Session, empresa_id: int) -> FormatoEF | None:
    return db.scalar(
        select(FormatoEF).where(FormatoEF.empresa_id == empresa_id, FormatoEF.origen == "CLIENTE", FormatoEF.activo.is_(True)).order_by(FormatoEF.id.desc())
    )


def formato_dict(f: FormatoEF | None) -> dict | None:
    if not f:
        return None
    return {"id": f.id, "nombre": f.nombre, "origen": f.origen, "empresaId": f.empresa_id, "color": f.color, "detalle": f.detalle, "firmas": f.firmas, "leyenda": f.leyenda, "creadoPor": f.creado_por}


def periodo_actual(db: Session, empresa_id: int) -> Periodo | None:
    return db.scalar(select(Periodo).where(Periodo.empresa_id == empresa_id).order_by(Periodo.anio.desc(), Periodo.mes.desc()).limit(1))


def empresa_dict(e: Empresa) -> dict:
    return {
        "id": e.id,
        "razonSocial": e.razon_social,
        "nombre": e.razon_social,
        "rfc": e.rfc,
        "tipoSociedad": e.tipo_sociedad.clave,
        "tipoSociedadId": e.tipo_sociedad_id,
        "persona": e.tipo_sociedad.persona,
        "regimenClave": e.regimen_clave,
        "tieneTrabajadores": e.tiene_trabajadores,
        "registroPatronal": e.registro_patronal,
        "accesoCliente": e.acceso_cliente,
        "activa": e.activa,
        "creadaEn": e.creada_en,
    }
