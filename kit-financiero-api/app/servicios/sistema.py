"""Bitácora, notificaciones (BD + push PWA) y parámetros del sistema."""

import json
import logging
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.db import ahora
from app.modelos import Bitacora, Notificacion, ParametroSistema, SuscripcionPush, Usuario

log = logging.getLogger("kitfin")

PARAMETROS_DEFAULT = {
    "TOLERANCIA_CIERRE": ("5.00", "DIFERENCIA MÁXIMA PERMITIDA EN MXN (MÓDULOS 1 Y 4)"),
}


def registrar(db: Session, usuario: Usuario | None, accion: str, detalle: str = "", empresa_id=None, periodo_id=None, ip=None) -> None:
    db.add(Bitacora(usuario_id=usuario.id if usuario else None, accion=accion, detalle=(detalle or "")[:600], empresa_id=empresa_id, periodo_id=periodo_id, ip=ip))


def parametro(db: Session, clave: str) -> str:
    p = db.get(ParametroSistema, clave)
    return p.valor if p else PARAMETROS_DEFAULT[clave][0]


def tolerancia(db: Session) -> Decimal:
    return Decimal(parametro(db, "TOLERANCIA_CIERRE"))


def notificar(db: Session, usuario_ids, titulo: str, mensaje: str, url: str | None = None) -> None:
    ids = sorted(set(i for i in usuario_ids if i))
    for uid in ids:
        db.add(Notificacion(usuario_id=uid, titulo=titulo, mensaje=mensaje, url=url))
    if settings.vapid_privada and ids:
        _push(db, ids, titulo, mensaje, url)


def _push(db: Session, ids, titulo, mensaje, url) -> None:
    try:
        from pywebpush import WebPushException, webpush
    except ImportError:  # pragma: no cover
        return
    subs = db.scalars(select(SuscripcionPush).where(SuscripcionPush.usuario_id.in_(ids))).all()
    for s in subs:
        try:
            webpush(
                subscription_info={"endpoint": s.endpoint, "keys": {"p256dh": s.p256dh, "auth": s.auth}},
                data=json.dumps({"titulo": titulo, "mensaje": mensaje, "url": url}),
                vapid_private_key=settings.vapid_privada,
                vapid_claims={"sub": settings.vapid_correo},
            )
        except WebPushException as e:  # suscripción vencida
            if e.response is not None and e.response.status_code in (404, 410):
                db.delete(s)
        except Exception as e:  # pragma: no cover
            log.warning("push falló: %s", e)


def set_parametro(db: Session, usuario: Usuario, clave: str, valor: str) -> None:
    p = db.get(ParametroSistema, clave) or ParametroSistema(clave=clave, descripcion=PARAMETROS_DEFAULT.get(clave, ("", ""))[1])
    p.valor, p.actualizado_por, p.actualizado_en = valor, usuario.id, ahora()
    db.add(p)
