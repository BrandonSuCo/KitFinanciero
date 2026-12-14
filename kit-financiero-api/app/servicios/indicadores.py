"""INPC: lectura, sincronización con Banxico y valores de muestra para desarrollo."""

import logging
from datetime import date
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import ahora
from app.integraciones import banxico
from app.modelos import Indicador, IndicadorValor, SincronizacionLog

log = logging.getLogger("kitfin")


def indicador_inpc(db: Session) -> Indicador:
    ind = db.scalar(select(Indicador).where(Indicador.clave == "INPC"))
    if not ind:
        ind = Indicador(clave="INPC", serie_banxico=settings.banxico_serie_inpc, descripcion="ÍNDICE NACIONAL DE PRECIOS AL CONSUMIDOR", base="2A. QUINCENA DE JULIO 2018 = 100")
        db.add(ind)
        db.flush()
    return ind


def mapa_inpc(db: Session) -> dict[tuple[int, int], Decimal]:
    ind = indicador_inpc(db)
    filas = db.execute(select(IndicadorValor.periodo, IndicadorValor.valor).where(IndicadorValor.indicador_id == ind.id)).all()
    return {(p.year, p.month): v for p, v in filas}


def buscador_inpc(db: Session, extra: dict[tuple[int, int], Decimal] | None = None):
    m = mapa_inpc(db)
    if extra:
        m.update(extra)
    return lambda anio, mes: m.get((anio, mes))


def upsert(db: Session, periodo: date, valor: Decimal, fuente: str) -> None:
    ind = indicador_inpc(db)
    fila = db.scalar(select(IndicadorValor).where(IndicadorValor.indicador_id == ind.id, IndicadorValor.periodo == periodo))
    if fila:
        fila.valor, fila.fuente, fila.obtenido_en = valor, fuente, ahora()
    else:
        db.add(IndicadorValor(indicador_id=ind.id, periodo=periodo, valor=valor, fuente=fuente))


def sincronizar_inpc(db: Session, desde: date | None = None, hasta: date | None = None) -> SincronizacionLog:
    """Descarga el INPC de Banxico y actualiza la tabla (los valores oficiales sustituyen MUESTRA y MANUAL)."""
    ind = indicador_inpc(db)
    hoy = date.today()
    desde = desde or date(hoy.year - 2, 1, 1)
    hasta = hasta or hoy
    try:
        datos = banxico.obtener_serie(ind.serie_banxico, desde, hasta)
        for periodo, valor in datos:
            upsert(db, periodo, valor, "BANXICO")
        reg = SincronizacionLog(indicador_id=ind.id, estado="OK", registros=len(datos), mensaje=f"{desde:%Y-%m} A {hasta:%Y-%m}")
    except banxico.ErrorBanxico as e:
        reg = SincronizacionLog(indicador_id=ind.id, estado="ERROR", registros=0, mensaje=str(e)[:500])
    db.add(reg)
    db.commit()
    log.info("Sincronización INPC: %s %s", reg.estado, reg.mensaje)
    return reg


def sembrar_muestra(db: Session, hasta: date) -> int:
    """Serie de MUESTRA (no oficial) para trabajar sin token; se reemplaza al sincronizar con Banxico."""
    valor = Decimal("98.795")
    n = 0
    y, m = 2018, 1
    while (y, m) <= (hasta.year, hasta.month):
        estacional = Decimal("0.0012") if m in (1, 12) else Decimal("0")
        upsert(db, date(y, m, 1), valor.quantize(Decimal("0.001")), "MUESTRA")
        valor = valor * (Decimal("1.00320") + estacional)
        n += 1
        m += 1
        if m == 13:
            y, m = y + 1, 1
    return n
