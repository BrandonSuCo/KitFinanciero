"""Módulo 1: construcción jerárquica de la balanza y las validaciones del diagrama.

V0 Completitud (S.I., C, A, S.F.)          — corrección "faltan datos"
V1 ¿Las claves existen en el catálogo?     — se resuelve creando la clave (solo descripción)
V2 Jerarquía: subcuentas = cuenta = grupo = rubro (contra los mayores reportados en el archivo)
V3 Saldos: S.I. + C - A = S.F. (deudoras) / S.I. - C + A = S.F. (acreedoras), tolerancia de cierre
V4 Periodos: S.I. del mes = S.F. del mes anterior
V5 Regla de edición: solo concepto de subcuentas analíticas de activo (rubro 1)
"""

from collections.abc import Callable
from decimal import Decimal

from app.contable.catalogo import naturaleza_clave, nivel_clave, padre_clave
from app.contable.numeros import CERO, r2

CAMPOS = ("si", "car", "abo", "sf")
ETIQUETAS = {"si": "S.I. SALDO INICIAL", "car": "C CARGOS", "abo": "A ABONOS", "sf": "S.F. SALDO FINAL"}


def _falta(x) -> bool:
    return x is None


def construir_filas(filas_archivo: dict[str, dict], descripcion: Callable[[str], str]) -> list[dict]:
    """filas_archivo: {clave16: {si, car, abo, sf, desc?}} tal como vienen del archivo (pueden incluir mayores).

    Las hojas son las claves sin hijos en el archivo. Los mayores se recalculan desde sus hijos (con signo según
    naturaleza) y, si venían en el archivo, se conserva el valor reportado para compararlo (V2).
    """
    nodos: dict[str, dict] = {}
    for cl, v in filas_archivo.items():
        nodos[cl] = {"clave": cl, "reportado": v}
        p = padre_clave(cl)
        while p:
            nodos.setdefault(p, {"clave": p, "reportado": None})
            p = padre_clave(p)
    hijos: dict[str, list[str]] = {cl: [] for cl in nodos}
    for cl in nodos:
        p = padre_clave(cl)
        if p:
            hijos[p].append(cl)

    calc: dict[str, dict] = {}

    def valor(cl: str) -> dict:
        if cl in calc:
            return calc[cl]
        n = nodos[cl]
        if not hijos[cl]:
            rep = n["reportado"] or {}
            res = {c: rep.get(c) for c in CAMPOS}
            res["completo"] = all(not _falta(res[c]) for c in CAMPOS)
        else:
            nat = naturaleza_clave(cl)
            res = {c: CERO for c in CAMPOS}
            completo = True
            for h in hijos[cl]:
                vh = valor(h)
                completo = completo and vh["completo"]
                signo = 1 if naturaleza_clave(h) == nat else -1
                for c in CAMPOS:
                    x = vh.get("sfReportado" if c == "sf" and vh.get("sfReportado") is not None else c)
                    if x is None:
                        continue
                    res[c] = r2(res[c] + (x if c in ("car", "abo") else signo * x))
            res["completo"] = completo
            rep = n["reportado"]
            res["sfReportado"] = rep.get("sf") if rep else None
        calc[cl] = res
        return res

    filas = []
    for cl in sorted(nodos):
        v = valor(cl)
        hoja = not hijos[cl]
        rep = nodos[cl]["reportado"]
        fila = {
            "clave": cl,
            "nivel": nivel_clave(cl),
            "hoja": hoja,
            "rubro": cl[0],
            "nat": naturaleza_clave(cl),
            "desc": descripcion(cl) or (rep or {}).get("desc") or "CUENTA SIN CATÁLOGO",
            "descArchivo": (rep or {}).get("desc"),
            "si": v["si"],
            "car": v["car"],
            "abo": v["abo"],
            "sf": v["sf"],
            "completo": v["completo"],
            "reportadoEnArchivo": rep is not None,
        }
        if not hoja:
            fila["sfCalculado"] = v["sf"]
            if v.get("sfReportado") is not None:
                fila["sf"] = v["sfReportado"]
        filas.append(fila)
    return filas


def validar(
    filas: list[dict],
    existe: Callable[[str], bool],
    saldo_anterior: Callable[[str], Decimal] | None,
    tol: Decimal,
) -> dict:
    hojas = [f for f in filas if f["hoja"]]
    por_fila: dict[str, dict] = {}
    orden = {"ERROR": 3, "FALTA": 3, "NUEVA": 2, "TOLERADO": 1}

    def marca(cl, tipo, msg):
        if cl not in por_fila or orden[tipo] > orden[por_fila[cl]["tipo"]]:
            por_fila[cl] = {"tipo": tipo, "msg": msg}

    # V0
    v0 = []
    for f in hojas:
        campos = [ETIQUETAS[c] for c in CAMPOS if _falta(f[c])]
        if campos:
            v0.append({"clave": f["clave"], "desc": f["desc"], "campos": campos})
            marca(f["clave"], "FALTA", f"FALTA CAPTURAR: {', '.join(campos)}")

    # V1
    v1 = [{"clave": f["clave"], "desc": f["desc"], "nat": f["nat"]} for f in hojas if not existe(f["clave"])]
    for f in v1:
        marca(f["clave"], "NUEVA", "CLAVE INEXISTENTE EN CATÁLOGO")

    # V2 (solo mayores reportados en el archivo)
    v2 = {"revisadas": 0, "calculadas": 0, "errores": [], "tolerados": []}
    for f in filas:
        if f["hoja"]:
            continue
        if not f["reportadoEnArchivo"] or not f["completo"]:
            v2["calculadas"] += 1
            continue
        v2["revisadas"] += 1
        dif = r2(f["sf"] - f["sfCalculado"])
        item = {"clave": f["clave"], "desc": f["desc"], "dif": dif, "suma": f["sfCalculado"], "sf": f["sf"]}
        if abs(dif) > tol:
            v2["errores"].append(item)
            marca(f["clave"], "ERROR", f"EL MAYOR NO EMPATA CON SUS SUBCUENTAS ({dif})")
        elif dif != 0:
            v2["tolerados"].append(item)

    # V3
    v3 = {"revisadas": 0, "errores": [], "tolerados": []}
    for f in hojas:
        if any(_falta(f[c]) for c in CAMPOS):
            continue
        calc = r2(f["si"] + f["car"] - f["abo"]) if f["nat"] == "D" else r2(f["si"] - f["car"] + f["abo"])
        dif = r2(f["sf"] - calc)
        v3["revisadas"] += 1
        item = {"clave": f["clave"], "desc": f["desc"], "sf": f["sf"], "calc": calc, "dif": dif}
        if abs(dif) > tol:
            v3["errores"].append(item)
            marca(f["clave"], "ERROR", f"NO CUADRA: DIFERENCIA {dif}")
        elif dif != 0:
            v3["tolerados"].append(item)
            marca(f["clave"], "TOLERADO", f"DIFERENCIA TOLERADA {dif}")

    # V4
    v4 = {"comparadas": [], "errores": [], "tolerados": [], "sinAnterior": saldo_anterior is None}
    if saldo_anterior is not None:
        for f in hojas:
            if _falta(f["si"]):
                continue
            ant = saldo_anterior(f["clave"])
            dif = r2(f["si"] - ant)
            item = {"clave": f["clave"], "desc": f["desc"], "si": f["si"], "anterior": ant, "dif": dif}
            v4["comparadas"].append(item)
            if abs(dif) > tol:
                v4["errores"].append(item)
                marca(f["clave"], "ERROR", f"S.I. DISTINTO AL S.F. ANTERIOR ({dif})")
            elif dif != 0:
                v4["tolerados"].append(item)

    # V5
    v5 = {"permitidas": len(filas), "prohibidas": 0, "soloLectura": 0}

    sum_d = r2(sum((f["sf"] or CERO for f in hojas if f["nat"] == "D"), CERO))
    sum_a = r2(sum((f["sf"] or CERO for f in hojas if f["nat"] == "A"), CERO))
    bloqueante = bool(v0 or v1 or v2["errores"] or v3["errores"] or v4["errores"])
    return {
        "v0": v0,
        "v1": v1,
        "v2": v2,
        "v3": v3,
        "v4": v4,
        "v5": v5,
        "porFila": por_fila,
        "sumas": {"deudoras": sum_d, "acreedoras": sum_a, "dif": r2(sum_d - sum_a)},
        "bloqueante": bloqueante,
        "tolerancia": tol,
    }


def regla_edicion(fila: dict) -> dict:
    """Todos los conceptos son editables (rubros, grupos, cuentas y subcuentas); los importes no."""
    return {"editable": True, "motivo": "EDITABLE: SOLO EL CONCEPTO (LOS IMPORTES SE CORRIGEN EN EL ARCHIVO)"}


def editable_por_clave(clave: str) -> bool:  # noqa: ARG001 - se conserva la firma para los consumidores
    return True
