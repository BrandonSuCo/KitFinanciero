"""Catálogos maestros, plantillas Excel y formatos de estados financieros."""

import io
from datetime import date

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile
from openpyxl import Workbook
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.contable.catalogo import fmt_clave, validar_estructura
from app.core.db import get_db
from app.core.errores import ErrorNegocio, no_encontrado, prohibido
from app.core.seguridad import puede, requiere, usuario_actual, verificar_empresa
from app.esquemas import ConceptoIn, FormatoIn, FormatoPatch
from app.integraciones import almacenamiento
from app.modelos import CuentaGeneral, FormatoEF, PlantillaExcel, RegimenFiscal, TipoSociedad, Usuario
from app.routers.comun import CSV, XLSX, adjunto, obtener
from app.servicios import documentos, sistema
from app.servicios.empresas import formato_dict

router = APIRouter(tags=["Catálogos"])



@router.get("/catalogos/tipos-sociedad")
def tipos_sociedad(db: Session = Depends(get_db), _=Depends(usuario_actual)):
    return [{"id": t.id, "clave": t.clave, "persona": t.persona, "longitudRfc": t.longitud_rfc} for t in db.scalars(select(TipoSociedad).order_by(TipoSociedad.id))]


@router.get("/catalogos/regimenes-fiscales")
def regimenes(db: Session = Depends(get_db), _=Depends(usuario_actual)):
    return [{"clave": r.clave, "descripcion": r.descripcion, "persona": r.persona} for r in db.scalars(select(RegimenFiscal).order_by(RegimenFiscal.clave))]


@router.get("/catalogos/cuentas", summary="Catálogo general precargado (16 dígitos)")
def cuentas(nivel: int | None = None, rubro: int | None = None, q: str | None = None, db: Session = Depends(get_db), _=Depends(requiere("consultar"))):
    s = select(CuentaGeneral).where(CuentaGeneral.activa.is_(True))
    if nivel:
        s = s.where(CuentaGeneral.nivel == nivel)
    if rubro:
        s = s.where(CuentaGeneral.rubro == rubro)
    if q:
        t = q.upper().replace("-", "")
        s = s.where(or_(CuentaGeneral.nombre.contains(t), CuentaGeneral.clave16.contains(t), CuentaGeneral.codigo.contains(t)))
    return [
        {"clave": c.clave16, "codigo": c.codigo, "nombre": c.nombre, "nivel": c.nivel, "naturaleza": c.naturaleza, "rubro": c.rubro, "agrupadorSat": c.agrupador_sat, "nota": c.nota}
        for c in db.scalars(s.order_by(CuentaGeneral.clave16))
    ]


@router.patch("/catalogos/cuentas/{clave}", summary="Editar SOLO el concepto de una cuenta del catálogo general (cualquier nivel)")
def editar_concepto_general(clave: str, datos: ConceptoIn, u: Usuario = Depends(requiere("parametros", "capturar")), db: Session = Depends(get_db)):
    c = db.scalar(select(CuentaGeneral).where(CuentaGeneral.clave16 == clave, CuentaGeneral.activa.is_(True)))
    if not c:
        raise no_encontrado("CUENTA")
    anterior, c.nombre = c.nombre, datos.descripcion.upper().strip()
    sistema.registrar(db, u, "CONCEPTO EDITADO (CATÁLOGO GENERAL)", f"{fmt_clave(clave)}: {anterior} → {c.nombre}")
    db.commit()
    return {"clave": clave, "nombre": c.nombre}


@router.get("/catalogos/cuentas/validar-estructura")
def validar(db: Session = Depends(get_db), _=Depends(requiere("consultar"))):
    return validar_estructura(list(db.scalars(select(CuentaGeneral.codigo).where(CuentaGeneral.activa.is_(True), CuentaGeneral.nivel < 4).order_by(CuentaGeneral.clave16))))


NIVELES = {1: "N1 RUBRO", 2: "N2 GRUPO", 3: "N3 CUENTA", 4: "N4 SUBCUENTA"}
COLUMNAS_CATALOGO = ["CÓDIGO", "CLAVE DIGITAL (16)", "NOMBRE DE LA CUENTA", "NIVEL", "NATURALEZA"]


def exportar_catalogo(filas: list[list], titulo: str, subtitulo: str, formato: str, archivo: str):
    """Exporta un catálogo (lista de [código, clave, nombre, nivel, naturaleza, ...]) en XLSX o CSV."""
    columnas = COLUMNAS_CATALOGO + (["UTILIZADA"] if filas and len(filas[0]) > 5 else [])
    if formato == "csv":
        return adjunto(documentos.csv_bytes([[titulo], [subtitulo], [], columnas, *filas]), f"{archivo}.csv", CSV)
    return adjunto(documentos.excel_lista(titulo, subtitulo, columnas, filas, "tblCatalogo", anchos={1: 12, 2: 24, 3: 52, 4: 16, 5: 14}), f"{archivo}.xlsx", XLSX)


@router.get("/catalogos/cuentas/exportar", summary="Exporta el catálogo general precargado (XLSX con filtros o CSV)")
def exportar_general(formato: str = Query("xlsx", pattern="^(xlsx|csv)$"), db: Session = Depends(get_db), _=Depends(requiere("consultar"))):
    filas = [
        [c.codigo, fmt_clave(c.clave16), c.nombre, NIVELES[c.nivel], "DEUDORA" if c.naturaleza == "D" else "ACREEDORA"]
        for c in db.scalars(select(CuentaGeneral).where(CuentaGeneral.activa.is_(True)).order_by(CuentaGeneral.clave16))
    ]
    return exportar_catalogo(filas, "CATÁLOGO GENERAL DE CUENTAS PRECARGADO", "ESTRUCTURA DIGITAL DE 16 DÍGITOS (4 NIVELES DE 4)", formato, "CATALOGO_GENERAL")


# ------------------------------------------------------------------ plantillas


def _plantilla_dict(p: PlantillaExcel) -> dict:
    return {"id": p.id, "tipoSociedad": p.tipo_sociedad.clave, "tipoSociedadId": p.tipo_sociedad_id, "nombre": p.nombre, "version": p.version, "vigenteDesde": p.vigente_desde, "tieneArchivo": bool(p.archivo_ruta), "activa": p.activa}


@router.get("/plantillas")
def plantillas(db: Session = Depends(get_db), _=Depends(requiere("consultar"))):
    return [_plantilla_dict(p) for p in db.scalars(select(PlantillaExcel).order_by(PlantillaExcel.tipo_sociedad_id, PlantillaExcel.version.desc()))]


@router.post("/plantillas", status_code=201, summary="Nueva versión de plantilla Excel por tipo de sociedad (SA)")
async def subir_plantilla(tipo_sociedad_id: int = Form(..., alias="tipoSociedadId"), nombre: str = Form(...), archivo: UploadFile = File(...), u: Usuario = Depends(requiere("parametros")), db: Session = Depends(get_db)):
    if not archivo.filename.lower().endswith((".xlsx", ".xlsm")):
        raise ErrorNegocio(415, "LA PLANTILLA DEBE SER .XLSX")
    version = (db.scalar(select(func.max(PlantillaExcel.version)).where(PlantillaExcel.tipo_sociedad_id == tipo_sociedad_id)) or 0) + 1
    ruta, h = almacenamiento.guardar(f"plantillas/{tipo_sociedad_id}/V{version}_{archivo.filename[-60:]}", await archivo.read())
    p = PlantillaExcel(tipo_sociedad_id=tipo_sociedad_id, nombre=nombre.upper(), version=version, vigente_desde=date.today(), archivo_ruta=ruta, hash=h, responsable_id=u.id)
    db.add(p)
    sistema.registrar(db, u, "PLANTILLA EXCEL ACTUALIZADA", f"{p.nombre} V{version}")
    db.commit()
    return _plantilla_dict(p)


@router.get("/plantillas/{pid}/descarga")
def descargar_plantilla(pid: int, db: Session = Depends(get_db), _=Depends(requiere("consultar"))):
    p = obtener(db, PlantillaExcel, pid, "PLANTILLA")
    if p.archivo_ruta:
        return adjunto(almacenamiento.leer(p.archivo_ruta), f"PLANTILLA_V{p.version}.xlsx", XLSX)
    wb = Workbook()
    wb.active.title = "ISR"
    for hoja in ("IVA", "SEGURIDAD SOCIAL", "FISCAL", "INFORMATIVAS", "CIERRE FISCAL"):
        wb.create_sheet(hoja)
    for ws in wb.worksheets:
        ws.append([p.nombre, f"VERSIÓN {p.version}", ws.title])
    buf = io.BytesIO()
    wb.save(buf)
    return adjunto(buf.getvalue(), f"PLANTILLA_V{p.version}.xlsx", XLSX)


# -------------------------------------------------------------------- formatos


@router.get("/formatos-ef")
def formatos(origen: str | None = None, empresa_id: int | None = None, u: Usuario = Depends(requiere("consultar")), db: Session = Depends(get_db)):
    s = select(FormatoEF).where(FormatoEF.activo.is_(True))
    if origen:
        s = s.where(FormatoEF.origen == origen)
    if empresa_id:
        s = s.where(FormatoEF.empresa_id == empresa_id)
    return [formato_dict(f) for f in db.scalars(s.order_by(FormatoEF.origen.desc(), FormatoEF.id))]


@router.post("/formatos-ef", status_code=201)
def crear_formato(datos: FormatoIn, u: Usuario = Depends(requiere("generarEF", "formatoSupervisor")), db: Session = Depends(get_db)):
    if datos.origen == "SUPERVISOR":
        if not puede(u, "formatoSupervisor"):
            raise prohibido("SOLO ASESOR, SOCIO O SA CREAN FORMATOS DE SUPERVISOR")
        empresa_id = None
    else:
        if not datos.empresa_id:
            raise ErrorNegocio(422, "EL FORMATO DE CLIENTE REQUIERE EMPRESA")
        verificar_empresa(db, u, datos.empresa_id)
        empresa_id = datos.empresa_id
        for f in db.scalars(select(FormatoEF).where(FormatoEF.empresa_id == empresa_id, FormatoEF.origen == "CLIENTE", FormatoEF.activo.is_(True))):
            f.activo = False
    f = FormatoEF(nombre=datos.nombre.upper(), origen=datos.origen, empresa_id=empresa_id, color=datos.color, detalle=datos.detalle, firmas=datos.firmas, leyenda=datos.leyenda.upper(), creado_por=u.id)
    db.add(f)
    db.flush()
    sistema.registrar(db, u, "FORMATO DE ESTADOS FINANCIEROS CREADO", f"{f.nombre} ({f.origen})", empresa_id)
    db.commit()
    return formato_dict(f)


@router.patch("/formatos-ef/{fid}")
def editar_formato(fid: int, datos: FormatoPatch, u: Usuario = Depends(requiere("generarEF", "formatoSupervisor")), db: Session = Depends(get_db)):
    f = obtener(db, FormatoEF, fid, "FORMATO")
    if f.origen == "SUPERVISOR" and not puede(u, "formatoSupervisor"):
        raise prohibido()
    if f.empresa_id:
        verificar_empresa(db, u, f.empresa_id)
    for k, v in datos.model_dump(exclude_none=True).items():
        setattr(f, k, v.upper() if isinstance(v, str) and k in ("nombre", "leyenda") else v)
    sistema.registrar(db, u, "FORMATO EDITADO", f.nombre, f.empresa_id)
    db.commit()
    return formato_dict(f)


@router.delete("/formatos-ef/{fid}", status_code=204)
def borrar_formato(fid: int, u: Usuario = Depends(requiere("formatoSupervisor")), db: Session = Depends(get_db)):
    f = obtener(db, FormatoEF, fid, "FORMATO")
    f.activo = False
    sistema.registrar(db, u, "FORMATO DESACTIVADO", f.nombre, f.empresa_id)
    db.commit()
