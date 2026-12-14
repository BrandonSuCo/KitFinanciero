"""Módulo 4 (cruces / checklist), resumen ejecutivo y contenido de cédulas."""

from decimal import Decimal

from app.contable.estados import Ejercicio, Punto, Rango, balance_general, estado_resultados, suma_codigos
from app.contable.numeros import CERO, r2, r4

MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"]

TIPOS_CEDULA = {
    "RESUMEN": "RESUMEN EJECUTIVO MENSUAL",
    "EF": "ESTADOS FINANCIEROS",
    "ISR": "CÉDULA DE PAGO PROVISIONAL ISR",
    "IVA": "CÉDULA DE PAGO DEFINITIVO IVA",
    "IMSS": "CÉDULA DE CUOTAS IMSS / INFONAVIT",
    "CHECKLIST": "CHECKLIST FINAL DE CONTROL DE CALIDAD",
}


def money(v) -> str:
    v = r2(v)
    s = f"{abs(v):,.2f}"
    return f"-$ {s}" if v < 0 else f"$ {s}"


def ultimo_dia(anio: int, mes: int) -> int:
    import calendar

    return calendar.monthrange(anio, mes)[1]


def al_cierre(anio: int, mes: int) -> str:
    return f"AL {ultimo_dia(anio, mes)} DE {MESES[mes - 1]} DE {anio}"


def del_periodo(anio: int, d: int, h: int) -> str:
    return f"DEL 1 DE {MESES[d - 1]} AL {ultimo_dia(anio, h)} DE {MESES[h - 1]} DE {anio}"


def _rango_acumulado(ej: Ejercicio, mes: int):
    return Rango(1, mes) if 1 in ej.meses else Rango(min(ej.meses), mes)


def cruces(ej: Ejercicio, mes: int, papel: dict, tol: Decimal) -> dict:
    er = estado_resultados(ej, [_rango_acumulado(ej, mes)])["totales"]
    from app.contable.estados import resultado

    bg_res = resultado(ej, Punto(mes))
    res = papel["resumen"]
    c1 = {"er": er["utilidad"][0], "m2": res["resultadoContable"], "bg": bg_res}
    c1["dif"] = r2(max(abs(c1["m2"] - c1["er"]), abs(c1["bg"] - c1["er"])))
    c2 = {"m2": res["cdv"], "er": er["cdv"][0]}
    c2["dif"] = r2(abs(c2["m2"] - c2["er"]))
    p = Punto(mes)
    bal_ing = r2(suma_codigos(ej, p, ["4101", "6401", "6402", "6601"]) - suma_codigos(ej, p, ["5102", "5103"]))
    primer = min(m for m in ej.meses if m <= mes)
    bal_iva = r2(suma_codigos(ej, p, ["2107"]) - sum((ej.saldo(primer, cl, "si") for cl in ej.hojas if cl[8:12] == "2107"), CERO))
    bal_sue = suma_codigos(ej, p, ["6101", "6201"])
    c3 = {
        "papeles": r2(res["ingresosAcum"] + res["ivaTrasAcum"] + res["sueldosAcum"]),
        "balanza": r2(bal_ing + bal_iva + bal_sue),
        "detalle": [
            ["INGRESOS ACUMULABLES", res["ingresosAcum"], bal_ing],
            ["IVA TRASLADADO ACUMULADO", res["ivaTrasAcum"], bal_iva],
            ["SUELDOS Y SALARIOS ACUMULADOS", res["sueldosAcum"], bal_sue],
        ],
    }
    c3["dif"] = r2(abs(c3["papeles"] - c3["balanza"]))
    max_dif = max(c1["dif"], c2["dif"], c3["dif"])
    return {"c1": c1, "c2": c2, "c3": c3, "maxDif": max_dif, "tolerancia": tol, "toleranciaOk": max_dif <= tol, "ok": max_dif <= tol}


def resumen_ejecutivo(ej: Ejercicio, mes: int, papel: dict, tol: Decimal) -> dict:
    er = estado_resultados(ej, [Rango(mes, mes), _rango_acumulado(ej, mes)])["totales"]
    bg = balance_general(ej, [Punto(mes)], "GRUPO", lambda c: c)["totales"]
    p = Punto(mes)
    circulante = suma_codigos(ej, p, [f"11{x:02d}" for x in range(1, 10)])
    pasivo_circ = suma_codigos(ej, p, [f"21{x:02d}" for x in range(1, 10)])
    return {
        "ventasMes": er["ventasNetas"][0],
        "ventasAcum": er["ventasNetas"][1],
        "utilidadMes": er["utilidad"][0],
        "utilidadAcum": er["utilidad"][1],
        "margen": r4(er["utilidad"][1] / er["ventasNetas"][1]) if er["ventasNetas"][1] else CERO,
        "activo": bg["activo"][0],
        "pasivo": bg["pasivo"][0],
        "capital": bg["capital"][0],
        "liquidez": (circulante / pasivo_circ).quantize(Decimal("0.01")) if pasivo_circ else CERO,
        "isrPagar": papel["isr"][-1]["aPagar"],
        "ivaSaldo": papel["iva"][-1]["saldo"],
        "imss": papel["imss"]["esperado"] if papel.get("imss") else None,
        "ptu": papel["cierre"]["ptu"],
        "cruces": cruces(ej, mes, papel, tol),
    }


def contenido_cedula(tipo: str, ej: Ejercicio, anio: int, mes: int, papel: dict, tol: Decimal, desc) -> dict:
    per = f"{MESES[mes - 1]} {anio}"
    titulo = f"{TIPOS_CEDULA[tipo]} · {per}"
    secciones = []
    kpis = None
    if tipo == "RESUMEN":
        r = resumen_ejecutivo(ej, mes, papel, tol)
        kpis = {k: r[k] for k in ("ventasMes", "utilidadAcum", "margen", "liquidez")}
        secciones.append({"titulo": "INDICADORES DEL PERIODO", "cols": ["CONCEPTO", "IMPORTE"], "filas": [
            ["VENTAS NETAS DEL MES", money(r["ventasMes"])],
            ["VENTAS NETAS ACUMULADAS", money(r["ventasAcum"])],
            ["UTILIDAD ANTES DE IMPUESTOS DEL MES", money(r["utilidadMes"])],
            ["UTILIDAD ANTES DE IMPUESTOS ACUMULADA", money(r["utilidadAcum"])],
            ["MARGEN DE UTILIDAD ACUMULADO", f"{r['margen'] * 100:.2f} %"],
            ["ACTIVO TOTAL", money(r["activo"])],
            ["PASIVO TOTAL", money(r["pasivo"])],
            ["CAPITAL CONTABLE", money(r["capital"])],
            ["RAZÓN DE LIQUIDEZ (AC / PC)", f"{r['liquidez']:.2f}"],
        ]})
        oblig = [["ISR PAGO PROVISIONAL A PAGAR", money(r["isrPagar"])], ["IVA A CARGO" if r["ivaSaldo"] >= 0 else "IVA A FAVOR", money(abs(r["ivaSaldo"]))]]
        if r["imss"] is not None:
            oblig.append(["CUOTAS IMSS / INFONAVIT", money(r["imss"])])
        oblig.append(["PTU ESTIMADA DEL EJERCICIO", money(r["ptu"])])
        secciones.append({"titulo": "OBLIGACIONES FISCALES DEL MES", "cols": ["CONCEPTO", "IMPORTE"], "filas": oblig})
        c = r["cruces"]
        secciones.append({"titulo": "CHECKLIST FINAL", "cols": ["CRUCE", "DIFERENCIA", "RESULTADO"], "filas": [
            ["RESULTADO CONTABLE: ER VS FISCAL VS BALANCE", money(c["c1"]["dif"]), "COINCIDE" if c["c1"]["dif"] <= tol else "NO COINCIDE"],
            ["COSTO DE LO VENDIDO VS ESTADO DE RESULTADOS", money(c["c2"]["dif"]), "COINCIDE" if c["c2"]["dif"] <= tol else "NO COINCIDE"],
            ["PAPELES DE TRABAJO VS BALANZA", money(c["c3"]["dif"]), "COINCIDE" if c["c3"]["dif"] <= tol else "NO COINCIDE"],
        ]})
    elif tipo == "EF":
        bg = balance_general(ej, [Punto(mes)], "GRUPO", desc)
        er = estado_resultados(ej, [Rango(mes, mes), _rango_acumulado(ej, mes)], "GRUPO")
        lineas = lambda rows: [[r["label"], *[f"{v:,.2f}" for v in r["valores"]]] for r in rows if r.get("valores")]  # noqa: E731
        secciones.append({"titulo": f"BALANCE GENERAL {al_cierre(anio, mes)}", "cols": ["CONCEPTO", "IMPORTE"], "filas": lineas(bg["rows"])})
        secciones.append({"titulo": f"ESTADO DE RESULTADOS {del_periodo(anio, 1, mes)}", "cols": ["CONCEPTO", "DEL MES", "ACUMULADO"], "filas": lineas(er["rows"])})
    elif tipo == "ISR":
        r = papel["isr"][-1]
        secciones.append({"titulo": "PAGO PROVISIONAL DE ISR", "cols": ["CONCEPTO", "IMPORTE"], "filas": [
            ["INGRESOS NOMINALES ACUMULADOS", money(r["ing"])],
            ["COEFICIENTE DE UTILIDAD", f"{papel['parametros']['cu']:.4f}"],
            ["UTILIDAD FISCAL ESTIMADA", money(r["uf"])],
            ["(-) PÉRDIDAS FISCALES AMORTIZADAS", money(r["pf"])],
            ["BASE PARA EL PAGO PROVISIONAL", money(r["base"])],
            ["ISR CAUSADO", money(r["causado"])],
            ["(-) PAGOS PROVISIONALES ANTERIORES", money(r["previos"])],
            ["ISR A PAGAR", money(r["aPagar"])],
        ]})
    elif tipo == "IVA":
        r = papel["iva"][-1]
        secciones.append({"titulo": "PAGO DEFINITIVO DE IVA", "cols": ["CONCEPTO", "IMPORTE"], "filas": [
            ["IVA TRASLADADO COBRADO", money(r["tras"])],
            ["(-) IVA ACREDITABLE PAGADO", money(r["acr"])],
            ["IVA A CARGO" if r["saldo"] >= 0 else "IVA A FAVOR", money(abs(r["saldo"]))],
        ]})
    elif tipo == "IMSS":
        r = papel["imss"]["filas"][-1]
        secciones.append({"titulo": "CUOTAS DE SEGURIDAD SOCIAL", "cols": ["CONCEPTO", "IMPORTE"], "filas": [
            ["SUELDOS Y SALARIOS DEL MES", money(r["sueldos"])],
            ["CUOTAS IMSS (MENSUAL)", money(r["imss"])],
            ["RCV / INFONAVIT (BIMESTRAL)", money(r["bimestral"]) if r["bimestral"] else "NO APLICA ESTE MES"],
            ["TOTAL A ENTERAR", money(r["total"])],
        ]})
    elif tipo == "CHECKLIST":
        c = cruces(ej, mes, papel, tol)
        secciones.append({"titulo": "CRUCES AUTOMÁTICOS DE CONCILIACIÓN", "cols": ["CRUCE", "MÓDULO A", "MÓDULO B", "DIFERENCIA"], "filas": [
            ["RESULTADO CONTABLE (M2 VS M3)", money(c["c1"]["m2"]), money(c["c1"]["er"]), money(c["c1"]["dif"])],
            ["COSTO DE LO VENDIDO (M2 VS M3)", money(c["c2"]["m2"]), money(c["c2"]["er"]), money(c["c2"]["dif"])],
            ["PAPELES DE TRABAJO VS BALANZA (M2 VS M1)", money(c["c3"]["papeles"]), money(c["c3"]["balanza"]), money(c["c3"]["dif"])],
        ]})
        secciones.append({"titulo": "RESULTADO", "cols": ["VALIDACIÓN", "ESTADO"], "filas": [[f"TOLERANCIA MÁXIMA {money(tol)}", "DENTRO DE TOLERANCIA" if c["ok"] else "FUERA DE TOLERANCIA"]]})
    return {"titulo": titulo, "secciones": secciones, "kpis": kpis}
