"""Generación de documentos: Excel (openpyxl) y PDF (ReportLab)."""

import csv
import io
from datetime import datetime
from decimal import Decimal

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.workbook.defined_name import DefinedName
from openpyxl.worksheet.table import Table as XlTabla
from openpyxl.worksheet.table import TableStyleInfo
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.contable.catalogo import fmt_clave
from app.contable.reportes import MESES

COLORES = {"AZUL": "1E3A8A", "VERDE": "166534", "GRIS": "334155", "VINO": "7F1D1D"}
_fino = Side(style="thin", color="CBD5E1")


def _num(v):
    return float(v) if isinstance(v, Decimal) else v


# -------------------------------------------------------------------- Excel


def _hoja(ws, titulo: str, subtitulo: str, columnas: list[str], filas: list[list], color="1E3A8A", anchos=None, tabla: str | None = None):
    """Hoja con título, encabezados en la fila 4 y, si se indica, una Tabla de Excel (filtros y referencia para macros)."""
    ws.append([titulo])
    ws.append([subtitulo])
    ws.append([])
    ws.append(columnas)
    ws["A1"].font = Font(bold=True, size=13, color=color)
    ws["A2"].font = Font(bold=True, size=9, color="64748B")
    for c in ws[4]:
        c.font = Font(bold=True, color="FFFFFF", size=9)
        c.fill = PatternFill("solid", fgColor=color)
        c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    for f in filas:
        ws.append([_num(x) for x in f])
    for row in ws.iter_rows(min_row=5, max_row=ws.max_row):
        for c in row:
            c.border = Border(bottom=_fino)
            if isinstance(c.value, (int, float)):
                c.number_format = "#,##0.00;(#,##0.00);-"
    for i, _ in enumerate(columnas, start=1):
        ws.column_dimensions[get_column_letter(i)].width = (anchos or {}).get(i, 18 if i > 1 else 42)
    ws.freeze_panes = "A5"
    if filas:
        ref = f"A4:{get_column_letter(len(columnas))}{4 + len(filas)}"
        if tabla:
            t = XlTabla(displayName=tabla, ref=ref)
            t.tableStyleInfo = TableStyleInfo(name="TableStyleLight9", showRowStripes=True)
            ws.add_table(t)
        else:
            ws.auto_filter.ref = ref


def _info(wb, empresa: str, rfc: str, anio: int, mes: int, documento: str, extra: list[tuple[str, str]] | None = None) -> None:
    """Hoja INFO con nombres definidos (kf_Empresa, kf_RFC, kf_Anio, kf_Mes, kf_Documento) para macros."""
    ws = wb.create_sheet("INFO")
    datos = [("kf_Empresa", "EMPRESA", empresa), ("kf_RFC", "RFC", rfc), ("kf_Anio", "AÑO", anio), ("kf_Mes", "MES", mes), ("kf_Documento", "DOCUMENTO", documento)]
    datos += [(f"kf_{k}", k.upper(), v) for k, v in (extra or [])]
    for i, (nombre, etiqueta, valor) in enumerate(datos, start=1):
        ws.cell(row=i, column=1, value=etiqueta).font = Font(bold=True)
        ws.cell(row=i, column=2, value=valor)
        wb.defined_names.add(DefinedName(nombre, attr_text=f"INFO!$B${i}"))
    ws.cell(row=len(datos) + 2, column=1, value="LAS TABLAS DE CADA HOJA (tblISR, tblIVA, ...) Y ESTOS NOMBRES PUEDEN USARSE DESDE MACROS VBA (GUARDE COMO .XLSM).")
    ws.column_dimensions["A"].width = 22
    ws.column_dimensions["B"].width = 60


def _guardar(wb) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def secciones_papeles(pt: dict) -> list[dict]:
    """Papeles de trabajo como secciones tabulares (se usan para Excel, CSV y PDF)."""

    def m(r):
        return MESES[r["mes"] - 1]

    sec = [
        {
            "hoja": "ISR", "tabla": "tblISR", "titulo": "PAGOS PROVISIONALES DE ISR",
            "cols": ["MES", "INGRESOS NOMINALES ACUM.", "UTILIDAD FISCAL", "(-) PÉRDIDAS", "BASE", "ISR CAUSADO", "(-) PAGOS PREVIOS", "ISR A PAGAR"],
            "filas": [[m(r), r["ing"], r["uf"], r["pf"], r["base"], r["causado"], r["previos"], r["aPagar"]] for r in pt["isr"]],
        },
        {
            "hoja": "IVA", "tabla": "tblIVA", "titulo": "PAGOS DEFINITIVOS DE IVA", "cols": ["MES", "IVA TRASLADADO", "IVA ACREDITABLE", "A CARGO / (A FAVOR)"],
            "filas": [[m(r), r["tras"], r["acr"], r["saldo"]] for r in pt["iva"]],
        },
    ]
    if pt.get("imss"):
        sec.append({
            "hoja": "SEGURIDAD SOCIAL", "tabla": "tblIMSS", "titulo": "CUOTAS IMSS / INFONAVIT", "cols": ["MES", "SUELDOS", "IMSS MENSUAL", "RCV / INFONAVIT BIMESTRAL", "TOTAL"],
            "filas": [[m(r), r["sueldos"], r["imss"], r["bimestral"], r["total"]] for r in pt["imss"]["filas"]],
        })
    f = pt["fiscal"]
    filas = [[f"PÉRDIDA {p['ejercicio']} ACTUALIZADA", p["actualizada"]] for p in f["perdidas"]]
    if f.get("cufin"):
        filas += [["CUFIN INICIAL ACTUALIZADA", f["cufin"]["actualizada"]], ["UFIN DEL EJERCICIO", f["cufin"]["ufin"]], ["CUFIN FINAL", f["cufin"]["final"]]]
    if f.get("cuca"):
        filas += [["CUCA ACTUALIZADA", f["cuca"]["saldo"]]]
    sec.append({"hoja": "FISCAL", "tabla": "tblFiscal", "titulo": "PÉRDIDAS FISCALES, CUFIN Y CUCA", "cols": ["CONCEPTO", "IMPORTE"], "filas": filas})
    inf = pt["informativas"]
    sec.append({"hoja": "DIOT", "tabla": "tblDIOT", "titulo": "DIOT", "cols": ["PROVEEDOR", "RFC", "BASE 16 %", "IVA"], "filas": [[d["nombre"], d["rfc"], d["base"], d["iva"]] for d in inf["diot"]]})
    ret = inf["retencion"]
    sec.append({
        "hoja": "RETENCIONES", "tabla": "tblRetencion", "titulo": "PRUEBAS GLOBALES DE RETENCIÓN", "cols": ["CONCEPTO", "VALOR"],
        "filas": [["SUELDOS ACUMULADOS", ret["sueldos"]], ["ISR RETENIDO ACUMULADO", ret["retenido"]], ["TASA EFECTIVA", ret["tasa"]], ["RESULTADO", "RAZONABLE" if ret["razonable"] else "FUERA DE RANGO"]],
    })
    c = pt["cierre"]
    sec.append({
        "hoja": "DEPRECIACION", "tabla": "tblDepreciacion", "titulo": "DEPRECIACIÓN CONTABLE Y FISCAL", "cols": ["ACTIVO", "MOI", "TASA", "CONTABLE", "FISCAL"],
        "filas": [[d["nombre"], d["moi"], d["tasa"], d["contable"], d["fiscal"]] for d in c["depreciacion"]],
    })
    sec.append({
        "hoja": "CIERRE FISCAL", "tabla": "tblCierre", "titulo": "ER CONTABLE, FISCAL Y PTU", "cols": ["CONCEPTO", "IMPORTE"],
        "filas": [
            ["RESULTADO CONTABLE", c["resultadoContable"]], ["(+) NO DEDUCIBLES", c["noDeducibles"]], ["(±) AJUSTE ANUAL POR INFLACIÓN", c["ajusteInfl"]],
            ["(-) DEPRECIACIÓN FISCAL", c["depFisc"]], ["RESULTADO FISCAL", c["resultadoFiscal"]], ["PTU (10 %)", c["ptu"]], ["COSTO DE LO VENDIDO", c["cdv"]["total"]],
        ],
    })
    return sec


def excel_papeles(empresa: str, rfc: str, anio: int, mes: int, pt: dict, firmas: dict) -> bytes:
    """Papeles de trabajo: una hoja por cálculo con Tabla de Excel (filtros) + hoja INFO con nombres para macros."""
    wb = Workbook()
    per = f"{MESES[mes - 1]} {anio} · {empresa} · RFC {rfc}"
    for i, s in enumerate(secciones_papeles(pt)):
        ws = wb.active if i == 0 else wb.create_sheet(s["hoja"])
        ws.title = s["hoja"]
        _hoja(ws, s["titulo"], per, s["cols"], s["filas"], anchos={1: 14 if s["cols"][0] == "MES" else 34}, tabla=s["tabla"])
    firmantes = [("Elaboro", (firmas.get("elaboro") or {}).get("nombre", "")), ("Reviso", (firmas.get("reviso") or {}).get("nombre", ""))]
    _info(wb, empresa, rfc, anio, mes, "PAPELES DE TRABAJO", firmantes)
    return _guardar(wb)


def csv_papeles(empresa: str, rfc: str, anio: int, mes: int, pt: dict) -> bytes:
    filas = [[empresa], [f"RFC {rfc}"], [f"PAPELES DE TRABAJO {MESES[mes - 1]} {anio}"], []]
    for s in secciones_papeles(pt):
        filas += [[s["titulo"]], s["cols"], *s["filas"], []]
    return csv_bytes(filas)


def excel_estado(empresa: str, rfc: str, contenido: dict) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = contenido.get("tipo", "ESTADO")[:30]
    cols = contenido["columnas"]
    filas = [[r["label"], *r["valores"]] for r in contenido["rows"] if r.get("valores")]
    color = COLORES.get((contenido.get("formato") or {}).get("color", "AZUL"), "1E3A8A")
    _hoja(ws, f"{empresa} · {contenido['titulo']}", f"{contenido['periodoTexto']} · RFC {rfc}", ["CONCEPTO", *cols], filas, color, tabla=f"tbl{contenido.get('tipo', 'Estado')}")
    return _guardar(wb)


def csv_estado(empresa: str, rfc: str, contenido: dict) -> bytes:
    filas = [[empresa], [f"RFC {rfc}"], [contenido["titulo"]], [contenido["periodoTexto"]], [], ["CONCEPTO", *contenido["columnas"]]]
    filas += [[r["label"], *r["valores"]] for r in contenido["rows"] if r.get("valores")]
    return csv_bytes(filas)


def excel_lista(titulo: str, subtitulo: str, columnas: list[str], filas: list[list], tabla: str, anchos=None) -> bytes:
    """Listado genérico (catálogo, cédulas) como Tabla de Excel con filtros."""
    wb = Workbook()
    ws = wb.active
    ws.title = tabla.replace("tbl", "")[:30] or "DATOS"
    _hoja(ws, titulo, subtitulo, columnas, filas, anchos=anchos, tabla=tabla)
    return _guardar(wb)


def excel_plantilla_balanza(empresa: str, rfc: str, cuentas: list[tuple[str, str]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "BALANZA"
    _hoja(ws, f"BALANZA DE COMPROBACIÓN · {empresa}", f"RFC {rfc} · CAPTURE IMPORTES SIN SIGNO; LA NATURALEZA LA DETERMINA LA CLAVE",
          ["CLAVE", "DESCRIPCION", "SALDO INICIAL", "CARGOS", "ABONOS", "SALDO FINAL"], [[fmt_clave(c), d, None, None, None, None] for c, d in cuentas], anchos={1: 24, 2: 42})
    ins = wb.create_sheet("INSTRUCCIONES")
    for linea in [
        "FORMATO DE CARGA DE BALANZA (MÓDULO 1)",
        "1. LA CLAVE PUEDE IR CON O SIN GUIONES (16 DÍGITOS: N1-N2-N3-N4) O CON EL CÓDIGO DE 4 DÍGITOS DEL CATÁLOGO.",
        "2. SE ACEPTAN ARCHIVOS .XLSX Y .CSV CON LOS ENCABEZADOS: CLAVE, DESCRIPCION, SALDO INICIAL, CARGOS, ABONOS, SALDO FINAL.",
        "3. PUEDE INCLUIR CUENTAS DE MAYOR: SE VALIDA QUE EMPATEN CON LA SUMA DE SUS SUBCUENTAS.",
        "4. NO DEJE CELDAS VACÍAS EN CUENTAS DE DETALLE: CAPTURE 0 CUANDO NO HAYA MOVIMIENTO.",
    ]:
        ins.append([linea])
    ins.column_dimensions["A"].width = 120
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def totales_balanza(filas: list[dict]) -> list[Decimal]:
    """Suma de cada columna numérica (S.I., cargos, abonos, S.F.) sobre las cuentas de detalle, para no duplicar mayores."""
    hojas = [f for f in filas if f["hoja"]]
    return [sum((f[c] or Decimal(0) for f in hojas), Decimal(0)) for c in ("si", "car", "abo", "sf")]


def excel_balanza(empresa: str, rfc: str, titulo: str, filas: list[dict]) -> bytes:
    wb = Workbook()
    wb.active.title = "BALANZA"
    _hoja(wb.active, f"{titulo} · {empresa}", f"RFC {rfc}", ["CLAVE", "DESCRIPCION", "SALDO INICIAL", "CARGOS", "ABONOS", "SALDO FINAL"],
          [[fmt_clave(f["clave"]), f["desc"], f["si"], f["car"], f["abo"], f["sf"]] for f in filas], anchos={1: 24, 2: 42})
    ws = wb.active
    fila = ws.max_row + 1
    ws.cell(fila, 2, "TOTALES").font = Font(bold=True)
    for i, total in enumerate(totales_balanza(filas), start=3):
        celda = ws.cell(fila, i, float(total))
        celda.font, celda.number_format = Font(bold=True), "#,##0.00;(#,##0.00);-"
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def csv_bytes(filas: list[list]) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    for f in filas:
        w.writerow([_num(x) for x in f])
    return ("﻿" + buf.getvalue()).encode("utf-8")


# ---------------------------------------------------------------------- PDF


def _estilos(color_hex: str):
    c = colors.HexColor("#" + color_hex)
    return {
        "empresa": ParagraphStyle("e", fontName="Helvetica-Bold", fontSize=13, textColor=c, alignment=1, leading=16),
        "rfc": ParagraphStyle("r", fontName="Helvetica", fontSize=8, textColor=colors.HexColor("#64748B"), alignment=1),
        "titulo": ParagraphStyle("t", fontName="Helvetica-Bold", fontSize=10, alignment=1, spaceBefore=4, leading=13),
        "sub": ParagraphStyle("s", fontName="Helvetica", fontSize=8, alignment=1, textColor=colors.HexColor("#334155")),
        "seccion": ParagraphStyle("sc", fontName="Helvetica-Bold", fontSize=9, textColor=c, spaceBefore=8, spaceAfter=3),
        "nota": ParagraphStyle("n", fontName="Helvetica-Bold", fontSize=7.5, textColor=colors.HexColor("#047857"), alignment=1),
        "firma": ParagraphStyle("f", fontName="Helvetica", fontSize=7, alignment=1, leading=9),
    }


def _firmas_tabla(firmas: dict, est):
    celdas = []
    for k, l in (("elaboro", "ELABORÓ"), ("reviso", "REVISÓ"), ("autorizo", "AUTORIZÓ")):
        f = firmas.get(k) or {}
        celdas.append(Paragraph(f"__________________________<br/><b>{f.get('nombre', '')}</b><br/>{l} · {f.get('puesto') or ''}", est["firma"]))
    t = Table([celdas], colWidths=[62 * mm] * 3)
    t.setStyle(TableStyle([("TOPPADDING", (0, 0), (-1, -1), 24)]))
    return t


def _tabla(encabezados, filas, color_hex, totales=None, anchos=None):
    data = [encabezados, *filas]
    t = Table(data, colWidths=anchos, repeatRows=1)
    estilo = [
        ("FONT", (0, 0), (-1, 0), "Helvetica-Bold", 7.5),
        ("FONT", (0, 1), (-1, -1), "Helvetica", 7.5),
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#" + color_hex)),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("ALIGN", (1, 0), (-1, -1), "RIGHT"),
        ("LINEBELOW", (0, 1), (-1, -1), 0.25, colors.HexColor("#E2E8F0")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 2),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
    ]
    for i in totales or []:
        estilo += [("FONT", (0, i), (-1, i), "Helvetica-Bold", 7.5), ("LINEABOVE", (0, i), (-1, i), 0.6, colors.HexColor("#94A3B8"))]
    t.setStyle(TableStyle(estilo))
    return t


def _fmt(v) -> str:
    if v is None:
        return "—"
    v = float(v)
    if abs(v) < 0.005:
        return "-"
    return f"({abs(v):,.2f})" if v < 0 else f"{v:,.2f}"


def pdf_estado(empresa: str, rfc: str, contenido: dict, firmas: dict) -> bytes:
    fmt = contenido.get("formato") or {}
    color = COLORES.get(fmt.get("color", "AZUL"), "1E3A8A")
    est = _estilos(color)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm, title=contenido["titulo"])
    cols = contenido["columnas"]
    filas, totales = [], []
    for r in contenido["rows"]:
        if r["tipo"] == "espacio":
            filas.append([""] * (len(cols) + 1))
            continue
        sangria = {"titulo": "", "grupo": "  ", "cuenta": "    ", "subcuenta": "        "}.get(r["tipo"], "  ")
        filas.append([sangria + r["label"], *[_fmt(v) for v in r.get("valores", [None] * len(cols))]] if r.get("valores") else [sangria + r["label"], *[""] * len(cols)])
        if r["tipo"] in ("total", "gran-total", "titulo"):
            totales.append(len(filas))
    ancho_con = 188 - 30 * len(cols)
    story = [
        Paragraph(empresa, est["empresa"]),
        Paragraph(f"RFC {rfc}", est["rfc"]),
        Paragraph(contenido["titulo"], est["titulo"]),
        Paragraph(contenido["periodoTexto"], est["sub"]),
        Paragraph(fmt.get("leyenda", "CIFRAS EXPRESADAS EN PESOS MEXICANOS"), est["rfc"]),
        Spacer(1, 6),
        _tabla(["CONCEPTO", *cols], filas, color, totales, [ancho_con * mm] + [30 * mm] * len(cols)),
    ]
    if fmt.get("firmas", True):
        story.append(_firmas_tabla(firmas, est))
    doc.build(story)
    return buf.getvalue()


def pdf_cedula(empresa: str, rfc: str, contenido: dict, firmas: dict, autorizacion: str, color_clave="AZUL") -> bytes:
    color = COLORES.get(color_clave, "1E3A8A")
    est = _estilos(color)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=14 * mm, bottomMargin=14 * mm, title=contenido["titulo"])
    story = [Paragraph(empresa, est["empresa"]), Paragraph(f"RFC {rfc}", est["rfc"]), Paragraph(contenido["titulo"], est["titulo"]), Paragraph(autorizacion, est["nota"]), Spacer(1, 6)]
    for s in contenido["secciones"]:
        story.append(Paragraph(s["titulo"], est["seccion"]))
        n = len(s["cols"])
        ancho = [(184 - 40 * (n - 1)) * mm] + [40 * mm] * (n - 1)
        story.append(_tabla(s["cols"], s["filas"], color, anchos=ancho))
    story.append(_firmas_tabla(firmas, est))
    story.append(Spacer(1, 6))
    story.append(Paragraph(f"GENERADO {datetime.now():%d/%m/%Y %H:%M} · SISTEMA KIT FINANCIERO 2026", est["rfc"]))
    doc.build(story)
    return buf.getvalue()


def pdf_papeles(empresa: str, rfc: str, anio: int, mes: int, pt: dict, firmas: dict) -> bytes:
    """Papeles de trabajo en PDF (hoja carta horizontal), una sección por cálculo."""
    from reportlab.lib.pagesizes import landscape

    est = _estilos("1E3A8A")
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=landscape(letter), leftMargin=12 * mm, rightMargin=12 * mm, topMargin=12 * mm, bottomMargin=12 * mm, title="PAPELES DE TRABAJO")
    story = [Paragraph(empresa, est["empresa"]), Paragraph(f"RFC {rfc}", est["rfc"]), Paragraph(f"PAPELES DE TRABAJO · {MESES[mes - 1]} {anio}", est["titulo"]), Spacer(1, 4)]
    ancho_total = 255
    for s in secciones_papeles(pt):
        n = len(s["cols"])
        primera = 60 if n > 2 else 160
        resto = (ancho_total - primera) / max(1, n - 1)
        filas = [[x if isinstance(x, str) else _fmt(x) for x in f] for f in s["filas"]]
        story.append(Paragraph(s["titulo"], est["seccion"]))
        story.append(_tabla(s["cols"], filas, "1E3A8A", anchos=[primera * mm] + [resto * mm] * (n - 1)))
    story.append(_firmas_tabla(firmas, est))
    doc.build(story)
    return buf.getvalue()
