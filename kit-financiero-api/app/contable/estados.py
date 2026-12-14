"""Módulo 3: estados financieros a partir de las balanzas guardadas del ejercicio.

Columnas: Punto(mes) = saldo final del mes; Rango(desde, hasta) = movimiento neto (S.F. hasta - S.I. desde).
Los meses son 1-12. Los valores van en signo natural de cada cuenta.
"""

from dataclasses import dataclass, field
from decimal import Decimal

from app.contable.catalogo import CATALOGO_BASE, NOMBRES, clave16, naturaleza, naturaleza_clave, nivel_clave
from app.contable.numeros import CERO, r2


@dataclass(frozen=True)
class Punto:
    mes: int


@dataclass(frozen=True)
class Rango:
    desde: int
    hasta: int


@dataclass
class Ejercicio:
    """meses: {mes: {clave16_hoja: {'si','car','abo','sf'}}} solo con meses disponibles."""

    meses: dict[int, dict[str, dict]]
    hojas: list[str] = field(default_factory=list)

    def __post_init__(self):
        if not self.hojas:
            self.hojas = sorted({cl for d in self.meses.values() for cl in d})

    def mes(self, m: int) -> dict[str, dict]:
        if m not in self.meses:
            raise KeyError(f"No hay balanza guardada para el mes {m}")
        return self.meses[m]

    def saldo(self, m: int, cl: str, campo: str = "sf") -> Decimal:
        return (self.mes(m).get(cl) or {}).get(campo) or CERO

    def valor(self, cl: str, col) -> Decimal:
        if isinstance(col, Punto):
            return self.saldo(col.mes, cl, "sf")
        return r2(self.saldo(col.hasta, cl, "sf") - self.saldo(col.desde, cl, "si"))


def codigo_hoja(cl: str) -> str:
    return cl[8:12]


def suma_codigos(ej: Ejercicio, col, codigos) -> Decimal:
    return r2(sum((ej.valor(cl, col) for cl in ej.hojas if codigo_hoja(cl) in codigos), CERO))


def _es_resultado(cl: str) -> bool:
    return cl[0] in "4567"


def resultado(ej: Ejercicio, col) -> Decimal:
    t = CERO
    for cl in ej.hojas:
        if _es_resultado(cl):
            t += (1 if naturaleza_clave(cl) == "A" else -1) * ej.valor(cl, col)
    return r2(t)


def resultado_inicio(ej: Ejercicio, mes: int) -> Decimal:
    t = CERO
    for cl in ej.hojas:
        if _es_resultado(cl):
            t += (1 if naturaleza_clave(cl) == "A" else -1) * ej.saldo(mes, cl, "si")
    return r2(t)


def _cuentas_grupo(g: str) -> list[str]:
    return [c for c, _, _ in CATALOGO_BASE if len(c) == 4 and not c.endswith("00") and c[:2] + "00" == g]


def _sumar(a, b):
    return [r2(x + y) for x, y in zip(a, b)]


def _restar(a, b):
    return [r2(x - y) for x, y in zip(a, b)]


def _neg(a):
    return [r2(-x) for x in a]


def balance_general(ej: Ejercicio, cols: list, detalle: str, desc) -> dict:
    rows: list[dict] = []
    res_cols = [resultado(ej, c) for c in cols]

    def seccion(rubro: str, titulo: str):
        rows.append({"tipo": "titulo", "label": titulo})
        total = [CERO for _ in cols]
        grupos = [c for c, _, _ in CATALOGO_BASE if c[0] == rubro and c.endswith("00") and not c.endswith("000")]
        for g in grupos:
            nat_g = naturaleza(g)
            hojas_g = [cl for cl in ej.hojas if cl[4:8] == g]
            tot = [r2(sum(((1 if naturaleza_clave(cl) == nat_g else -1) * ej.valor(cl, c) for cl in hojas_g), CERO)) for c in cols]
            cap_ganado = g == "3200"
            if cap_ganado:
                tot = _sumar(tot, res_cols)
            if not hojas_g and not cap_ganado:
                continue
            if detalle == "GRUPO":
                rows.append({"tipo": "cuenta", "label": NOMBRES[g], "valores": tot})
            else:
                rows.append({"tipo": "grupo", "label": NOMBRES[g]})
                for c in _cuentas_grupo(g):
                    hojas_c = [cl for cl in hojas_g if codigo_hoja(cl) == c]
                    if not hojas_c:
                        continue
                    s = 1 if naturaleza(c) == nat_g else -1
                    vals = [r2(s * sum((ej.valor(cl, col) for cl in hojas_c), CERO)) for col in cols]
                    if all(v == 0 for v in vals):
                        continue
                    rows.append({"tipo": "cuenta", "label": desc(clave16(c)), "valores": vals})
                    if detalle == "SUBCUENTA":
                        for cl in hojas_c:
                            if nivel_clave(cl) == 4:
                                rows.append({"tipo": "subcuenta", "label": desc(cl), "valores": [r2(s * ej.valor(cl, col)) for col in cols]})
                if cap_ganado:
                    rows.append({"tipo": "cuenta", "label": "RESULTADO DEL EJERCICIO", "valores": res_cols})
                rows.append({"tipo": "total", "label": f"TOTAL {NOMBRES[g]}", "valores": tot})
            total = _sumar(total, tot)
        rows.append({"tipo": "gran-total", "label": f"TOTAL {titulo}", "valores": total})
        rows.append({"tipo": "espacio"})
        return total

    activo = seccion("1", "ACTIVO")
    pasivo = seccion("2", "PASIVO")
    capital = seccion("3", "CAPITAL CONTABLE")
    pc = _sumar(pasivo, capital)
    rows.append({"tipo": "gran-total", "label": "TOTAL PASIVO + CAPITAL CONTABLE", "valores": pc})
    return {
        "rows": rows,
        "totales": {
            "activo": activo,
            "pasivo": pasivo,
            "capital": capital,
            "resultado": res_cols,
            "diferencia": [r2(a - b) for a, b in zip(activo, pc)],
            "cuadra": all(abs(a - b) < Decimal("0.01") for a, b in zip(activo, pc)),
        },
    }


def estado_resultados(ej: Ejercicio, cols: list, detalle: str = "CUENTA") -> dict:
    s = lambda cods: [suma_codigos(ej, c, cods) for c in cols]  # noqa: E731
    rows: list[dict] = []

    def lineas(g):
        if detalle == "GRUPO":
            return
        for c in _cuentas_grupo(g):
            v = s([c])
            if any(x != 0 for x in v):
                rows.append({"tipo": "subcuenta", "label": NOMBRES[c], "valores": v})

    inv = [cl for cl in ej.hojas if codigo_hoja(cl) == "1104"]
    ventas = s(["4101"])
    dev_v = s(["5102", "5103"])
    ventas_netas = _restar(ventas, dev_v)
    inv_ini = [r2(sum((ej.saldo(c.desde, cl, "si") for cl in inv), CERO)) for c in cols]
    inv_fin = [r2(sum((ej.saldo(c.hasta, cl, "sf") for cl in inv), CERO)) for c in cols]
    compras = s(["5101"])
    g_compra = s(["5104"])
    dev_c = s(["4102", "4103"])
    cdv = _restar(_restar(_sumar(_sumar(inv_ini, compras), g_compra), dev_c), inv_fin)
    ub = _restar(ventas_netas, cdv)
    gv = s(_cuentas_grupo("6100"))
    ga = s(_cuentas_grupo("6200"))
    uo = _restar(_restar(ub, gv), ga)
    gf = s(_cuentas_grupo("6300"))
    pf = s(_cuentas_grupo("6400"))
    rif = _restar(gf, pf)
    og = s(_cuentas_grupo("6500"))
    op = s(_cuentas_grupo("6600"))
    otros = _restar(op, og)
    uai = _sumar(_restar(uo, rif), otros)

    rows.append({"tipo": "cuenta", "label": "VENTAS", "valores": ventas})
    rows.append({"tipo": "cuenta", "label": "(-) DEVOLUCIONES Y REBAJAS SOBRE VENTAS", "valores": _neg(dev_v)})
    rows.append({"tipo": "total", "label": "VENTAS NETAS", "valores": ventas_netas})
    rows.append({"tipo": "grupo", "label": "COSTO DE LO VENDIDO"})
    if detalle != "GRUPO":
        rows.append({"tipo": "subcuenta", "label": "INVENTARIO INICIAL", "valores": inv_ini})
        rows.append({"tipo": "subcuenta", "label": "(+) COMPRAS", "valores": compras})
        rows.append({"tipo": "subcuenta", "label": "(+) GASTOS DE COMPRA", "valores": g_compra})
        rows.append({"tipo": "subcuenta", "label": "(-) DEVOLUCIONES Y REBAJAS SOBRE COMPRAS", "valores": _neg(dev_c)})
        rows.append({"tipo": "subcuenta", "label": "(-) INVENTARIO FINAL", "valores": _neg(inv_fin)})
    rows.append({"tipo": "cuenta", "label": "COSTO DE LO VENDIDO", "valores": _neg(cdv)})
    rows.append({"tipo": "total", "label": "UTILIDAD BRUTA", "valores": ub})
    rows.append({"tipo": "grupo", "label": "GASTOS GENERALES"})
    rows.append({"tipo": "cuenta", "label": "GASTOS DE VENTA", "valores": _neg(gv)})
    lineas("6100")
    rows.append({"tipo": "cuenta", "label": "GASTOS DE ADMINISTRACIÓN", "valores": _neg(ga)})
    lineas("6200")
    rows.append({"tipo": "total", "label": "UTILIDAD DE OPERACIÓN", "valores": uo})
    rows.append({"tipo": "grupo", "label": "RESULTADO INTEGRAL DE FINANCIAMIENTO"})
    rows.append({"tipo": "cuenta", "label": "GASTOS FINANCIEROS", "valores": _neg(gf)})
    lineas("6300")
    rows.append({"tipo": "cuenta", "label": "PRODUCTOS FINANCIEROS", "valores": pf})
    lineas("6400")
    rows.append({"tipo": "cuenta", "label": "OTROS INGRESOS Y (GASTOS), NETO", "valores": otros})
    rows.append({"tipo": "gran-total", "label": "UTILIDAD (PÉRDIDA) ANTES DE IMPUESTOS A LA UTILIDAD", "valores": uai})
    return {"rows": rows, "totales": {"ventasNetas": ventas_netas, "cdv": cdv, "utilidadBruta": ub, "utilidadOperacion": uo, "utilidad": uai}}


def variaciones_capital(ej: Ejercicio, desde: int, hasta: int) -> dict:
    cap, util, perd = clave16("3101"), clave16("3201"), clave16("3202")

    def sumcod(m, campo, cod):
        return r2(sum((ej.saldo(m, cl, campo) for cl in ej.hojas if codigo_hoja(cl) == cod), CERO))

    cs_i, cs_f = sumcod(desde, "si", "3101"), sumcod(hasta, "sf", "3101")
    ua_i = r2(sumcod(desde, "si", "3201") - sumcod(desde, "si", "3202"))
    ua_f = r2(sumcod(hasta, "sf", "3201") - sumcod(hasta, "sf", "3202"))
    re_i = resultado_inicio(ej, desde)
    re_f = resultado(ej, Punto(hasta))
    _ = (cap, util, perd)

    def fila(label, a, b, c, tipo="cuenta"):
        return {"tipo": tipo, "label": label, "valores": [r2(a), r2(b), r2(c), r2(a + b + c)]}

    return {
        "rows": [
            fila("SALDO AL INICIO DEL PERIODO", cs_i, ua_i, re_i, "total"),
            fila("APORTACIONES (REEMBOLSOS) DE CAPITAL", cs_f - cs_i, CERO, CERO),
            fila("TRASPASO / MOVIMIENTOS DE UTILIDADES ACUMULADAS", CERO, ua_f - ua_i, CERO),
            fila("RESULTADO DEL PERIODO", CERO, CERO, re_f - re_i),
            fila("SALDO AL CIERRE DEL PERIODO", cs_f, ua_f, re_f, "gran-total"),
        ],
        "columnas": ["CAPITAL SOCIAL", "UTILIDADES ACUMULADAS", "RESULTADO DEL EJERCICIO", "TOTAL CAPITAL CONTABLE"],
    }


def flujo_efectivo(ej: Ejercicio, cols: list) -> dict:
    d = lambda cods: [suma_codigos(ej, c, cods) for c in cols]  # noqa: E731
    ni = [resultado(ej, c) for c in cols]
    op = [
        ("(AUMENTO) DISMINUCIÓN EN CLIENTES Y DOCUMENTOS POR COBRAR", _neg(d(["1103", "1105"]))),
        ("(AUMENTO) DISMINUCIÓN EN INVENTARIOS", _neg(d(["1104"]))),
        ("(AUMENTO) DISMINUCIÓN EN DEUDORES DIVERSOS", _neg(d(["1106"]))),
        ("(AUMENTO) DISMINUCIÓN EN IVA ACREDITABLE Y A FAVOR", _neg(d(["1107", "1108", "1109"]))),
        ("(AUMENTO) DISMINUCIÓN EN PAGOS ANTICIPADOS", _neg(d(["1301", "1302", "1303", "1304"]))),
        ("AUMENTO (DISMINUCIÓN) EN PROVEEDORES", d(["2102"])),
        ("AUMENTO (DISMINUCIÓN) EN ACREEDORES Y SUELDOS POR PAGAR", d(["2103", "2104"])),
        ("AUMENTO (DISMINUCIÓN) EN IMPUESTOS E IVA POR PAGAR", d(["2105", "2106", "2107", "2108"])),
        ("AUMENTO (DISMINUCIÓN) EN COBROS ANTICIPADOS", d(["2301", "2302"])),
    ]
    inv = [("ADQUISICIÓN DE ACTIVO FIJO", _neg(d(["1201", "1202", "1203", "1204", "1205", "1206"])))]
    fin = [
        ("DOCUMENTOS POR PAGAR", d(["2101"])),
        ("HIPOTECAS POR PAGAR", d(["2201"])),
        ("APORTACIONES DE CAPITAL SOCIAL", d(["3101"])),
        ("OTROS MOVIMIENTOS DE CAPITAL", _restar(d(["3201"]), d(["3202"]))),
    ]

    def total(lst):
        t = [CERO for _ in cols]
        for _, v in lst:
            t = _sumar(t, v)
        return t

    t_op = _sumar(ni, total(op))
    t_inv = total(inv)
    t_fin = total(fin)
    neto = _sumar(_sumar(t_op, t_inv), t_fin)
    efectivo = [cl for cl in ej.hojas if codigo_hoja(cl) in ("1101", "1102")]
    ef_ini = [r2(sum((ej.saldo(c.desde, cl, "si") for cl in efectivo), CERO)) for c in cols]
    ef_fin = [r2(sum((ej.saldo(c.hasta, cl, "sf") for cl in efectivo), CERO)) for c in cols]

    def filas(lst):
        return [{"tipo": "subcuenta", "label": label, "valores": v} for label, v in lst if any(x != 0 for x in v)]

    rows = [
        {"tipo": "grupo", "label": "ACTIVIDADES DE OPERACIÓN"},
        {"tipo": "cuenta", "label": "UTILIDAD (PÉRDIDA) DEL PERIODO", "valores": ni},
        *filas(op),
        {"tipo": "total", "label": "FLUJO NETO DE ACTIVIDADES DE OPERACIÓN", "valores": t_op},
        {"tipo": "grupo", "label": "ACTIVIDADES DE INVERSIÓN"},
        *filas(inv),
        {"tipo": "total", "label": "FLUJO NETO DE ACTIVIDADES DE INVERSIÓN", "valores": t_inv},
        {"tipo": "grupo", "label": "ACTIVIDADES DE FINANCIAMIENTO"},
        *filas(fin),
        {"tipo": "total", "label": "FLUJO NETO DE ACTIVIDADES DE FINANCIAMIENTO", "valores": t_fin},
        {"tipo": "espacio"},
        {"tipo": "gran-total", "label": "INCREMENTO (DISMINUCIÓN) NETO DE EFECTIVO", "valores": neto},
        {"tipo": "cuenta", "label": "EFECTIVO AL INICIO DEL PERIODO", "valores": ef_ini},
        {"tipo": "gran-total", "label": "EFECTIVO AL FINAL DEL PERIODO", "valores": ef_fin},
    ]
    diferencia = [r2(a + n - f) for a, n, f in zip(ef_ini, neto, ef_fin)]
    return {"rows": rows, "cuadra": all(abs(d) < Decimal("0.02") for d in diferencia), "diferencia": diferencia}
