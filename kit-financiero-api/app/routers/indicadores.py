"""INPC (Banxico): consulta, factor de actualización, sincronización y captura manual."""

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.contable.numeros import factor_actualizacion
from app.core.config import settings
from app.core.db import get_db
from app.core.errores import ErrorNegocio
from app.core.seguridad import requiere, usuario_actual
from app.esquemas import InpcIn, SincronizarIn
from app.modelos import IndicadorValor, SincronizacionLog, Usuario
from app.servicios import sistema
from app.servicios.indicadores import indicador_inpc, sincronizar_inpc, upsert

router = APIRouter(prefix="/indicadores", tags=["Indicadores (Banxico)"])
PATRON_MES = r"^\d{4}-(0[1-9]|1[0-2])$"


def _mes(txt: str) -> date:
    a, m = txt.split("-")
    return date(int(a), int(m), 1)


def _valor(db: Session, periodo: date) -> IndicadorValor:
    ind = indicador_inpc(db)
    v = db.scalar(select(IndicadorValor).where(IndicadorValor.indicador_id == ind.id, IndicadorValor.periodo == periodo))
    if not v:
        raise ErrorNegocio(404, f"INPC {periodo:%m/%Y} NO DISPONIBLE", "SINCRONICE CON BANXICO O CAPTURE EL VALOR MANUALMENTE.")
    return v


@router.get("/INPC")
def serie(desde: str | None = Query(None, pattern=PATRON_MES), hasta: str | None = Query(None, pattern=PATRON_MES), db: Session = Depends(get_db), _=Depends(usuario_actual)):
    ind = indicador_inpc(db)
    q = select(IndicadorValor).where(IndicadorValor.indicador_id == ind.id)
    if desde:
        q = q.where(IndicadorValor.periodo >= _mes(desde))
    if hasta:
        q = q.where(IndicadorValor.periodo <= _mes(hasta))
    return [{"periodo": v.periodo.strftime("%Y-%m"), "valor": v.valor, "fuente": v.fuente, "obtenidoEn": v.obtenido_en} for v in db.scalars(q.order_by(IndicadorValor.periodo.desc()))]


@router.get("/INPC/estado")
def estado(db: Session = Depends(get_db), _=Depends(usuario_actual)):
    ind = indicador_inpc(db)
    ult = db.scalar(select(IndicadorValor).where(IndicadorValor.indicador_id == ind.id).order_by(IndicadorValor.periodo.desc()).limit(1))
    sinc = db.scalar(select(SincronizacionLog).where(SincronizacionLog.indicador_id == ind.id).order_by(SincronizacionLog.ejecutado_en.desc()).limit(1))
    return {
        "serie": ind.serie_banxico, "base": ind.base, "tokenConfigurado": bool(settings.banxico_token),
        "ultimoPeriodo": ult.periodo.strftime("%Y-%m") if ult else None, "ultimoValor": ult.valor if ult else None, "fuente": ult.fuente if ult else None,
        "ultimaSincronizacion": {"fecha": sinc.ejecutado_en, "estado": sinc.estado, "mensaje": sinc.mensaje, "registros": sinc.registros} if sinc else None,
        "programacion": "DIARIO A LAS 09:00 DEL DÍA 8 AL 15 DE CADA MES (+ RECARGA ANUAL EL 15 DE ENERO)",
    }


@router.get("/INPC/{anio}/{mes}")
def valor(anio: int, mes: int, db: Session = Depends(get_db), _=Depends(usuario_actual)):
    v = _valor(db, date(anio, mes, 1))
    return {"periodo": v.periodo.strftime("%Y-%m"), "valor": v.valor, "fuente": v.fuente}


@router.get("/factor-actualizacion", summary="Factor de actualización (Art. 17-A CFF): INPC reciente / INPC antiguo, al diezmilésimo")
def factor(reciente: str = Query(pattern=PATRON_MES), antiguo: str = Query(pattern=PATRON_MES), db: Session = Depends(get_db), _=Depends(usuario_actual)):
    a, b = _valor(db, _mes(reciente)), _valor(db, _mes(antiguo))
    return {"reciente": {"periodo": reciente, "valor": a.valor}, "antiguo": {"periodo": antiguo, "valor": b.valor}, "factor": factor_actualizacion(a.valor, b.valor)}


@router.post("/INPC/sincronizar", summary="Sincroniza ahora con Banxico (SA)")
def sincronizar(datos: SincronizarIn | None = None, u: Usuario = Depends(requiere("parametros")), db: Session = Depends(get_db)):
    reg = sincronizar_inpc(db, datos.desde if datos else None, datos.hasta if datos else None)
    sistema.registrar(db, u, "SINCRONIZACIÓN INPC", f"{reg.estado} · {reg.registros} REGISTROS · {reg.mensaje}")
    db.commit()
    return {"estado": reg.estado, "registros": reg.registros, "mensaje": reg.mensaje}


@router.put("/INPC/{anio}/{mes}", summary="Captura manual (respaldo si Banxico no está disponible)")
def capturar(anio: int, mes: int, datos: InpcIn, u: Usuario = Depends(requiere("parametros")), db: Session = Depends(get_db)):
    upsert(db, date(anio, mes, 1), datos.valor, "MANUAL")
    sistema.registrar(db, u, "INPC CAPTURADO MANUALMENTE", f"{mes:02d}/{anio}: {datos.valor}")
    db.commit()
    return {"periodo": f"{anio}-{mes:02d}", "valor": datos.valor, "fuente": "MANUAL"}


@router.get("/sincronizaciones")
def sincronizaciones(db: Session = Depends(get_db), _=Depends(requiere("parametros"))):
    return [{"fecha": s.ejecutado_en, "estado": s.estado, "registros": s.registros, "mensaje": s.mensaje} for s in db.scalars(select(SincronizacionLog).order_by(SincronizacionLog.ejecutado_en.desc()).limit(50))]
