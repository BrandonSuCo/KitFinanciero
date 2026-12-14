"""Pruebas del motor contable (sin base de datos)."""

from decimal import Decimal

from app.contable import simulador
from app.contable.balanza import construir_filas, validar
from app.contable.catalogo import NOMBRES, clave16, codigo_de_clave, nivel_clave, padre_clave, validar_estructura
from app.contable.estados import Ejercicio, Punto, Rango, balance_general, estado_resultados, flujo_efectivo, variaciones_capital
from app.contable.numeros import factor_actualizacion
from app.contable.papeles import ParametrosPapeles, papeles_trabajo, sua_ejemplo
from app.contable.reportes import cruces, resumen_ejecutivo

TOL = Decimal("5.00")


def ejercicio_demo(hasta=10, cuenta_nueva=True):
    meses = {m: simulador.hojas_mes("TSO120304AB1", 1, cuenta_nueva, m) for m in range(1, hasta + 1)}
    return Ejercicio(meses)


def inpc(anio, mes):
    return Decimal("100") * (Decimal("1.0035") ** ((anio - 2018) * 12 + mes))


def desc(cl):
    return NOMBRES.get(codigo_de_clave(cl), cl) if nivel_clave(cl) < 4 else "SUBCUENTA"


def test_catalogo_estructura():
    v = validar_estructura()
    assert v["formato"] and v["orden"] and v["unicas"] and v["jerarquia"]
    assert clave16("1102", 1) == "1000110011020001"
    assert padre_clave("1000110011020001") == "1000110011020000"


def test_factor_cff_17a():
    assert factor_actualizacion(Decimal("140.405"), Decimal("136.158")) == Decimal("1.0311")
    assert factor_actualizacion(Decimal("99"), Decimal("100")) == Decimal("1.0000")


def test_balanza_cuadra_cada_mes():
    ej = ejercicio_demo(12)
    for m in range(1, 13):
        filas = construir_filas(ej.meses[m], desc)
        v = validar(filas, lambda c: True, None, TOL)
        assert v["sumas"]["dif"] == 0, m


def test_validaciones_con_incidencias():
    archivo = simulador.hojas_archivo_ejemplo("TSO120304AB1", 1, True, 10, "INCIDENCIAS")
    filas = construir_filas(archivo, desc)
    existentes = {clave16("1102", 1), clave16("1102", 2), clave16("1103", 1), clave16("1103", 2)}
    existe = lambda c: nivel_clave(c) < 4 or c in existentes  # noqa: E731
    previo = simulador.hojas_mes("TSO120304AB1", 1, True, 9)
    v = validar(filas, existe, lambda c: (previo.get(c) or {}).get("sf", Decimal(0)), TOL)
    assert len(v["v0"]) == 1
    assert [f["clave"] for f in v["v1"]] == [clave16("1102", 3)]
    assert len(v["v3"]["errores"]) == 1 and v["v3"]["errores"][0]["dif"] == Decimal("1250.00")
    assert len(v["v3"]["tolerados"]) == 1
    assert not v["v4"]["errores"]
    assert v["bloqueante"]


def test_estados_cuadran():
    ej = ejercicio_demo()
    bg = balance_general(ej, [Punto(9), Punto(10)], "SUBCUENTA", desc)
    assert bg["totales"]["cuadra"]
    fe = flujo_efectivo(ej, [Rango(10, 10), Rango(1, 10)])
    assert fe["cuadra"]
    er = estado_resultados(ej, [Rango(1, 10)])
    vc = variaciones_capital(ej, 1, 10)
    assert vc["rows"][-1]["valores"][3] == bg["totales"]["capital"][1]
    assert er["totales"]["utilidad"][0] == bg["totales"]["resultado"][1]


def test_papeles_y_cruces():
    ej = ejercicio_demo()
    P = ParametrosPapeles(anio=2026, mes=10, inpc=inpc, coeficiente=Decimal("0.1850"), tiene_trabajadores=True,
                          sua_declarado=sua_ejemplo(ej, 10), perdidas=[{"ejercicio": 2023, "monto": 350000}])
    pt = papeles_trabajo(ej, P)
    assert pt["isr"][-1]["aPagar"] > 0 and len(pt["isr"]) == 10
    assert pt["imss"]["dif"] == Decimal("1.80")
    c = cruces(ej, 10, pt, TOL)
    assert c["ok"] and c["maxDif"] == 0
    P.ajuste_resultado = Decimal("1250")
    c2 = cruces(ej, 10, papeles_trabajo(ej, P), TOL)
    assert not c2["ok"] and c2["c1"]["dif"] == Decimal("1250.00")
    r = resumen_ejecutivo(ej, 10, pt, TOL)
    assert r["activo"] > 0 and r["liquidez"] > 1
