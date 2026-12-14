"""Flujo del periodo y módulos 1 a 4 (balanza, papeles, estados financieros, checklist y publicación)."""

import asyncio
import json

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.contable.catalogo import fmt_clave
from app.contable.numeros import a_json
from app.core import db as dbmod
from app.core.db import get_db
from app.core.errores import ErrorNegocio, conflicto
from app.core.seguridad import requiere, usuario_actual, verificar_empresa
from app.esquemas import DatosIn, EstadosIn, TextoIn
from app.integraciones import almacenamiento
from app.modelos import BalanzaCarga, ChecklistEjecucion, CifraControl, EstadoFinanciero, PapelTrabajo, Periodo, PeriodoTransicion, Trabajo, Usuario
from app.routers.comun import CSV, PDF, XLSX, adjunto, obtener, periodo_de
from app.servicios import documentos, modulos, periodos, sistema, trabajos
from app.servicios.empresas import firmas

router = APIRouter(tags=["Proceso del periodo"])
LEER = requiere("consultar")


@router.get("/pendientes", summary="Bandeja de pendientes según el rol")
def pendientes(u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    return periodos.pendientes(db, u)


@router.get("/periodos/{pid}")
def periodo(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    return {**periodos.resumen(db, p), "firmas": firmas(db, p.empresa_id), "tolerancia": float(sistema.tolerancia(db))}


@router.get("/periodos/{pid}/historial")
def historial(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    periodo_de(db, u, pid)
    filas = db.execute(select(PeriodoTransicion, Usuario.nombre).outerjoin(Usuario, PeriodoTransicion.usuario_id == Usuario.id).where(PeriodoTransicion.periodo_id == pid).order_by(PeriodoTransicion.fecha)).all()
    return [{"de": t.de_estado, "a": t.a_estado, "usuario": n, "fecha": t.fecha, "comentario": t.comentario} for t, n in filas]


# ---------------------------------------------------------------- transiciones


@router.post("/periodos/{pid}/enviar-revision")
def enviar_revision(pid: int, u: Usuario = Depends(requiere("enviarRevision")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    periodos.enviar_revision(db, p, u)
    db.commit()
    return periodos.resumen(db, p)


@router.post("/periodos/{pid}/aprobar")
def aprobar(pid: int, u: Usuario = Depends(requiere("aprobar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    periodos.aprobar(db, p, u)
    db.commit()
    return periodos.resumen(db, p)


@router.post("/periodos/{pid}/devolver")
def devolver(pid: int, datos: TextoIn, u: Usuario = Depends(requiere("aprobar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    periodos.devolver(db, p, u, datos.texto.upper())
    db.commit()
    return periodos.resumen(db, p)


@router.post("/periodos/{pid}/detener-emision", summary="Reportar discrepancias del checklist y regresar a captura")
def detener(pid: int, datos: TextoIn, u: Usuario = Depends(requiere("checklist")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    periodos.detener_emision(db, p, u, datos.texto.upper())
    db.commit()
    return periodos.resumen(db, p)


# ------------------------------------------------------------- Módulo 1 balanza


def _balanza_respuesta(db: Session, carga: BalanzaCarga) -> dict:
    filas, val = modulos.evaluar_carga(db, carga)
    autor = db.get(Usuario, carga.cargado_por) if carga.cargado_por else None
    return a_json({
        "id": carga.id, "periodoId": carga.periodo_id, "archivo": carga.archivo_nombre, "version": carga.version, "estado": carga.estado,
        "vigente": carga.es_vigente, "cargadoEn": carga.cargado_en.isoformat(), "cargadoPor": autor.nombre if autor else None,
        "filas": filas, "validacion": val,
    })


@router.post("/periodos/{pid}/balanzas", status_code=201, summary="Cargar archivo de balanza (.xlsx o .csv) y validarlo")
async def cargar_balanza(pid: int, archivo: UploadFile = File(...), u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    contenido = await archivo.read()
    if len(contenido) > 10 * 1024 * 1024:
        raise ErrorNegocio(413, "EL ARCHIVO EXCEDE 10 MB")
    carga = modulos.procesar_balanza(db, u, p, archivo.filename or "BALANZA.XLSX", contenido)
    db.commit()
    return _balanza_respuesta(db, carga)


@router.post("/periodos/{pid}/balanzas/ejemplo", status_code=201, summary="(Demostración) Genera y carga una balanza de ejemplo")
def cargar_ejemplo(pid: int, variante: str | None = None, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    nombre, contenido, _ = modulos.archivo_ejemplo(db, p, variante)
    carga = modulos.procesar_balanza(db, u, p, nombre, contenido)
    db.commit()
    return _balanza_respuesta(db, carga)


@router.get("/periodos/{pid}/balanzas/ejemplo", summary="(Demostración) Descarga una balanza de ejemplo")
def descargar_ejemplo(pid: int, variante: str = Query("LIMPIO", pattern="^(INCIDENCIAS|CORREGIDA|LIMPIO)$"), u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    nombre, contenido, _ = modulos.archivo_ejemplo(db, p, variante)
    return adjunto(contenido, nombre, XLSX)


@router.get("/periodos/{pid}/balanzas")
def versiones(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    periodo_de(db, u, pid)
    return [
        {"id": c.id, "archivo": c.archivo_nombre, "version": c.version, "estado": c.estado, "vigente": c.es_vigente, "cargadoEn": c.cargado_en, "resumen": c.resumen_validacion}
        for c in db.scalars(select(BalanzaCarga).where(BalanzaCarga.periodo_id == pid).order_by(BalanzaCarga.version.desc()))
    ]


def _carga(db: Session, u: Usuario, cid: int) -> BalanzaCarga:
    c = obtener(db, BalanzaCarga, cid, "BALANZA")
    periodo_de(db, u, c.periodo_id)
    return c


@router.get("/balanzas/{cid}", summary="Balanza con filas jerárquicas y resultado de las 5 validaciones")
def balanza(cid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    return _balanza_respuesta(db, _carga(db, u, cid))


@router.post("/balanzas/{cid}/revalidar")
def revalidar(cid: int, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    c = _carga(db, u, cid)
    modulos.revalidar(db, c)
    db.commit()
    return _balanza_respuesta(db, c)


@router.post("/balanzas/{cid}/guardar")
def guardar(cid: int, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    c = _carga(db, u, cid)
    modulos.guardar_balanza(db, u, c)
    db.commit()
    return _balanza_respuesta(db, c)


@router.get("/balanzas/{cid}/archivo", summary="Archivo original cargado")
def archivo_original(cid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    c = _carga(db, u, cid)
    if not c.archivo_ruta:
        raise ErrorNegocio(404, "ARCHIVO NO DISPONIBLE")
    tipo = XLSX if c.archivo_nombre.lower().endswith(("xlsx", "xlsm")) else CSV
    return adjunto(almacenamiento.leer(c.archivo_ruta), c.archivo_nombre, tipo)


@router.get("/balanzas/{cid}/exportar")
def exportar(cid: int, formato: str = Query("xlsx", pattern="^(xlsx|csv)$"), u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    c = _carga(db, u, cid)
    filas, _ = modulos.evaluar_carga(db, c)
    p = db.get(Periodo, c.periodo_id)
    e = p.empresa
    if formato == "csv":
        datos = [["CLAVE", "CONCEPTO", "NATURALEZA", "SALDO INICIAL", "CARGOS", "ABONOS", "SALDO FINAL"]] + [[fmt_clave(f["clave"]), f["desc"], f["nat"], f["si"], f["car"], f["abo"], f["sf"]] for f in filas]
        datos.append(["", "TOTALES", "", *documentos.totales_balanza(filas)])
        return adjunto(documentos.csv_bytes(datos), f"BALANZA_{e.rfc}_{p.anio}{p.mes:02d}.csv", CSV)
    return adjunto(documentos.excel_balanza(e.razon_social, e.rfc, f"BALANZA {periodos.texto_periodo(p)}", filas), f"BALANZA_{e.rfc}_{p.anio}{p.mes:02d}.xlsx", XLSX)


@router.get("/balanzas/{cid}/reporte-periodos", summary="Reporte de diferencias entre periodos (validación 4)")
def reporte_periodos(cid: int, formato: str = Query("json", pattern="^(json|csv)$"), u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    c = _carga(db, u, cid)
    _, val = modulos.evaluar_carga(db, c)
    v4 = val["v4"]
    if formato == "csv":
        datos = [["CLAVE", "CONCEPTO", "S.F. MES ANTERIOR", "S.I. MES ACTUAL", "DIFERENCIA"]] + [[fmt_clave(x["clave"]), x["desc"], x["anterior"], x["si"], x["dif"]] for x in v4["comparadas"]]
        return adjunto(documentos.csv_bytes(datos), f"REPORTE_DIFERENCIAS_PERIODOS_{cid}.csv", CSV)
    return a_json(v4)


# ------------------------------------------------------------ Módulo 2 papeles


@router.get("/periodos/{pid}/datos-requeridos", summary="Solo la información adicional que falta (INPC, SUA, tasas)")
def datos_requeridos(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    reqs = periodos.requeridos(db, p.empresa, p)
    return {"requeridos": reqs, "completos": periodos.datos_completos(reqs)}


@router.put("/periodos/{pid}/datos-adicionales")
def guardar_datos(pid: int, datos: DatosIn, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    modulos.guardar_datos(db, u, p, datos.datos)
    db.commit()
    return datos_requeridos(pid, u, db)


@router.post("/periodos/{pid}/plantilla", summary="Cargar la plantilla Excel predefinida según el tipo de empresa")
def cargar_plantilla(pid: int, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    pl = modulos.cargar_plantilla(db, u, p)
    db.commit()
    return {"id": pl.id, "nombre": pl.nombre, "version": pl.version}


@router.post("/periodos/{pid}/papeles", status_code=202, summary="Genera los papeles de trabajo (proceso en segundo plano)")
def generar_papeles(pid: int, bg: BackgroundTasks, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    modulos.validar_generar_papeles(db, p)
    t = trabajos.lanzar(db, bg, u, "PAPELES_TRABAJO", modulos.generar_papeles, p.id)
    return trabajos.trabajo_dict(t)


@router.get("/periodos/{pid}/papeles")
def versiones_papeles(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    periodo_de(db, u, pid)
    return [{"id": x.id, "version": x.version, "vigente": x.vigente, "generadoEn": x.generado_en} for x in db.scalars(select(PapelTrabajo).where(PapelTrabajo.periodo_id == pid).order_by(PapelTrabajo.version.desc()))]


def _papel(db: Session, u: Usuario, papel_id: int) -> PapelTrabajo:
    x = obtener(db, PapelTrabajo, papel_id, "PAPEL DE TRABAJO")
    periodo_de(db, u, x.periodo_id)
    return x


@router.get("/papeles/{papel_id}")
def papel(papel_id: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    x = _papel(db, u, papel_id)
    p = db.get(Periodo, x.periodo_id)
    return {"id": x.id, "version": x.version, "vigente": x.vigente, "generadoEn": x.generado_en, "firmas": firmas(db, p.empresa_id), "resultado": x.resultado}


@router.get("/papeles/{papel_id}/descarga", summary="Papeles de trabajo en XLSX (tablas con filtros + nombres para macros), CSV o PDF")
def descargar_papel(papel_id: int, formato: str = Query("xlsx", pattern="^(xlsx|csv|pdf)$"), u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    x = _papel(db, u, papel_id)
    p = db.get(Periodo, x.periodo_id)
    e = p.empresa
    nombre = f"PAPELES_TRABAJO_{e.rfc}_{p.anio}{p.mes:02d}_V{x.version}"
    if formato == "csv":
        return adjunto(documentos.csv_papeles(e.razon_social, e.rfc, p.anio, p.mes, x.resultado), f"{nombre}.csv", CSV)
    if formato == "pdf":
        return adjunto(documentos.pdf_papeles(e.razon_social, e.rfc, p.anio, p.mes, x.resultado, firmas(db, e.id)), f"{nombre}.pdf", PDF)
    return adjunto(documentos.excel_papeles(e.razon_social, e.rfc, p.anio, p.mes, x.resultado, firmas(db, e.id)), f"{nombre}.xlsx", XLSX)


@router.get("/periodos/{pid}/cifras-control")
def cifras(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    periodo_de(db, u, pid)
    return [{"origen": c.origen, "concepto": c.concepto, "valor": c.valor, "generadoEn": c.generado_en} for c in db.scalars(select(CifraControl).where(CifraControl.periodo_id == pid).order_by(CifraControl.origen, CifraControl.concepto))]


# ------------------------------------------------- Módulo 3 estados financieros


@router.post("/periodos/{pid}/estados-financieros", status_code=202, summary="Genera BG, ER, capital y flujo con el formato y alcance elegidos")
def generar_estados(pid: int, datos: EstadosIn, bg: BackgroundTasks, u: Usuario = Depends(requiere("generarEF")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    modulos.validar_generar_estados(db, p)
    formato = modulos.resolver_formato(db, u, p, datos.origen, datos.formato_id)
    db.commit()
    cfg = {"origen": datos.origen, "formato": formato, "alcance": datos.alcance, "desde": datos.desde or 1, "hasta": datos.hasta or p.mes}
    t = trabajos.lanzar(db, bg, u, "ESTADOS_FINANCIEROS", modulos.generar_estados, p.id, cfg)
    return trabajos.trabajo_dict(t)


@router.get("/periodos/{pid}/estados-financieros")
def estados(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    periodo_de(db, u, pid)
    return [
        {"id": e.id, "tipo": e.tipo, "version": e.version, "alcance": e.alcance, "desde": e.mes_desde, "hasta": e.mes_hasta, "formato": e.formato, "generadoEn": e.generado_en}
        for e in periodos.estados_vigentes(db, pid).values()
    ]


def _estado(db: Session, u: Usuario, eid: int) -> EstadoFinanciero:
    e = obtener(db, EstadoFinanciero, eid, "ESTADO FINANCIERO")
    periodo_de(db, u, e.periodo_id)
    return e


@router.get("/estados-financieros/{eid}")
def estado(eid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    e = _estado(db, u, eid)
    p = db.get(Periodo, e.periodo_id)
    return {"id": e.id, "tipo": e.tipo, "version": e.version, "generadoEn": e.generado_en, "firmas": firmas(db, p.empresa_id), "contenido": e.contenido}


@router.get("/estados-financieros/{eid}/descarga")
def descargar_estado(eid: int, formato: str = Query("pdf", pattern="^(pdf|xlsx|csv)$"), u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    e = _estado(db, u, eid)
    p = db.get(Periodo, e.periodo_id)
    emp = p.empresa
    nombre = f"{e.tipo}_{emp.rfc}_{p.anio}{p.mes:02d}"
    if formato == "xlsx":
        return adjunto(documentos.excel_estado(emp.razon_social, emp.rfc, e.contenido), f"{nombre}.xlsx", XLSX)
    if formato == "csv":
        return adjunto(documentos.csv_estado(emp.razon_social, emp.rfc, e.contenido), f"{nombre}.csv", CSV)
    return adjunto(documentos.pdf_estado(emp.razon_social, emp.rfc, e.contenido, firmas(db, emp.id)), f"{nombre}.pdf", PDF, en_linea=True)


# --------------------------------------------------- Módulo 4 checklist final


def _checklist_dict(c: ChecklistEjecucion | None) -> dict | None:
    if not c:
        return None
    return {
        "id": c.id, "resultado": c.resultado, "ok": c.resultado == "OK", "tolerancia": c.tolerancia, "difMaxima": c.dif_maxima, "ejecutadoEn": c.ejecutado_en, "detalle": c.detalle,
        "cruces": [{"numero": x.numero, "concepto": x.concepto, "valorA": x.valor_a, "valorB": x.valor_b, "valorC": x.valor_c, "diferencia": x.diferencia, "estado": x.estado} for x in sorted(c.cruces, key=lambda y: y.numero)],
    }


@router.post("/periodos/{pid}/checklist", summary="Ejecuta los cruces automáticos M1/M2/M3 con la tolerancia vigente")
def ejecutar_checklist(pid: int, u: Usuario = Depends(requiere("checklist")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    c = modulos.ejecutar_checklist(db, u, p)
    db.commit()
    return _checklist_dict(c)


@router.get("/periodos/{pid}/checklist")
def checklist(pid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    periodo_de(db, u, pid)
    historial = db.scalars(select(ChecklistEjecucion).where(ChecklistEjecucion.periodo_id == pid).order_by(ChecklistEjecucion.ejecutado_en.desc())).all()
    return {"vigente": _checklist_dict(periodos.checklist_vigente(db, pid)), "historial": [{"id": h.id, "resultado": h.resultado, "difMaxima": h.dif_maxima, "ejecutadoEn": h.ejecutado_en} for h in historial]}


@router.get("/periodos/{pid}/resumen-ejecutivo/previa", summary="Vista previa del resumen ejecutivo (JSON o PDF borrador)")
def previa(pid: int, formato: str = Query("json", pattern="^(json|pdf)$"), u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    contenido = modulos.contenido_resumen(db, p)
    if formato == "pdf":
        pdf = documentos.pdf_cedula(p.empresa.razon_social, p.empresa.rfc, contenido, firmas(db, p.empresa_id), "VISTA PREVIA · PENDIENTE DE AUTORIZACIÓN")
        return adjunto(pdf, f"RESUMEN_PREVIA_{p.empresa.rfc}.pdf", PDF, en_linea=True)
    return contenido


@router.post("/periodos/{pid}/publicar", status_code=202, summary="Autorizar y publicar cédulas (SOCIO o SA)")
def publicar(pid: int, bg: BackgroundTasks, u: Usuario = Depends(requiere("publicar")), db: Session = Depends(get_db)):
    p = periodo_de(db, u, pid)
    modulos.validar_publicar(db, p)
    tipo = f"PUBLICAR:{p.id}"
    if db.scalar(select(Trabajo).where(Trabajo.tipo == tipo, Trabajo.estado.in_(("PENDIENTE", "PROCESANDO")))):
        raise conflicto("LA PUBLICACIÓN YA ESTÁ EN PROCESO")
    t = trabajos.lanzar(db, bg, u, tipo, modulos.publicar, p.id)
    return trabajos.trabajo_dict(t)


# -------------------------------------------------------------------- trabajos


@router.get("/trabajos/{tid}")
def trabajo(tid: str, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    t = obtener(db, Trabajo, tid, "TRABAJO")
    if t.creado_por != u.id and u.rol.clave != "SA":
        raise ErrorNegocio(403, "ACCESO DENEGADO")
    return trabajos.trabajo_dict(t)


@router.get("/trabajos/{tid}/eventos", summary="Avance en tiempo real (Server-Sent Events)")
async def eventos(tid: str, u: Usuario = Depends(usuario_actual)):
    async def flujo():
        for _ in range(240):
            with dbmod.SessionLocal() as db:
                t = db.get(Trabajo, tid)
                datos = json.dumps(a_json(trabajos.trabajo_dict(t)) if t else {"estado": "NO_ENCONTRADO"}, default=str)
            yield f"data: {datos}\n\n"
            if not t or t.estado in ("LISTO", "ERROR"):
                return
            await asyncio.sleep(0.5)

    return StreamingResponse(flujo(), media_type="text/event-stream")
