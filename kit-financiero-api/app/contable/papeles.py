"""Módulo 2: papeles de trabajo (ISR, IVA, seguridad social, fiscal, informativas y cierre fiscal).

IMPORTANTE: los cálculos fiscales son ILUSTRATIVOS (tasas y factores aproximados) para demostrar el flujo.
Los factores de actualización usan el INPC de la tabla de indicadores (Banxico) y el Art. 17-A del CFF.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from app.contable.estados import Ejercicio, Punto, codigo_hoja, resultado, suma_codigos
from app.contable.numeros import CERO, D, factor_actualizacion, r2, r4

CODIGOS_INGRESO = ["4101", "6401", "6402", "6601"]
CODIGOS_DEV_VENTAS = ["5102", "5103"]


@dataclass
class ParametrosPapeles:
    anio: int
    mes: int
    inpc: Callable[[int, int], Decimal | None]
    coeficiente: Decimal
    tasa_isr: Decimal = Decimal("0.30")
    tiene_trabajadores: bool = False
    sua_declarado: Decimal | None = None
    perdidas: list[dict] = field(default_factory=list)  # {ejercicio, monto, amortizadoPrevio}
    cufin: dict | None = None  # {saldoInicial, periodo: date}
    cuca: dict | None = None
    activos: list[dict] = field(default_factory=list)  # {nombre, moi, tasaContable, tasaFiscal, fecha: date}
    ajuste_resultado: Decimal = CERO


def _inpc(P: ParametrosPapeles, anio: int, mes: int) -> Decimal:
    v = P.inpc(anio, mes)
    if v is None:
        raise ValueError(f"INPC de {mes:02d}/{anio} no disponible: sincronice con Banxico o capture el valor manualmente.")
    return v


def _mov(ej: Ejercicio, m: int, codigos, campo: str) -> Decimal:
    return r2(sum((ej.saldo(m, cl, campo) for cl in ej.hojas if codigo_hoja(cl) in codigos), CERO))


def seguridad_social_mes(ej: Ejercicio, m: int) -> dict:
    sueldos = _mov(ej, m, ["6101", "6201"], "car")
    imss = r2(sueldos * D("0.2045"))
    bimestral = r2((sueldos + _mov(ej, m - 1, ["6101", "6201"], "car")) * D("0.1015")) if m % 2 == 0 and (m - 1) in ej.meses else CERO
    return {"sueldos": sueldos, "imss": imss, "bimestral": bimestral, "total": r2(imss + bimestral)}


def sua_ejemplo(ej: Ejercicio, mes: int) -> Decimal:
    return r2(seguridad_social_mes(ej, mes)["total"] + D("1.80"))


def papeles_trabajo(ej: Ejercicio, P: ParametrosPapeles) -> dict:
    mes = P.mes
    meses = [m for m in range(1, mes + 1) if m in ej.meses]
    faltantes = [m for m in range(1, mes + 1) if m not in ej.meses]
    inpc_mes = _inpc(P, P.anio, mes)
    inpc_dic = _inpc(P, P.anio - 1, 12)

    # Pérdidas fiscales actualizadas (aprox.: del último mes del ejercicio de origen al último mes de la
    # primera mitad del ejercicio en que se aplican, o al mes de cálculo si aún no se llega a junio).
    mes_ref = 6 if mes >= 6 else mes
    perdidas = []
    pf_total = CERO
    for p in P.perdidas:
        factor = factor_actualizacion(_inpc(P, P.anio, mes_ref), _inpc(P, int(p["ejercicio"]), 12))
        pendiente = r2(D(p["monto"]) - D(p.get("amortizadoPrevio", 0)))
        act = r2(pendiente * factor)
        perdidas.append({"ejercicio": p["ejercicio"], "original": D(p["monto"]), "factor": factor, "actualizada": act})
        pf_total += act

    # 1. ISR
    isr = []
    previos = CERO
    for m in meses:
        ing = r2(suma_codigos(ej, Punto(m), CODIGOS_INGRESO) - suma_codigos(ej, Punto(m), CODIGOS_DEV_VENTAS))
        uf = r2(ing * P.coeficiente)
        pf = r2(min(uf, pf_total))
        base = r2(uf - pf)
        causado = r2(base * P.tasa_isr)
        isr.append({"mes": m, "ing": ing, "uf": uf, "pf": pf, "base": base, "causado": causado, "previos": previos, "aPagar": r2(causado - previos)})
        previos = causado
    actual_isr = isr[-1]

    # 2. IVA
    iva = []
    for m in meses:
        tras = r2(_mov(ej, m, ["2107"], "abo") - _mov(ej, m, ["2107"], "car"))
        acr = r2(_mov(ej, m, ["1107"], "car") - _mov(ej, m, ["1107"], "abo"))
        iva.append({"mes": m, "tras": tras, "acr": acr, "saldo": r2(tras - acr)})

    # 3. Seguridad social
    imss = None
    if P.tiene_trabajadores:
        filas = [{"mes": m, **seguridad_social_mes(ej, m)} for m in meses]
        esperado = filas[-1]["total"]
        dif = None if P.sua_declarado is None else r2(P.sua_declarado - esperado)
        imss = {"filas": filas, "esperado": esperado, "declarado": P.sua_declarado, "dif": dif}

    # 6. Cierre fiscal
    resultado_real = resultado(ej, Punto(mes))
    resultado_contable = r2(resultado_real + P.ajuste_resultado)

    def prom(codigos):
        return r2(sum((suma_codigos(ej, Punto(m), codigos) for m in meses), CERO) / len(meses))

    deudas = prom(["2102", "2103", "2105", "2201"])
    creditos = prom(["1103", "1106"])
    factor_infl = r4(inpc_mes / inpc_dic - 1)
    ajuste_infl = r2((deudas - creditos) * factor_infl)

    activos = P.activos or [
        {"nombre": n, "moi": suma_codigos(ej, Punto(mes), [c]), "tasaContable": D(t), "tasaFiscal": D(t), "fecha": date(P.anio - 1, 12, 1)}
        for n, c, t in (("MOBILIARIO Y EQUIPO", "1202", "0.10"), ("EQUIPO DE TRANSPORTE", "1203", "0.25"), ("EQUIPO DE CÓMPUTO", "1206", "0.30"))
    ]
    depreciacion = []
    for a in activos:
        f: date = a["fecha"]
        inicio = 1 if f.year < P.anio else f.month + 1
        meses_uso = max(0, mes - inicio + 1)
        mitad = max(inicio, (inicio + mes) // 2)
        contable = r2(D(a["moi"]) * D(a["tasaContable"]) * meses_uso / 12)
        factor = factor_actualizacion(_inpc(P, P.anio, mitad), _inpc(P, f.year, f.month)) if meses_uso else Decimal("1")
        fiscal = r2(D(a["moi"]) * D(a["tasaFiscal"]) * meses_uso / 12 * factor)
        depreciacion.append({"nombre": a["nombre"], "moi": D(a["moi"]), "tasa": D(a["tasaFiscal"]), "contable": contable, "fiscal": fiscal, "factor": factor})
    dep_cont = r2(sum((x["contable"] for x in depreciacion), CERO))
    dep_fisc = r2(sum((x["fiscal"] for x in depreciacion), CERO))
    no_deducibles = r2(suma_codigos(ej, Punto(mes), ["6201", "6202", "6203", "6204"]) * D("0.015"))
    resultado_fiscal = r2(resultado_contable + no_deducibles + ajuste_infl - dep_fisc)
    ptu = r2(max(CERO, resultado_fiscal) * D("0.10"))
    inv_ini = r2(sum((ej.saldo(meses[0], cl, "si") for cl in ej.hojas if codigo_hoja(cl) == "1104"), CERO)) if meses and meses[0] == 1 else suma_codigos(ej, Punto(mes), ["1104"])
    cdv = {
        "invIni": inv_ini,
        "compras": suma_codigos(ej, Punto(mes), ["5101"]),
        "gastos": suma_codigos(ej, Punto(mes), ["5104"]),
        "dev": suma_codigos(ej, Punto(mes), ["4102", "4103"]),
        "invFin": suma_codigos(ej, Punto(mes), ["1104"]),
    }
    cdv["total"] = r2(cdv["invIni"] + cdv["compras"] + cdv["gastos"] - cdv["dev"] - cdv["invFin"])

    # 4. Fiscal
    amortizada = actual_isr["pf"]
    fiscal = {
        "perdidas": [{**p, "amortizada": amortizada if i == 0 else CERO, "remanente": r2(p["actualizada"] - (amortizada if i == 0 else CERO))} for i, p in enumerate(perdidas)],
        "cufin": None,
        "cuca": None,
    }
    if P.cufin:
        f_cufin = factor_actualizacion(inpc_mes, _inpc(P, P.cufin["periodo"].year, P.cufin["periodo"].month))
        ini = D(P.cufin["saldoInicial"])
        ufin = r2(resultado_fiscal - actual_isr["causado"] - no_deducibles)
        fiscal["cufin"] = {"inicial": ini, "factor": f_cufin, "actualizada": r2(ini * f_cufin), "ufin": ufin, "final": r2(ini * f_cufin + ufin)}
    capital = suma_codigos(ej, Punto(mes), ["3101"])
    if P.cuca:
        f_cuca = factor_actualizacion(inpc_mes, _inpc(P, P.cuca["periodo"].year, P.cuca["periodo"].month))
        fiscal["cuca"] = {"capital": D(P.cuca["saldoInicial"]), "factor": f_cuca, "saldo": r2(D(P.cuca["saldoInicial"]) * f_cuca)}
    else:
        fiscal["cuca"] = {"capital": capital, "factor": Decimal("1.0000"), "saldo": capital}

    # 5. Informativas
    base_iva = r2(_mov(ej, mes, ["1107"], "car") / D("0.16"))
    diot = [
        {"nombre": n, "rfc": rfc, "base": r2(base_iva * D(p)), "iva": r2(base_iva * D(p) * D("0.16"))}
        for n, rfc, p in (
            ("PROVEEDORA INDUSTRIAL DEL NORTE", "PIN0101011A1", "0.5"),
            ("SERVICIOS LOGÍSTICOS DEL CENTRO", "SLC0202022B2", "0.3"),
            ("COMERCIAL DE INSUMOS MX", "CIM0303033C3", "0.2"),
        )
    ]
    sueldos_acum = r2(sum((_mov(ej, m, ["6101", "6201"], "car") for m in meses), CERO))
    retenido_acum = r2(sum((_mov(ej, m, ["2105"], "abo") for m in meses), CERO))
    tasa = (retenido_acum / sueldos_acum) if sueldos_acum else CERO
    informativas = {
        "diot": diot,
        "retencion": {"sueldos": sueldos_acum, "retenido": retenido_acum, "tasa": r4(tasa), "razonable": D("0.08") <= tasa <= D("0.20")},
    }

    return {
        "parametros": {"cu": P.coeficiente, "tasaIsr": P.tasa_isr, "inpcMes": inpc_mes, "inpcDicAnterior": inpc_dic, "suaDeclarado": P.sua_declarado},
        "mesesFaltantes": faltantes,
        "isr": isr,
        "iva": iva,
        "imss": imss,
        "fiscal": fiscal,
        "informativas": informativas,
        "cierre": {
            "resultadoReal": resultado_real,
            "resultadoContable": resultado_contable,
            "ajusteManual": P.ajuste_resultado,
            "noDeducibles": no_deducibles,
            "ajusteInfl": ajuste_infl,
            "deudas": deudas,
            "creditos": creditos,
            "factorInfl": factor_infl,
            "depreciacion": depreciacion,
            "depCont": dep_cont,
            "depFisc": dep_fisc,
            "resultadoFiscal": resultado_fiscal,
            "ptu": ptu,
            "cdv": cdv,
        },
        "resumen": {
            "resultadoContable": resultado_contable,
            "cdv": cdv["total"],
            "ingresosAcum": actual_isr["ing"],
            "ivaTrasAcum": r2(sum((x["tras"] for x in iva), CERO)),
            "sueldosAcum": sueldos_acum,
        },
    }
