"""Cliente del Sistema de Información Económica (SIE) de Banxico.

Serie del INPC general: SP1 (base 2a. quincena de julio 2018 = 100).
Endpoint: GET {url}/series/{serie}/datos/{AAAA-MM-DD}/{AAAA-MM-DD}  con header Bmx-Token.
El token se obtiene gratis en el portal de Banxico (SIE API) y va en la variable BANXICO_TOKEN.
"""

from datetime import date, datetime
from decimal import Decimal, InvalidOperation

import httpx

from app.core.config import settings


class ErrorBanxico(Exception):
    pass


def _parsear(datos: list[dict]) -> list[tuple[date, Decimal]]:
    salida = []
    for d in datos:
        txt = str(d.get("dato", "")).replace(",", "").strip()
        if not txt or txt.upper() in ("N/E", "NE"):
            continue
        try:
            valor = Decimal(txt)
        except InvalidOperation:
            continue
        f = datetime.strptime(d["fecha"], "%d/%m/%Y").date()
        salida.append((date(f.year, f.month, 1), valor))
    return salida


def obtener_serie(serie: str, desde: date, hasta: date, cliente: httpx.Client | None = None) -> list[tuple[date, Decimal]]:
    if not settings.banxico_token:
        raise ErrorBanxico("NO HAY TOKEN DE BANXICO CONFIGURADO (BANXICO_TOKEN)")
    url = f"{settings.banxico_url}/series/{serie}/datos/{desde:%Y-%m-%d}/{hasta:%Y-%m-%d}"
    propio = cliente is None
    cliente = cliente or httpx.Client(timeout=20)
    try:
        r = cliente.get(url, headers={"Bmx-Token": settings.banxico_token, "Accept": "application/json"})
        if r.status_code != 200:
            raise ErrorBanxico(f"BANXICO RESPONDIÓ {r.status_code}: {r.text[:200]}")
        series = r.json().get("bmx", {}).get("series", [])
        return _parsear(series[0].get("datos", []) if series else [])
    except httpx.HTTPError as e:
        raise ErrorBanxico(f"NO SE PUDO CONECTAR CON BANXICO: {e}") from e
    finally:
        if propio:
            cliente.close()
