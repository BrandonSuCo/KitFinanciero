from fastapi import APIRouter, Depends
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import get_db
from app.core.errores import ErrorNegocio
from app.core.seguridad import usuario_actual
from app.esquemas import PushIn
from app.modelos import Notificacion, SuscripcionPush, Usuario

router = APIRouter(tags=["Notificaciones y PWA"])


@router.get("/notificaciones")
def listar(solo_no_leidas: bool = False, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    q = select(Notificacion).where(Notificacion.usuario_id == u.id)
    if solo_no_leidas:
        q = q.where(Notificacion.leida.is_(False))
    notis = db.scalars(q.order_by(Notificacion.creada_en.desc()).limit(50)).all()
    no_leidas = db.scalars(select(Notificacion.id).where(Notificacion.usuario_id == u.id, Notificacion.leida.is_(False))).all()
    return {"noLeidas": len(no_leidas), "notificaciones": [{"id": n.id, "titulo": n.titulo, "mensaje": n.mensaje, "url": n.url, "leida": n.leida, "creadaEn": n.creada_en} for n in notis]}


@router.patch("/notificaciones/{nid}/leida", status_code=204)
def leida(nid: int, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    n = db.get(Notificacion, nid)
    if not n or n.usuario_id != u.id:
        raise ErrorNegocio(404, "NOTIFICACIÓN NO ENCONTRADA")
    n.leida = True
    db.commit()


@router.post("/notificaciones/leer-todas", status_code=204)
def leer_todas(u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    db.execute(update(Notificacion).where(Notificacion.usuario_id == u.id).values(leida=True))
    db.commit()


@router.get("/push/vapid-public-key")
def vapid():
    return {"clave": settings.vapid_publica or None}


@router.post("/push/suscripciones", status_code=201)
def suscribir(datos: PushIn, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    s = db.scalar(select(SuscripcionPush).where(SuscripcionPush.endpoint == datos.endpoint)) or SuscripcionPush(endpoint=datos.endpoint)
    s.usuario_id, s.p256dh, s.auth = u.id, datos.keys.get("p256dh", ""), datos.keys.get("auth", "")
    db.add(s)
    db.commit()
    return {"ok": True}


@router.delete("/push/suscripciones", status_code=204)
def desuscribir(endpoint: str, u: Usuario = Depends(usuario_actual), db: Session = Depends(get_db)):
    s = db.scalar(select(SuscripcionPush).where(SuscripcionPush.endpoint == endpoint, SuscripcionPush.usuario_id == u.id))
    if s:
        db.delete(s)
        db.commit()
