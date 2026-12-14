"""Catálogo de cédulas autorizadas (consulta y descarga; el CLIENTE solo ve sus empresas)."""

import io
import zipfile

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.contable.reportes import MESES, TIPOS_CEDULA
from app.core.db import ahora, get_db
from app.core.errores import conflicto
from app.core.seguridad import empresas_visibles, ip_cliente, requiere, verificar_empresa
from app.modelos import Cedula, CedulaDescarga, Empresa, Usuario
from app.routers.comun import CSV, PDF, ZIP, adjunto, obtener, periodo_de
from app.servicios import documentos, modulos, sistema

router = APIRouter(tags=["Cédulas"])
VER = requiere("cedulas")


def cedula_dict(c: Cedula, db: Session) -> dict:
    autor = db.get(Usuario, c.autorizado_por) if c.autorizado_por else None
    e = db.get(Empresa, c.empresa_id)
    return {
        "id": c.id, "empresaId": c.empresa_id, "empresa": e.razon_social, "rfc": e.rfc, "periodoId": c.periodo_id, "anio": c.anio, "mes": c.mes, "periodoTexto": f"{MESES[c.mes - 1]} {c.anio}",
        "tipo": c.tipo, "tipoNombre": TIPOS_CEDULA[c.tipo], "version": c.version, "autorizadoPor": c.firmante_nombre or (autor.nombre if autor else None),
        "autorizadoEn": c.autorizado_en, "revocada": c.revocada_en is not None,
    }


def _cedula(db: Session, u: Usuario, cid: int) -> Cedula:
    c = obtener(db, Cedula, cid, "CÉDULA")
    verificar_empresa(db, u, c.empresa_id)
    return c


@router.get("/cedulas")
def listar(empresa_id: int | None = Query(None, alias="empresaId"), anio: int | None = None, mes: int | None = None, tipo: str | None = None, u: Usuario = Depends(VER), db: Session = Depends(get_db)):
    q = select(Cedula).where(Cedula.revocada_en.is_(None), Cedula.empresa_id.in_(empresas_visibles(db, u)))
    if empresa_id:
        verificar_empresa(db, u, empresa_id)
        q = q.where(Cedula.empresa_id == empresa_id)
    if u.tipo == "CLIENTE":
        q = q.where(Cedula.empresa_id.in_(select(Empresa.id).where(Empresa.acceso_cliente.is_(True))))
    if anio:
        q = q.where(Cedula.anio == anio)
    if mes:
        q = q.where(Cedula.mes == mes)
    if tipo:
        q = q.where(Cedula.tipo == tipo)
    orden = list(TIPOS_CEDULA)
    cedulas = sorted(db.scalars(q).all(), key=lambda c: (-c.anio, -c.mes, orden.index(c.tipo)))
    return [cedula_dict(c, db) for c in cedulas]


@router.get("/cedulas/exportar", summary="Exporta el listado de cédulas autorizadas (XLSX con filtros o CSV)")
def exportar(empresa_id: int | None = Query(None, alias="empresaId"), formato: str = Query("xlsx", pattern="^(xlsx|csv)$"), u: Usuario = Depends(VER), db: Session = Depends(get_db)):
    lista = listar(empresa_id, None, None, None, u, db)
    columnas = ["EMPRESA", "RFC", "PERIODO", "TIPO DE CÉDULA", "VERSIÓN", "AUTORIZÓ", "FECHA DE AUTORIZACIÓN"]
    filas = [[c["empresa"], c["rfc"], c["periodoTexto"], c["tipoNombre"], c["version"], c["autorizadoPor"], c["autorizadoEn"].strftime("%d/%m/%Y")] for c in lista]
    sufijo = lista[0]["rfc"] if empresa_id and lista else "TODAS"
    if formato == "csv":
        return adjunto(documentos.csv_bytes([["CATÁLOGO DE CÉDULAS AUTORIZADAS"], [], columnas, *filas]), f"CEDULAS_{sufijo}.csv", CSV)
    xlsx = documentos.excel_lista("CATÁLOGO DE CÉDULAS AUTORIZADAS", f"{len(filas)} CÉDULAS", columnas, filas, "tblCedulas", anchos={1: 44, 2: 16, 3: 18, 4: 42, 5: 10, 6: 34, 7: 18})
    return adjunto(xlsx, f"CEDULAS_{sufijo}.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")


@router.get("/cedulas/{cid}")
def detalle(cid: int, u: Usuario = Depends(VER), db: Session = Depends(get_db)):
    c = _cedula(db, u, cid)
    e = db.get(Empresa, c.empresa_id)
    from app.servicios.empresas import firmas, formato_cliente

    f = formato_cliente(db, e.id)
    return {**cedula_dict(c, db), "empresa": {"nombre": e.razon_social, "rfc": e.rfc}, "color": f.color if f else "AZUL", "firmas": firmas(db, e.id), "contenido": c.contenido}


@router.get("/cedulas/{cid}/descarga")
def descargar(cid: int, request: Request, formato: str = Query("pdf", pattern="^(pdf|csv)$"), u: Usuario = Depends(VER), db: Session = Depends(get_db)):
    c = _cedula(db, u, cid)
    if c.revocada_en:
        raise conflicto("LA CÉDULA FUE REVOCADA")
    e = db.get(Empresa, c.empresa_id)
    nombre = f"{c.tipo}_{e.rfc}_{c.anio}{c.mes:02d}"
    db.add(CedulaDescarga(cedula_id=c.id, usuario_id=u.id, formato=formato, ip=ip_cliente(request)))
    if formato == "csv":
        filas = [[e.razon_social], [f"RFC {e.rfc}"], [c.contenido["titulo"]], []]
        for s in c.contenido["secciones"]:
            filas += [[s["titulo"]], s["cols"], *s["filas"], []]
        db.commit()
        return adjunto(documentos.csv_bytes(filas), f"{nombre}.csv", CSV)
    pdf = modulos.pdf_de_cedula(db, c)
    db.commit()
    return adjunto(pdf, f"{nombre}.pdf", PDF)


@router.get("/periodos/{pid}/cedulas/paquete", summary="ZIP con todas las cédulas del periodo")
def paquete(pid: int, request: Request, u: Usuario = Depends(VER), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    cedulas = db.scalars(select(Cedula).where(Cedula.periodo_id == pid, Cedula.revocada_en.is_(None))).all()
    if not cedulas:
        raise conflicto("EL PERIODO NO TIENE CÉDULAS PUBLICADAS")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for c in cedulas:
            z.writestr(f"{c.tipo}_{p.empresa.rfc}_{c.anio}{c.mes:02d}.pdf", modulos.pdf_de_cedula(db, c))
            db.add(CedulaDescarga(cedula_id=c.id, usuario_id=u.id, formato="zip", ip=ip_cliente(request)))
    db.commit()
    return adjunto(buf.getvalue(), f"CEDULAS_{p.empresa.rfc}_{p.anio}{p.mes:02d}.zip", ZIP)


@router.post("/cedulas/{cid}/revocar")
def revocar(cid: int, u: Usuario = Depends(requiere("publicar")), db: Session = Depends(get_db)):
    c = _cedula(db, u, cid)
    c.revocada_en = ahora()
    sistema.registrar(db, u, "CÉDULA REVOCADA", f"{c.tipo} {c.mes:02d}/{c.anio}", c.empresa_id, c.periodo_id)
    db.commit()
    return cedula_dict(c, db)


@router.get("/cedulas/{cid}/descargas", summary="Auditoría de descargas")
def descargas(cid: int, u: Usuario = Depends(requiere("publicar", "gestionarEmpresas")), db: Session = Depends(get_db)):
    _cedula(db, u, cid)
    filas = db.execute(select(CedulaDescarga, Usuario.nombre).outerjoin(Usuario, CedulaDescarga.usuario_id == Usuario.id).where(CedulaDescarga.cedula_id == cid).order_by(CedulaDescarga.fecha.desc())).all()
    return [{"usuario": n, "formato": d.formato, "ip": d.ip, "fecha": d.fecha} for d, n in filas]
