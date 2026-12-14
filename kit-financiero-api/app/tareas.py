"""Tareas programadas (APScheduler): sincronización del INPC con Banxico.

El INPC se publica mensualmente (alrededor del día 10 del mes siguiente). Se consulta diario a las 09:00
del día 8 al 15 hasta obtener el mes nuevo, y el 15 de enero se recarga el año anterior completo.
"""

import logging
from datetime import date

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import func, select

from app.core import db as dbmod
from app.core.config import settings
from app.modelos import IndicadorValor
from app.servicios.indicadores import indicador_inpc, sincronizar_inpc

log = logging.getLogger("kitfin")


def sincronizacion_mensual() -> None:
    if not settings.banxico_token:
        log.info("INPC: sin token de Banxico, se omite la sincronización")
        return
    with dbmod.SessionLocal() as db:
        ind = indicador_inpc(db)
        ultimo = db.scalar(select(func.max(IndicadorValor.periodo)).where(IndicadorValor.indicador_id == ind.id, IndicadorValor.fuente == "BANXICO"))
        hoy = date.today()
        esperado = date(hoy.year, hoy.month - 1, 1) if hoy.month > 1 else date(hoy.year - 1, 12, 1)
        if ultimo and ultimo >= esperado:
            return
        sincronizar_inpc(db)


def recarga_anual() -> None:
    if not settings.banxico_token:
        return
    with dbmod.SessionLocal() as db:
        hoy = date.today()
        sincronizar_inpc(db, date(hoy.year - 1, 1, 1), hoy)


def iniciar_programador() -> BackgroundScheduler | None:
    if not settings.programador_activo:
        return None
    s = BackgroundScheduler(timezone="America/Mexico_City")
    s.add_job(sincronizacion_mensual, CronTrigger(day="8-15", hour=9, minute=0), id="inpc_mensual", replace_existing=True, max_instances=1, coalesce=True)
    s.add_job(recarga_anual, CronTrigger(month=1, day=15, hour=10, minute=0), id="inpc_anual", replace_existing=True, max_instances=1, coalesce=True)
    s.start()
    log.info("Programador iniciado: %s", [j.id for j in s.get_jobs()])
    return s
