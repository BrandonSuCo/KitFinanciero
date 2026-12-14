"""Generador de datos de DEMOSTRACIÓN.

Produce, de forma determinista por empresa, un ejercicio ENE-DIC con pólizas cuadradas. Solo se usa para:
  * sembrar el historial de balanzas de las empresas de ejemplo, y
  * generar archivos de balanza de ejemplo (con o sin incidencias) para probar el Módulo 1.
En producción las balanzas vienen de los archivos que cargan los usuarios.
"""

from decimal import Decimal

from app.contable.catalogo import clave16, naturaleza_clave
from app.contable.numeros import CERO, D, r2

K = {
    "CAJA": clave16("1101"),
    "BBVA": clave16("1102", 1),
    "BANORTE": clave16("1102", 2),
    "SANTANDER": clave16("1102", 3),
    "CLI1": clave16("1103", 1),
    "CLI2": clave16("1103", 2),
    "INV": clave16("1104"),
    "DEUD": clave16("1106"),
    "IVA_ACR": clave16("1107"),
    "TERRENO": clave16("1201"),
    "MOB": clave16("1202"),
    "TRANSP": clave16("1203"),
    "COMPUTO": clave16("1206"),
    "SEG_ANT": clave16("1304"),
    "PROV": clave16("2102"),
    "ACRE": clave16("2103"),
    "IMP": clave16("2105"),
    "IVA_TRAS": clave16("2107"),
    "HIPO": clave16("2201"),
    "CAPITAL": clave16("3101"),
    "UTIL": clave16("3201"),
    "VENTAS": clave16("4101"),
    "DEVCMP": clave16("4102"),
    "COMPRAS": clave16("5101"),
    "DEVVTA": clave16("5102"),
    "GCOMPRA": clave16("5104"),
    "SUEL_V": clave16("6101"),
    "ENER_V": clave16("6102"),
    "SUEL_A": clave16("6201"),
    "ENER_A": clave16("6202"),
    "PAPEL_A": clave16("6203"),
    "SEGUROS_A": clave16("6204"),
    "INT_CARGO": clave16("6301"),
    "COMIS": clave16("6302"),
    "INT_FAVOR": clave16("6401"),
}

DESCRIPCION_CUENTA_NUEVA = "SANTANDER CTA. 8910"

VARIACION = [Decimal(x) for x in ("0.92", "0.95", "1.03", "0.98", "1.05", "1.08", "1.00", "1.02", "1.06", "1.10", "1.12", "1.25")]


def _hash(s: str) -> int:
    h = 2166136261
    for ch in s:
        h ^= ord(ch)
        h = (h * 16777619) & 0xFFFFFFFF
    return h


def _ruido(seed: str, m: int) -> Decimal:
    return Decimal(_hash(f"{seed}:{m}") % 600) / Decimal(10000) - Decimal("0.03")


_cache: dict[tuple, dict] = {}


def simular_ejercicio(semilla: str, escala, cuenta_nueva: bool = False) -> dict:
    """Regresa {'apertura': {clave: saldo}, 'meses': [ {clave: {si,car,abo,sf}} x12 ]} (índice 0 = enero)."""
    llave = (semilla, str(escala), cuenta_nueva)
    if llave in _cache:
        return _cache[llave]
    k = D(escala or 1)
    S0 = r2(Decimal(1_000_000) * k)
    ap: dict[str, Decimal] = {}
    for nombre, v in [
        ("CAJA", 15000), ("BBVA", 850000), ("BANORTE", 320000), ("CLI1", 600000), ("CLI2", 380000), ("INV", 1200000),
        ("DEUD", 45000), ("TERRENO", 2500000), ("MOB", 480000), ("TRANSP", 750000), ("COMPUTO", 210000),
        ("SEG_ANT", 72000), ("PROV", 780000), ("ACRE", 95000), ("IMP", 60000), ("HIPO", 1800000), ("CAPITAL", 2000000),
    ]:
        ap[K[nombre]] = r2(D(v) * k)
    deudor = sum((v for cl, v in ap.items() if naturaleza_clave(cl) == "D"), CERO)
    acreedor = sum((v for cl, v in ap.items() if naturaleza_clave(cl) == "A"), CERO)
    ap[K["UTIL"]] = r2(deudor - acreedor)

    meses: list[dict] = []
    prev = dict(ap)
    ret_pendiente = ap[K["IMP"]]
    compra_activo = CERO

    for m in range(12):
        S = r2(S0 * VARIACION[m] * (1 + _ruido(semilla, m)))
        mov: dict[str, list[Decimal]] = {}

        def post(lineas):
            d = h = CERO
            for nombre, debe, haber in lineas:
                cl = K[nombre]
                x = mov.setdefault(cl, [CERO, CERO])
                x[0] = r2(x[0] + debe)
                x[1] = r2(x[1] + haber)
                d, h = r2(d + debe), r2(h + haber)
            assert d == h, f"póliza descuadrada {d} != {h}"

        vta = S
        iva_v = r2(vta * D("0.16"))
        tot_v = r2(vta + iva_v)
        v1 = r2(tot_v * D("0.6"))
        post([("CLI1", v1, CERO), ("CLI2", r2(tot_v - v1), CERO), ("VENTAS", CERO, vta), ("IVA_TRAS", CERO, iva_v)])
        cob = r2(tot_v * D("0.9"))
        cob_b = r2(cob * D("0.7"))
        cob1 = r2(cob * D("0.6"))
        post([("BBVA", cob_b, CERO), ("BANORTE", r2(cob - cob_b), CERO), ("CLI1", CERO, cob1), ("CLI2", CERO, r2(cob - cob1))])
        cmp_ = r2(S * D("0.55"))
        iva_c = r2(cmp_ * D("0.16"))
        post([("COMPRAS", cmp_, CERO), ("IVA_ACR", iva_c, CERO), ("PROV", CERO, r2(cmp_ + iva_c))])
        pp = r2(S * D("0.6"))
        post([("PROV", pp, CERO), ("BBVA", CERO, pp)])
        gc = r2(S * D("0.02"))
        iva_gc = r2(gc * D("0.16"))
        post([("GCOMPRA", gc, CERO), ("IVA_ACR", iva_gc, CERO), ("BBVA", CERO, r2(gc + iva_gc))])
        dv = r2(S * D("0.01"))
        iva_dv = r2(dv * D("0.16"))
        post([("DEVVTA", dv, CERO), ("IVA_TRAS", iva_dv, CERO), ("CLI1", CERO, r2(dv + iva_dv))])
        dc = r2(S * D("0.008"))
        iva_dc = r2(dc * D("0.16"))
        post([("PROV", r2(dc + iva_dc), CERO), ("DEVCMP", CERO, dc), ("IVA_ACR", CERO, iva_dc)])
        sv = r2(S * D("0.08"))
        sa = r2(S * D("0.06"))
        ret = r2((sv + sa) * D("0.12"))
        post([("SUEL_V", sv, CERO), ("SUEL_A", sa, CERO), ("BANORTE", CERO, r2(sv + sa - ret)), ("IMP", CERO, ret)])
        ev = r2(S * D("0.006"))
        ea = r2(S * D("0.004"))
        iva_e = r2((ev + ea) * D("0.16"))
        post([("ENER_V", ev, CERO), ("ENER_A", ea, CERO), ("IVA_ACR", iva_e, CERO), ("BBVA", CERO, r2(ev + ea + iva_e))])
        pa = r2(S * D("0.003"))
        iva_p = r2(pa * D("0.16"))
        post([("PAPEL_A", pa, CERO), ("IVA_ACR", iva_p, CERO), ("CAJA", CERO, r2(pa + iva_p))])
        sg = r2(S0 * D("0.005"))
        post([("SEGUROS_A", sg, CERO), ("SEG_ANT", CERO, sg)])
        int_h = r2(S0 * D("0.004"))
        cap_h = r2(S0 * D("0.01"))
        post([("INT_CARGO", int_h, CERO), ("HIPO", cap_h, CERO), ("BBVA", CERO, r2(int_h + cap_h))])
        com = r2(S * D("0.001"))
        post([("COMIS", com, CERO), ("BANORTE", CERO, com)])
        inf = r2(S * D("0.002"))
        post([("BBVA", inf, CERO), ("INT_FAVOR", CERO, inf)])
        post([("IMP", ret_pendiente, CERO), ("BBVA", CERO, ret_pendiente)])
        ret_pendiente = ret
        rc = r2(S0 * D("0.004"))
        post([("CAJA", rc, CERO), ("BANORTE", CERO, rc)])
        pd = r2(S0 * D("0.005"))
        rd = r2(S0 * D("0.004"))
        post([("DEUD", pd, CERO), ("BBVA", CERO, pd)])
        post([("BBVA", rd, CERO), ("DEUD", CERO, rd)])
        if m == 4:
            compra_activo = r2(S0 * D("0.04"))
            iva_af = r2(compra_activo * D("0.16"))
            post([("COMPUTO", compra_activo, CERO), ("IVA_ACR", iva_af, CERO), ("ACRE", CERO, r2(compra_activo + iva_af))])
        if m == 5:
            tot = r2(compra_activo * D("1.16"))
            post([("ACRE", tot, CERO), ("BBVA", CERO, tot)])
        if cuenta_nueva and m == 9:
            tr = r2(Decimal(150000) * k)
            post([("SANTANDER", tr, CERO), ("BBVA", CERO, tr)])

        datos = {}
        for cl in sorted(set(prev) | set(mov)):
            si = prev.get(cl, CERO)
            car, abo = mov.get(cl, [CERO, CERO])
            sf = r2(si + car - abo) if naturaleza_clave(cl) == "D" else r2(si - car + abo)
            datos[cl] = {"si": si, "car": car, "abo": abo, "sf": sf}
            prev[cl] = sf
        meses.append(datos)

    res = {"apertura": ap, "meses": meses}
    _cache[llave] = res
    return res


def hojas_mes(semilla: str, escala, cuenta_nueva: bool, mes: int) -> dict[str, dict]:
    """Saldos de cuentas de detalle del mes (1-12), omitiendo cuentas sin saldo ni movimiento."""
    datos = simular_ejercicio(semilla, escala, cuenta_nueva)["meses"][mes - 1]
    return {cl: dict(v) for cl, v in datos.items() if any(v[c] != 0 for c in ("si", "car", "abo", "sf"))}


def hojas_archivo_ejemplo(semilla: str, escala, cuenta_nueva: bool, mes: int, variante: str) -> dict[str, dict]:
    """Variantes del archivo de ejemplo:
    INCIDENCIAS: falta un abono + error de cuadre de $1,250 + diferencia tolerada de $3.50
    CORREGIDA:   solo la diferencia tolerada
    LIMPIO:      sin incidencias
    """
    hojas = hojas_mes(semilla, escala, cuenta_nueva, mes)
    if variante == "INCIDENCIAS":
        if K["DEUD"] in hojas:
            hojas[K["DEUD"]]["abo"] = None
        if K["CLI1"] in hojas:
            hojas[K["CLI1"]]["sf"] = r2(hojas[K["CLI1"]]["sf"] + 1250)
    if variante in ("INCIDENCIAS", "CORREGIDA") and K["ENER_A"] in hojas:
        hojas[K["ENER_A"]]["sf"] = r2(hojas[K["ENER_A"]]["sf"] + D("3.50"))
    return hojas
