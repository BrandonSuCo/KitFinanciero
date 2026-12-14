from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal

CERO = Decimal("0")
CENT = Decimal("0.01")
DIEZMILESIMO = Decimal("0.0001")


def D(x) -> Decimal:
    if x is None:
        return CERO
    return x if isinstance(x, Decimal) else Decimal(str(x))


def r2(x) -> Decimal:
    return D(x).quantize(CENT, rounding=ROUND_HALF_UP)


def r4(x) -> Decimal:
    return D(x).quantize(DIEZMILESIMO, rounding=ROUND_HALF_UP)


def factor_actualizacion(inpc_reciente, inpc_antiguo) -> Decimal:
    """Art. 17-A CFF: INPC reciente / INPC antiguo, calculado hasta el diezmilésimo; si es menor a 1 se usa 1."""
    if not inpc_antiguo:
        return Decimal("1.0000")
    f = (D(inpc_reciente) / D(inpc_antiguo)).quantize(DIEZMILESIMO, rounding=ROUND_DOWN)
    return max(f, Decimal("1.0000"))


def a_json(obj):
    """Convierte Decimal → float de forma recursiva para respuestas JSON."""
    if isinstance(obj, Decimal):
        return float(obj)
    if isinstance(obj, dict):
        return {k: a_json(v) for k, v in obj.items()}
    if isinstance(obj, (list, tuple)):
        return [a_json(v) for v in obj]
    return obj
