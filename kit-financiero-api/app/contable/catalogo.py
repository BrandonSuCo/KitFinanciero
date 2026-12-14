"""Catálogo general de cuentas (imagen proporcionada) y reglas de la clave digital de 16 dígitos.

N1 RUBRO (4 díg + 12 ceros) → N2 GRUPO (+4 + 8 ceros) → N3 CUENTA (+4 + 4 ceros) → N4 SUBCUENTA (16 díg).
"""

CATALOGO_BASE: list[tuple[str, str, str | None]] = [
    ("1000", "ACTIVO", None),
    ("1100", "ACTIVO CIRCULANTE", None),
    ("1101", "CAJA", None),
    ("1102", "BANCOS", None),
    ("1103", "CLIENTES", None),
    ("1104", "MERCANCÍAS / INVENTARIOS", None),
    ("1105", "DOCUMENTOS POR COBRAR", None),
    ("1106", "DEUDORES DIVERSOS", None),
    ("1107", "IVA ACREDITABLE PAGADO", None),
    ("1108", "IVA POR ACREDITAR", None),
    ("1109", "IVA A FAVOR", None),
    ("1200", "ACTIVO FIJO", None),
    ("1201", "TERRENO", None),
    ("1202", "MOBILIARIO Y EQUIPO", None),
    ("1203", "EQUIPO DE TRANSPORTE", None),
    ("1204", "EDIFICIO", None),
    ("1205", "DEPÓSITOS EN GARANTÍA", None),
    ("1206", "EQUIPO DE CÓMPUTO", None),
    ("1300", "ACTIVO DIFERIDO", None),
    ("1301", "GASTOS DE INSTALACIÓN", None),
    ("1302", "PAPELERÍA Y ÚTILES DE OFICINA", None),
    ("1303", "RENTAS PAGADAS POR ADELANTADO", "EN LA IMAGEN ORIGINAL APARECÍA CON LA CLAVE 1302 (DUPLICADA). SE RENUMERÓ A 1303."),
    ("1304", "SEGUROS PAGADOS POR ADELANTADO", "EN LA IMAGEN ORIGINAL APARECÍA CON LA CLAVE 1303. SE RECORRIÓ A 1304."),
    ("2000", "PASIVO", None),
    ("2100", "PASIVO CIRCULANTE", None),
    ("2101", "DOCUMENTOS POR PAGAR", None),
    ("2102", "PROVEEDORES", None),
    ("2103", "ACREEDORES DIVERSOS", None),
    ("2104", "SUELDOS POR PAGAR", None),
    ("2105", "IMPUESTOS POR PAGAR", None),
    ("2106", "IVA POR PAGAR", None),
    ("2107", "IVA TRASLADADO COBRADO", None),
    ("2108", "IVA POR TRASLADAR", None),
    ("2200", "PASIVO FIJO", None),
    ("2201", "HIPOTECAS POR PAGAR", None),
    ("2300", "PASIVO DIFERIDO", None),
    ("2301", "RENTAS COBRADAS POR ANTICIPADO", None),
    ("2302", "INTERESES COBRADOS POR ANTICIPADO", None),
    ("3000", "CAPITAL CONTABLE", None),
    ("3100", "CAPITAL CONTRIBUIDO", None),
    ("3101", "CAPITAL SOCIAL", None),
    ("3200", "CAPITAL GANADO", None),
    ("3201", "UTILIDADES DEL EJERCICIO", None),
    ("3202", "PÉRDIDAS DEL EJERCICIO", None),
    ("4000", "CUENTAS DE INGRESO", None),
    ("4100", "CUENTAS DE RESULTADOS ACREEDORAS", None),
    ("4101", "VENTAS", None),
    ("4102", "DEVOLUCIONES SOBRE COMPRAS", None),
    ("4103", "REBAJAS SOBRE COMPRAS", None),
    ("5000", "CUENTAS DE COSTOS", None),
    ("5100", "CUENTAS DE RESULTADOS DEUDORAS", None),
    ("5101", "COMPRAS", None),
    ("5102", "DEVOLUCIONES SOBRE VENTAS", None),
    ("5103", "REBAJAS SOBRE VENTAS", None),
    ("5104", "GASTOS DE COMPRA", None),
    ("6000", "GASTOS DE OPERACIÓN", None),
    ("6100", "GASTOS DE VENTA", None),
    ("6101", "SUELDOS Y SALARIOS", None),
    ("6102", "ENERGÍA ELÉCTRICA", None),
    ("6103", "PAPELERÍA Y ARTÍCULOS DE OFICINA", None),
    ("6104", "SEGUROS Y FIANZAS", None),
    ("6200", "GASTOS DE ADMINISTRACIÓN", None),
    ("6201", "SUELDOS Y SALARIOS", None),
    ("6202", "ENERGÍA ELÉCTRICA", None),
    ("6203", "PAPELERÍA Y ARTÍCULOS DE OFICINA", None),
    ("6204", "SEGUROS Y FIANZAS", None),
    ("6300", "GASTOS FINANCIEROS", None),
    ("6301", "INTERESES A CARGO", None),
    ("6302", "COMISIONES BANCARIAS", None),
    ("6400", "PRODUCTOS FINANCIEROS", None),
    ("6401", "INTERESES A FAVOR", None),
    ("6402", "UTILIDAD CAMBIARIA", None),
    ("6500", "OTROS GASTOS", None),
    ("6501", "PÉRDIDA EN VENTA DE MOBILIARIO", None),
    ("6502", "PÉRDIDA EN VENTA DE ACCIONES", None),
    ("6600", "OTROS PRODUCTOS", None),
    ("6601", "COMISIONES COBRADAS", None),
    ("6602", "GANANCIA EN VENTA Y/O BAJA DE MAQUINARIA Y EQUIPO", None),
    ("7000", "CUENTAS PUENTE", None),
    ("7001", "PÉRDIDAS Y GANANCIAS", None),
]

NOMBRES = {c: n for c, n, _ in CATALOGO_BASE}

# Subcuentas analíticas (N4) que se crean por defecto en cada empresa.
SUBCUENTAS_DEFAULT = [
    ("1102", 1, "BBVA MÉXICO CTA. 0123"),
    ("1102", 2, "BANORTE CTA. 4567"),
    ("1103", 1, "GRUPO COMERCIAL OMEGA"),
    ("1103", 2, "DISTRIBUIDORA DEL CENTRO"),
]


def nivel_codigo(c: str) -> int:
    if c.endswith("000"):
        return 1
    if c.endswith("00"):
        return 2
    return 3


def naturaleza(codigo: str) -> str:
    """D = deudora, A = acreedora (por código de 4 dígitos)."""
    if codigo == "3202":
        return "D"
    r = codigo[0]
    if r in "157":
        return "D"
    if r in "234":
        return "A"
    return "A" if codigo[:2] in ("64", "66") else "D"


def clave16(codigo: str, sub: int = 0) -> str:
    n1 = codigo[0] + "000"
    n2 = codigo[:2] + "00"
    niv = nivel_codigo(codigo)
    if niv == 1:
        return n1 + "0" * 12
    if niv == 2:
        return n1 + n2 + "0" * 8
    return n1 + n2 + codigo + f"{sub:04d}"


def bloques(clave: str) -> list[str]:
    return [clave[0:4], clave[4:8], clave[8:12], clave[12:16]]


def fmt_clave(clave: str) -> str:
    return "-".join(bloques(clave))


def nivel_clave(clave: str) -> int:
    b = bloques(clave)
    if b[1] == "0000":
        return 1
    if b[2] == "0000":
        return 2
    if b[3] == "0000":
        return 3
    return 4


def codigo_de_clave(clave: str) -> str:
    n = nivel_clave(clave)
    b = bloques(clave)
    return b[0] if n == 1 else b[1] if n == 2 else b[2]


def naturaleza_clave(clave: str) -> str:
    return naturaleza(codigo_de_clave(clave))


def padre_clave(clave: str) -> str | None:
    n = nivel_clave(clave)
    if n == 4:
        return clave[:12] + "0000"
    if n == 3:
        return clave[:8] + "0" * 8
    if n == 2:
        return clave[:4] + "0" * 12
    return None


def clave_valida(clave: str) -> bool:
    """4 niveles de 4 dígitos, rubro 1-9 y bloques coherentes con su padre."""
    if len(clave) != 16 or not clave.isdigit() or clave[0] == "0":
        return False
    b = bloques(clave)
    if b[0][1:] != "000":
        return False
    if b[1] != "0000" and (b[1][0] != b[0][0] or not b[1].endswith("00")):
        return False
    if b[2] != "0000" and (b[1] == "0000" or b[2][:2] != b[1][:2]):
        return False
    if b[3] != "0000" and b[2] == "0000":
        return False
    return True


def validar_estructura(codigos: list[str] | None = None) -> dict:
    lista = codigos or [c for c, _, _ in CATALOGO_BASE]
    claves = [clave16(c) for c in lista]
    rubros = [int(c[0]) for c in lista if nivel_codigo(c) == 1]
    return {
        "formato": all(len(k) == 16 and k.isdigit() for k in claves),
        "orden": all(1 <= r <= 9 and (i == 0 or r > rubros[i - 1]) for i, r in enumerate(rubros)),
        "unicas": len(set(lista)) == len(lista),
        "jerarquia": all(
            nivel_codigo(c) == 1 or (c[0] + "000" if nivel_codigo(c) == 2 else c[:2] + "00") in lista for c in lista
        ),
        "total": len(lista),
        "correcciones": [{"codigo": c, "nombre": n, "nota": nota} for c, n, nota in CATALOGO_BASE if nota],
    }
