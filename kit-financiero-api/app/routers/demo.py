"""Reinicio de los datos de demostración (solo con DEMO=true), para presentar el sistema desde cero."""

import threading
import time

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import semilla
from app.core import db as dbmod
from app.core.config import settings
from app.core.db import get_db
from app.core.errores import ErrorNegocio, conflicto, prohibido
from app.core.seguridad import usuario_actual
from app.modelos import Usuario
from app.servicios import sistema

router = APIRouter(tags=["Demostración"])
_candado = threading.Lock()


@router.post("/demo/reiniciar", summary="(Solo DEMO) Borra los cambios y restaura las empresas de demostración")
def reiniciar_demo(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    if not settings.demo:
        raise ErrorNegocio(404, "NO DISPONIBLE", "EL REINICIO SOLO EXISTE EN MODO DEMOSTRACIÓN.")
    if u.tipo != "INTERNO":
        raise prohibido("SOLO EL PERSONAL DEL DESPACHO PUEDE REINICIAR LA DEMOSTRACIÓN.")
    if not _candado.acquire(blocking=False):
        raise conflicto("YA SE ESTÁ REINICIANDO LA DEMOSTRACIÓN", "ESPERE UNOS SEGUNDOS.")
    usuario, nombre = u.usuario, u.nombre
    # Libera los bloqueos de la sesión de esta petición antes del TRUNCATE.
    db.rollback()
    db.close()
    inicio = time.perf_counter()
    try:
        with dbmod.SessionLocal() as s:
            semilla.reiniciar_demo(s)
            quien = s.scalar(select(Usuario).where(Usuario.usuario == usuario))
            sistema.registrar(s, quien, "DEMOSTRACIÓN REINICIADA", f"DATOS DE DEMOSTRACIÓN RESTAURADOS POR {nombre}")
            s.commit()
    finally:
        _candado.release()
    return {"mensaje": "DEMOSTRACIÓN REINICIADA", "segundos": round(time.perf_counter() - inicio, 1)}
