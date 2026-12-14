"""Procesos en segundo plano con seguimiento en la tabla `trabajo`.

Se ejecutan con BackgroundTasks de FastAPI (suficiente para la carga actual). Para mayor volumen se puede
sustituir por Celery/RQ manteniendo la misma interfaz: `lanzar(...)` + `GET /trabajos/{id}`.
"""

import logging
import uuid

from fastapi import BackgroundTasks
from sqlalchemy.orm import Session

from app.core import db as dbmod
from app.core.db import ahora
from app.core.errores import ErrorNegocio
from app.modelos import Trabajo, Usuario

log = logging.getLogger("kitfin")


def lanzar(db: Session, bg: BackgroundTasks, u: Usuario, tipo: str, fn, *args) -> Trabajo:
    t = Trabajo(id=str(uuid.uuid4()), tipo=tipo, estado="PENDIENTE", progreso=0, creado_por=u.id)
    db.add(t)
    db.commit()
    bg.add_task(_correr, t.id, u.id, fn, args)
    return t


def _correr(trabajo_id: str, usuario_id: int, fn, args) -> None:
    with dbmod.SessionLocal() as db:
        t = db.get(Trabajo, trabajo_id)
        t.estado, t.progreso = "PROCESANDO", 20
        db.commit()
        try:
            resultado = fn(db, db.get(Usuario, usuario_id), *args)
            t = db.get(Trabajo, trabajo_id)
            t.estado, t.progreso, t.resultado, t.mensaje, t.terminado_en = "LISTO", 100, resultado, "TERMINADO", ahora()
            db.commit()
        except Exception as e:  # noqa: BLE001
            db.rollback()
            msg = f"{e.titulo}: {e.detalle}" if isinstance(e, ErrorNegocio) else str(e)
            if not isinstance(e, ErrorNegocio):
                log.exception("Trabajo %s falló", trabajo_id)
            t = db.get(Trabajo, trabajo_id)
            t.estado, t.mensaje, t.terminado_en = "ERROR", msg[:300], ahora()
            db.commit()


def trabajo_dict(t: Trabajo) -> dict:
    return {"id": t.id, "tipo": t.tipo, "estado": t.estado, "progreso": t.progreso, "mensaje": t.mensaje, "resultado": t.resultado, "creadoEn": t.creado_en, "terminadoEn": t.terminado_en}
