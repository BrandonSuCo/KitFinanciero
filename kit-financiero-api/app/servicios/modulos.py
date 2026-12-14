"""Operaciones de los módulos 1-4 y publicación de cédulas."""

import csv
import io
import re
import unicodedata
from decimal import Decimal, InvalidOperation

from openpyxl import load_workbook
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.contable import simulador
from app.contable.balanza import construir_filas, regla_edicion, validar
from app.contable.catalogo import clave16, clave_valida, fmt_clave, naturaleza_clave, nivel_clave
from app.contable.estados import Punto, Rango, balance_general, estado_resultados, flujo_efectivo, variaciones_capital
from app.contable.numeros import a_json, r2
from app.contable.papeles import ParametrosPapeles, papeles_trabajo
from app.contable.reportes import MESES, TIPOS_CEDULA, al_cierre, contenido_cedula, cruces, del_periodo, ultimo_dia
from app.core.config import settings
from app.core.db import ahora
from app.core.errores import ErrorNegocio, conflicto
from app.integraciones import almacenamiento
from app.modelos import (
    ActivoFijo,
    BalanzaCarga,
    BalanzaDetalle,
    Cedula,
    ChecklistCruce,
    ChecklistEjecucion,
    CifraControl,
    ClienteEmpresa,
    CuentaEmpresa,
    DatoAdicional,
    EmpresaParametroAnual,
    EstadoFinanciero,
    FormatoEF,
    PapelTrabajo,
    Periodo,
    PerdidaFiscal,
    PlantillaExcel,
    SaldoFiscal,
    Usuario,
    ValidacionIncidencia,
)
from app.servicios import documentos, sistema
from app.servicios.empresas import catalogo, descriptor, existe_fn, firmas, formato_cliente, formato_dict, usuarios_funcion
from app.servicios.indicadores import buscador_inpc
from app.servicios.periodos import (
    cargar_ejercicio,
    carga_vigente,
    checklist_vigente,
    datos_adicionales,
    datos_completos,
    estados_vigentes,
    papel_vigente,
    requeridos,
    saldo_anterior_fn,
    texto_periodo,
)

# ============================================================ Módulo 1 ======

SINONIMOS = {
    "clave": ("CLAVE", "CUENTA", "CODIGO", "NO. CUENTA", "NO CUENTA", "NUMERO DE CUENTA", "NO. DE LA CUENTA"),
    "desc": ("DESCRIPCION", "CONCEPTO", "NOMBRE", "NOMBRE DE LA CUENTA"),
    "si": ("SALDO INICIAL", "S.I.", "SI", "INICIAL"),
    "car": ("CARGOS", "CARGO", "DEBE"),
    "abo": ("ABONOS", "ABONO", "HABER"),
    "sf": ("SALDO FINAL", "S.F.", "SF", "FINAL"),
}


def _norm(v) -> str:
    s = unicodedata.normalize("NFKD", str(v or "")).encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", s).strip().upper()


def _numero(v):
    if v is None:
        return None
    if isinstance(v, (int, float, Decimal)):
        return r2(v)
    s = str(v).strip().replace("$", "").replace(",", "").replace(" ", "")
    if s == "":
        return None
    if s == "-":
        return Decimal("0.00")
    neg = s.startswith("(") and s.endswith(")")
    try:
        d = Decimal(s.strip("()"))
    except InvalidOperation as e:
        raise ValueError(f"IMPORTE INVÁLIDO '{v}'") from e
    return r2(-d if neg else d)


def _filas_crudas(nombre: str, contenido: bytes) -> list[tuple]:
    ext = nombre.lower().rsplit(".", 1)[-1]
    if ext in ("xlsx", "xlsm"):
        wb = load_workbook(io.BytesIO(contenido), read_only=True, data_only=True)
        return [tuple(r) for r in wb.worksheets[0].iter_rows(values_only=True)]
    if ext == "csv":
        try:
            texto = contenido.decode("utf-8-sig")
        except UnicodeDecodeError:
            texto = contenido.decode("latin-1")
        dialecto = csv.Sniffer().sniff(texto[:4000], delimiters=",;\t|") if texto.strip() else csv.excel
        return [tuple(r) for r in csv.reader(io.StringIO(texto), dialecto)]
    raise ErrorNegocio(415, "FORMATO NO PERMITIDO", "SOLO SE ACEPTAN ARCHIVOS .XLSX O .CSV (GUARDE LOS .XLS COMO .XLSX).")


def leer_archivo_balanza(nombre: str, contenido: bytes) -> dict[str, dict]:
    filas = _filas_crudas(nombre, contenido)
    cols, inicio = None, 0
    for i, fila in enumerate(filas[:25]):
        encabezados = [_norm(c) for c in fila]
        mapa = {}
        for campo, opciones in SINONIMOS.items():
            for j, h in enumerate(encabezados):
                if h in opciones or any(h.startswith(o) for o in opciones if len(o) > 3):
                    mapa.setdefault(campo, j)
        if "clave" in mapa and "sf" in mapa:
            cols, inicio = mapa, i + 1
            break
    if not cols:
        raise ErrorNegocio(422, "NO SE ENCONTRARON LOS ENCABEZADOS", "EL ARCHIVO DEBE TENER LAS COLUMNAS CLAVE, DESCRIPCION, SALDO INICIAL, CARGOS, ABONOS Y SALDO FINAL.")
    salida, errores = {}, []
    for n, fila in enumerate(filas[inicio:], start=inicio + 1):
        celda = lambda c: fila[cols[c]] if c in cols and cols[c] < len(fila) else None  # noqa: E731
        bruto = celda("clave")
        if bruto is None or str(bruto).strip() == "":
            continue
        digitos = re.sub(r"\D", "", str(bruto).split(".")[0] if isinstance(bruto, float) else str(bruto))
        if len(digitos) == 4:
            digitos = clave16(digitos)
        if len(digitos) != 16 or not clave_valida(digitos):
            errores.append({"fila": n, "mensaje": f"CLAVE '{bruto}' NO CUMPLE 4 NIVELES DE 4 DÍGITOS (RUBROS 1-9)"})
            continue
        if digitos in salida:
            errores.append({"fila": n, "mensaje": f"CLAVE {fmt_clave(digitos)} DUPLICADA"})
            continue
        try:
            salida[digitos] = {"fila": n, "desc": _norm(celda("desc"))[:200], **{c: _numero(celda(c)) for c in ("si", "car", "abo", "sf")}}
        except ValueError as e:
            errores.append({"fila": n, "mensaje": str(e)})
    if errores:
        raise ErrorNegocio(422, "EL ARCHIVO TIENE ERRORES DE FORMATO", f"{len(errores)} FILA(S) CON ERROR", {"errores": errores[:50]})
    if not salida:
        raise ErrorNegocio(422, "EL ARCHIVO NO TIENE CUENTAS")
    return salida


def evaluar_carga(db: Session, carga: BalanzaCarga) -> tuple[list[dict], dict]:
    periodo = db.get(Periodo, carga.periodo_id)
    detalles = db.scalars(select(BalanzaDetalle).where(BalanzaDetalle.carga_id == carga.id)).all()
    archivo = {d.clave16: {"si": d.saldo_inicial, "car": d.cargos, "abo": d.abonos, "sf": d.saldo_final, "desc": d.descripcion_archivo} for d in detalles}
    cat = catalogo(db, periodo.empresa_id)
    filas = construir_filas(archivo, descriptor(cat))
    val = validar(filas, existe_fn(cat), saldo_anterior_fn(db, periodo), sistema.tolerancia(db))
    for f in filas:
        f["edicion"] = regla_edicion(f)
        f["existe"] = f["clave"] in cat
    return filas, val


def _registrar_validacion(db: Session, carga: BalanzaCarga, val: dict) -> None:
    if carga.estado != "GUARDADA":
        carga.estado = "CON_INCIDENCIAS" if val["bloqueante"] else "VALIDA"
    carga.resumen_validacion = a_json({k: val[k] for k in ("sumas", "bloqueante")} | {
        "v0": len(val["v0"]), "v1": len(val["v1"]), "v2": len(val["v2"]["errores"]), "v3": len(val["v3"]["errores"]),
        "v3Tolerados": len(val["v3"]["tolerados"]), "v4": len(val["v4"]["errores"]),
    })
    db.execute(ValidacionIncidencia.__table__.delete().where(ValidacionIncidencia.carga_id == carga.id))
    for v in val["v0"]:
        db.add(ValidacionIncidencia(carga_id=carga.id, validacion="V0", estado="ERROR", clave16=v["clave"], mensaje=f"FALTA: {', '.join(v['campos'])}"))
    for v in val["v1"]:
        db.add(ValidacionIncidencia(carga_id=carga.id, validacion="V1", estado="ERROR", clave16=v["clave"], mensaje="CLAVE INEXISTENTE EN CATÁLOGO"))
    for clave_v, k in (("V2", "v2"), ("V3", "v3"), ("V4", "v4")):
        for estado, lista in (("ERROR", val[k]["errores"]), ("TOLERADO", val[k]["tolerados"])):
            for x in lista:
                db.add(ValidacionIncidencia(carga_id=carga.id, validacion=clave_v, estado=estado, clave16=x["clave"], diferencia=x["dif"], mensaje=f"DIFERENCIA {x['dif']}"))


def procesar_balanza(db: Session, u: Usuario, periodo: Periodo, nombre: str, contenido: bytes) -> BalanzaCarga:
    if periodo.estado != "CAPTURA":
        raise conflicto("LA BALANZA SOLO SE CARGA EN ESTADO CAPTURA")
    archivo = leer_archivo_balanza(nombre, contenido)
    version = (db.scalar(select(func.max(BalanzaCarga.version)).where(BalanzaCarga.periodo_id == periodo.id)) or 0) + 1
    db.execute(update(BalanzaCarga).where(BalanzaCarga.periodo_id == periodo.id, BalanzaCarga.es_vigente.is_(True)).values(es_vigente=False, estado="REEMPLAZADA"))
    db.execute(update(PapelTrabajo).where(PapelTrabajo.periodo_id == periodo.id, PapelTrabajo.vigente.is_(True)).values(vigente=False))
    db.flush()
    seguro = re.sub(r"[^A-Za-z0-9._-]", "_", nombre)[-80:]
    ruta, h = almacenamiento.guardar(f"balanzas/{periodo.empresa_id}/{periodo.anio}-{periodo.mes:02d}/v{version}_{seguro}", contenido)
    carga = BalanzaCarga(periodo_id=periodo.id, archivo_nombre=nombre.upper()[:200], archivo_ruta=ruta, hash=h, version=version, estado="CON_INCIDENCIAS", es_vigente=True, cargado_por=u.id)
    db.add(carga)
    db.flush()
    cat = catalogo(db, periodo.empresa_id)
    for cl, v in archivo.items():
        db.add(BalanzaDetalle(carga_id=carga.id, fila=v["fila"], clave16=cl, descripcion_archivo=v["desc"], saldo_inicial=v["si"], cargos=v["car"], abonos=v["abo"], saldo_final=v["sf"], cuenta_empresa_id=cat[cl].id if cl in cat else None))
    db.flush()
    _, val = evaluar_carga(db, carga)
    _registrar_validacion(db, carga, val)
    sistema.registrar(db, u, "BALANZA CARGADA", f"{carga.archivo_nombre} · V{version}", periodo.empresa_id, periodo.id)
    return carga


def revalidar(db: Session, carga: BalanzaCarga) -> dict:
    _, val = evaluar_carga(db, carga)
    _registrar_validacion(db, carga, val)
    return val


def guardar_balanza(db: Session, u: Usuario, carga: BalanzaCarga) -> None:
    periodo = db.get(Periodo, carga.periodo_id)
    if periodo.estado != "CAPTURA" or not carga.es_vigente:
        raise conflicto("SOLO SE GUARDA LA BALANZA VIGENTE EN ESTADO CAPTURA")
    filas, val = evaluar_carga(db, carga)
    if val["bloqueante"]:
        raise conflicto("LA BALANZA TIENE INCIDENCIAS QUE IMPIDEN GUARDARLA", "RESUELVA LAS VALIDACIONES MARCADAS EN ROJO.")
    carga.estado, carga.guardado_en = "GUARDADA", ahora()
    _registrar_validacion(db, carga, val)
    _cifras(db, periodo.id, "M1", {"SUMA_DEUDORAS": val["sumas"]["deudoras"], "SUMA_ACREEDORAS": val["sumas"]["acreedoras"]})
    sistema.registrar(db, u, "BALANZA VALIDADA Y GUARDADA", texto_periodo(periodo), periodo.empresa_id, periodo.id)


def crear_clave(db: Session, u: Usuario, empresa_id: int, clave: str, descripcion: str) -> CuentaEmpresa:
    if not clave_valida(clave) or nivel_clave(clave) != 4:
        raise conflicto("CLAVE INVÁLIDA", "SOLO SE PUEDEN CREAR SUBCUENTAS ANALÍTICAS (NIVEL 4) DE 16 DÍGITOS.")
    cat = catalogo(db, empresa_id)
    if clave in cat:
        raise conflicto("LA CLAVE YA EXISTE EN EL CATÁLOGO")
    if clave[:12] + "0000" not in cat:
        raise conflicto("LA CUENTA DE MAYOR NO EXISTE", f"NO EXISTE LA CUENTA {fmt_clave(clave[:12] + '0000')}.")
    c = CuentaEmpresa(empresa_id=empresa_id, clave16=clave, nivel=4, descripcion=descripcion.upper().strip()[:150], naturaleza=naturaleza_clave(clave), creada_por=u.id)
    db.add(c)
    db.flush()
    db.execute(
        update(BalanzaDetalle)
        .where(
            BalanzaDetalle.clave16 == clave,
            BalanzaDetalle.cuenta_empresa_id.is_(None),
            BalanzaDetalle.carga_id.in_(select(BalanzaCarga.id).join(Periodo).where(Periodo.empresa_id == empresa_id, Periodo.estado != "PUBLICADO")),
        )
        .values(cuenta_empresa_id=c.id)
    )
    sistema.registrar(db, u, "CLAVE CONTABLE CREADA", f"{fmt_clave(clave)} {c.descripcion}", empresa_id)
    return c


def archivo_ejemplo(db: Session, periodo: Periodo, variante: str | None = None) -> tuple[str, bytes, str]:
    """Genera un archivo de balanza de ejemplo (solo modo demostración)."""
    if not settings.demo:
        raise ErrorNegocio(404, "NO DISPONIBLE", "LOS ARCHIVOS DE EJEMPLO SOLO EXISTEN EN MODO DEMOSTRACIÓN.")
    e = periodo.empresa
    if not variante:
        if periodo.escenario_demo != "INCIDENCIAS":
            variante = "LIMPIO"
        else:
            variante = "CORREGIDA" if db.scalar(select(func.count()).select_from(BalanzaCarga).where(BalanzaCarga.periodo_id == periodo.id)) else "INCIDENCIAS"
    hojas = simulador.hojas_archivo_ejemplo(e.rfc, e.demo_escala or 1, e.demo_cuenta_nueva, periodo.mes, variante)
    cat = catalogo(db, e.id)
    base = descriptor(cat)
    desc = lambda cl: base(cl) or (simulador.DESCRIPCION_CUENTA_NUEVA if cl == simulador.K["SANTANDER"] else "")  # noqa: E731
    filas = construir_filas({cl: dict(v) for cl, v in hojas.items()}, desc)
    sufijo = "" if variante != "CORREGIDA" else "_CORREGIDA"
    nombre = f"BALANZA_{MESES[periodo.mes - 1]}_{periodo.anio}_{e.rfc}{sufijo}.xlsx"
    return nombre, documentos.excel_balanza(e.razon_social, e.rfc, f"BALANZA {MESES[periodo.mes - 1]} {periodo.anio}", filas), variante


# ============================================================ Módulo 2 ======


def cargar_plantilla(db: Session, u: Usuario, periodo: Periodo) -> PlantillaExcel:
    if periodo.estado != "CAPTURA":
        raise conflicto("LA PLANTILLA SOLO SE CARGA EN ESTADO CAPTURA")
    pl = db.scalar(
        select(PlantillaExcel).where(PlantillaExcel.tipo_sociedad_id == periodo.empresa.tipo_sociedad_id, PlantillaExcel.activa.is_(True)).order_by(PlantillaExcel.version.desc()).limit(1)
    )
    if not pl:
        raise conflicto("NO HAY PLANTILLA PARA EL TIPO DE SOCIEDAD", "EL SA DEBE REGISTRAR UNA PLANTILLA EXCEL.")
    periodo.plantilla_id = pl.id
    sistema.registrar(db, u, "PLANTILLA EXCEL CARGADA", f"{pl.nombre} V{pl.version}", periodo.empresa_id, periodo.id)
    return pl


def guardar_datos(db: Session, u: Usuario, periodo: Periodo, datos: dict[str, str]) -> None:
    if periodo.estado != "CAPTURA":
        raise conflicto("LOS DATOS SOLO SE CAPTURAN EN ESTADO CAPTURA")
    permitidos = {"inpc", "inpcDic", "coeficiente", "sua"}
    actuales = datos_adicionales(db, periodo.id)
    for k, v in datos.items():
        if k not in permitidos or v in (None, ""):
            continue
        try:
            Decimal(str(v))
        except InvalidOperation as e:
            raise ErrorNegocio(422, "VALOR INVÁLIDO", f"{k.upper()} DEBE SER NUMÉRICO") from e
        d = actuales.get(k) or DatoAdicional(periodo_id=periodo.id, clave=k)
        d.valor, d.fuente, d.capturado_por, d.capturado_en = str(v), "MANUAL", u.id, ahora()
        db.add(d)
    sistema.registrar(db, u, "INFORMACIÓN ADICIONAL CAPTURADA", ", ".join(k.upper() for k in datos if datos[k]), periodo.empresa_id, periodo.id)


def parametros_papeles(db: Session, periodo: Periodo, ajuste: Decimal) -> ParametrosPapeles:
    e = periodo.empresa
    datos = {k: v.valor for k, v in datos_adicionales(db, periodo.id).items()}
    extra = {}
    if datos.get("inpc"):
        extra[(periodo.anio, periodo.mes)] = Decimal(datos["inpc"])
    if datos.get("inpcDic"):
        extra[(periodo.anio - 1, 12)] = Decimal(datos["inpcDic"])
    par = db.scalar(select(EmpresaParametroAnual).where(EmpresaParametroAnual.empresa_id == e.id, EmpresaParametroAnual.ejercicio == periodo.anio))
    coef = par.coeficiente_utilidad if par and par.coeficiente_utilidad is not None else Decimal(datos.get("coeficiente") or "0")
    saldos = {s.tipo: s for s in db.scalars(select(SaldoFiscal).where(SaldoFiscal.empresa_id == e.id, SaldoFiscal.ejercicio == periodo.anio))}
    return ParametrosPapeles(
        anio=periodo.anio,
        mes=periodo.mes,
        inpc=buscador_inpc(db, extra),
        coeficiente=coef,
        tasa_isr=par.tasa_isr if par else Decimal("0.30"),
        tiene_trabajadores=e.tiene_trabajadores,
        sua_declarado=Decimal(datos["sua"]) if datos.get("sua") else None,
        perdidas=[{"ejercicio": p.ejercicio_origen, "monto": p.monto, "amortizadoPrevio": p.amortizado_previo} for p in db.scalars(select(PerdidaFiscal).where(PerdidaFiscal.empresa_id == e.id))],
        cufin={"saldoInicial": saldos["CUFIN"].saldo_inicial, "periodo": saldos["CUFIN"].periodo_actualizacion} if "CUFIN" in saldos else None,
        cuca={"saldoInicial": saldos["CUCA"].saldo_inicial, "periodo": saldos["CUCA"].periodo_actualizacion} if "CUCA" in saldos else None,
        activos=[
            {"nombre": a.descripcion, "moi": a.moi, "tasaContable": a.tasa_contable, "tasaFiscal": a.tasa_fiscal, "fecha": a.fecha_adquisicion}
            for a in db.scalars(select(ActivoFijo).where(ActivoFijo.empresa_id == e.id, ActivoFijo.activo.is_(True)))
        ],
        ajuste_resultado=ajuste,
    )


def validar_generar_papeles(db: Session, periodo: Periodo) -> None:
    if periodo.estado != "CAPTURA":
        raise conflicto("LOS PAPELES SOLO SE GENERAN EN ESTADO CAPTURA")
    c = carga_vigente(db, periodo.id)
    if not c or c.estado != "GUARDADA":
        raise conflicto("REQUIERE BALANZA VALIDADA (MÓDULO 1)")
    if not periodo.plantilla_id:
        raise conflicto("CARGUE PRIMERO LA PLANTILLA EXCEL")
    if not datos_completos(requeridos(db, periodo.empresa, periodo)):
        raise conflicto("FALTA INFORMACIÓN ADICIONAL", "CAPTURE LOS DATOS SOLICITADOS (INPC, SUA, TASAS).")


def generar_papeles(db: Session, u: Usuario, periodo_id: int) -> dict:
    periodo = db.get(Periodo, periodo_id)
    validar_generar_papeles(db, periodo)
    previo = papel_vigente(db, periodo.id) or db.scalar(select(PapelTrabajo).where(PapelTrabajo.periodo_id == periodo.id).order_by(PapelTrabajo.version.desc()).limit(1))
    ajuste = Decimal("0") if periodo.requiere_recalculo or not previo else previo.ajuste_resultado
    ej = cargar_ejercicio(db, periodo.empresa_id, periodo.anio, periodo.mes)
    pt = papeles_trabajo(ej, parametros_papeles(db, periodo, ajuste))
    version = (db.scalar(select(func.max(PapelTrabajo.version)).where(PapelTrabajo.periodo_id == periodo.id)) or 0) + 1
    db.execute(update(PapelTrabajo).where(PapelTrabajo.periodo_id == periodo.id).values(vigente=False))
    e = periodo.empresa
    xlsx = documentos.excel_papeles(e.razon_social, e.rfc, periodo.anio, periodo.mes, pt, firmas(db, e.id))
    ruta, _ = almacenamiento.guardar(f"papeles/{e.id}/{periodo.anio}-{periodo.mes:02d}/PAPELES_TRABAJO_V{version}.xlsx", xlsx)
    papel = PapelTrabajo(periodo_id=periodo.id, plantilla_id=periodo.plantilla_id, version=version, vigente=True, ajuste_resultado=ajuste, resultado=a_json(pt), archivo_ruta=ruta, generado_por=u.id)
    db.add(papel)
    periodo.requiere_recalculo = False
    _cifras(db, periodo.id, "M2", {k.upper(): v for k, v in pt["resumen"].items()})
    sistema.registrar(db, u, "PAPELES DE TRABAJO GENERADOS", f"VERSIÓN {version} · ISR · IVA · SEG. SOCIAL · FISCAL · INFORMATIVAS · CIERRE", e.id, periodo.id)
    db.commit()
    return {"papelId": papel.id, "version": version}


def _cifras(db: Session, periodo_id: int, origen: str, valores: dict) -> None:
    db.execute(CifraControl.__table__.delete().where(CifraControl.periodo_id == periodo_id, CifraControl.origen == origen))
    for k, v in valores.items():
        db.add(CifraControl(periodo_id=periodo_id, origen=origen, concepto=k[:40], valor=r2(v)))


# ============================================================ Módulo 3 ======


def resolver_formato(db: Session, u: Usuario, periodo: Periodo, origen: str, formato_id: int | None) -> dict:
    if origen == "CLIENTE":
        f = formato_cliente(db, periodo.empresa_id)
        if not f:
            raise conflicto("LA EMPRESA NO TIENE FORMATO PERSONALIZADO", "CREE EL FORMATO (OPCIÓN 1) O ELIJA OTRA OPCIÓN.")
        return formato_dict(f)
    f = db.get(FormatoEF, formato_id) if formato_id else None
    if not f:
        raise conflicto("SELECCIONE UN FORMATO")
    if origen == "COPIA":
        if f.origen != "CLIENTE" or f.empresa_id == periodo.empresa_id:
            raise conflicto("EL FORMATO A COPIAR DEBE SER DE OTRO CLIENTE")
        copia = FormatoEF(nombre=f"{f.nombre} (COPIA)"[:120], origen="CLIENTE", empresa_id=periodo.empresa_id, color=f.color, detalle=f.detalle, firmas=f.firmas, leyenda=f.leyenda, creado_por=u.id)
        db.add(copia)
        db.flush()
        sistema.registrar(db, u, "FORMATO COPIADO ENTRE CLIENTES", copia.nombre, periodo.empresa_id, periodo.id)
        return formato_dict(copia)
    if f.origen != "SUPERVISOR":
        raise conflicto("EL FORMATO NO ES DE SUPERVISOR / GERENTE")
    return formato_dict(f)


def _con_variacion(columnas, rows, variacion):
    if not variacion or len(columnas) < 2:
        return columnas, rows, None
    cols = [*columnas[:2], "VARIACIÓN", *columnas[2:]]
    nuevas = []
    for r in rows:
        if r.get("valores"):
            v = r["valores"]
            r = {**r, "valores": [v[0], v[1], r2(v[1] - v[0]), *v[2:]]}
        nuevas.append(r)
    return cols, nuevas, 2


def validar_generar_estados(db: Session, periodo: Periodo) -> None:
    if periodo.estado not in ("APROBADO", "PUBLICADO"):
        raise conflicto("MÓDULO BLOQUEADO", "LOS ESTADOS FINANCIEROS SE GENERAN CUANDO EL PROCESO ESTÁ APROBADO.")


def generar_estados(db: Session, u: Usuario, periodo_id: int, cfg: dict) -> dict:
    periodo = db.get(Periodo, periodo_id)
    validar_generar_estados(db, periodo)
    formato = cfg["formato"]
    ej = cargar_ejercicio(db, periodo.empresa_id, periodo.anio, periodo.mes)
    desc = descriptor(catalogo(db, periodo.empresa_id))
    m, anio, det = periodo.mes, periodo.anio, formato["detalle"]
    tol = sistema.tolerancia(db)
    cuadre = lambda difs: {"cuadra": all(abs(d) <= tol for d in difs), "diferencia": max((abs(d) for d in difs), default=Decimal("0"))}  # noqa: E731
    ok = {"cuadra": True, "diferencia": Decimal("0")}
    docs = {}
    if cfg["alcance"] == "MENSUAL":
        prev = m > 1 and (m - 1) in ej.meses
        bg_cols = [Punto(m - 1), Punto(m)] if prev else [Punto(m)]
        er_cols = ([Rango(m - 1, m - 1)] if prev else []) + [Rango(m, m), Rango(1 if 1 in ej.meses else min(ej.meses), m)]
        fl_cols = [Rango(m - 1, m - 1), Rango(m, m)] if prev else [Rango(m, m)]
        bg = balance_general(ej, bg_cols, det, desc)
        docs["BG"] = ("BALANCE GENERAL COMPARATIVO", al_cierre(anio, m), [MESES[c.mes - 1] for c in bg_cols], bg["rows"], prev, cuadre(bg["totales"]["diferencia"]))
        er = estado_resultados(ej, er_cols, det)
        docs["ER"] = ("ESTADO DE RESULTADOS COMPARATIVO MENSUAL", del_periodo(anio, 1, m), [*([MESES[m - 2]] if prev else []), MESES[m - 1], f"ACUMULADO ENE-{MESES[m - 1][:3]}"], er["rows"], prev, ok)
        vc = variaciones_capital(ej, m, m)
        docs["ECC"] = ("ESTADO DE MOVIMIENTOS EN EL CAPITAL CONTABLE", del_periodo(anio, m, m), vc["columnas"], vc["rows"], False, ok)
        fe = flujo_efectivo(ej, fl_cols)
        docs["EFE"] = ("ESTADO DE FLUJOS DE EFECTIVO (MÉTODO INDIRECTO)", del_periodo(anio, m, m), [MESES[c.hasta - 1] for c in fl_cols], fe["rows"], prev, cuadre(fe["diferencia"]))
        desde, hasta = 1, m
    else:
        desde, hasta = int(cfg["desde"]), int(cfg["hasta"])
        if not (1 <= desde <= hasta <= m):
            raise conflicto("RANGO DE MESES INVÁLIDO", f"ELIJA MESES ENTRE ENERO Y {MESES[m - 1]}.")
        rango = [Rango(desde, hasta)]
        etiqueta = MESES[hasta - 1] if desde == hasta else f"{MESES[desde - 1][:3]}-{MESES[hasta - 1][:3]} {anio}"
        bg = balance_general(ej, [Punto(hasta)], det, desc)
        docs["BG"] = ("BALANCE GENERAL", al_cierre(anio, hasta), [f"AL {ultimo_dia(anio, hasta)} {MESES[hasta - 1][:3]}"], bg["rows"], False, cuadre(bg["totales"]["diferencia"]))
        docs["ER"] = ("ESTADO DE RESULTADOS", del_periodo(anio, desde, hasta), [etiqueta], estado_resultados(ej, rango, det)["rows"], False, ok)
        vc = variaciones_capital(ej, desde, hasta)
        docs["ECC"] = ("ESTADO DE MOVIMIENTOS EN EL CAPITAL CONTABLE", del_periodo(anio, desde, hasta), vc["columnas"], vc["rows"], False, ok)
        fe = flujo_efectivo(ej, rango)
        docs["EFE"] = ("ESTADO DE FLUJOS DE EFECTIVO (MÉTODO INDIRECTO)", del_periodo(anio, desde, hasta), [etiqueta], fe["rows"], False, cuadre(fe["diferencia"]))

    db.execute(update(EstadoFinanciero).where(EstadoFinanciero.periodo_id == periodo.id, EstadoFinanciero.vigente.is_(True)).values(vigente=False))
    version = (db.scalar(select(func.max(EstadoFinanciero.version)).where(EstadoFinanciero.periodo_id == periodo.id)) or 0) + 1
    ids = {}
    for tipo, (titulo, per, cols, rows, var, cuadra) in docs.items():
        cols2, rows2, col_var = _con_variacion(cols, rows, var)
        contenido = a_json({"tipo": tipo, "titulo": titulo, "periodoTexto": per, "columnas": cols2, "rows": rows2, "columnaVariacion": col_var, "cuadra": cuadra["cuadra"], "diferenciaCuadre": cuadra["diferencia"], "formato": formato})
        ef = EstadoFinanciero(periodo_id=periodo.id, tipo=tipo, formato=formato, alcance=cfg["alcance"], mes_desde=desde, mes_hasta=hasta, contenido=contenido, version=version, generado_por=u.id)
        db.add(ef)
        db.flush()
        ids[tipo] = ef.id
    periodo.m3_config = a_json({"origen": cfg["origen"], "formato": formato, "alcance": cfg["alcance"], "desde": desde, "hasta": hasta})
    er_tot = estado_resultados(ej, [Rango(1 if 1 in ej.meses else min(ej.meses), m)])["totales"]
    _cifras(db, periodo.id, "M3", {"RESULTADO_CONTABLE": er_tot["utilidad"][0], "COSTO_VENDIDO": er_tot["cdv"][0]})
    sistema.registrar(db, u, "ESTADOS FINANCIEROS GENERADOS", f"{formato['nombre']} · {'COMPARATIVO MENSUAL' if cfg['alcance'] == 'MENSUAL' else 'PERIODO ESPECÍFICO'}", periodo.empresa_id, periodo.id)
    db.commit()
    return {"estados": ids, "version": version}


# ============================================================ Módulo 4 ======


def ejecutar_checklist(db: Session, u: Usuario, periodo: Periodo) -> ChecklistEjecucion:
    if periodo.estado != "APROBADO":
        raise conflicto("EL CHECKLIST SE EJECUTA CON EL PROCESO APROBADO")
    if len(estados_vigentes(db, periodo.id)) < 4:
        raise conflicto("PRIMERO GENERE LOS ESTADOS FINANCIEROS (MÓDULO 3)")
    papel = papel_vigente(db, periodo.id)
    if not papel:
        raise conflicto("NO HAY PAPELES DE TRABAJO VIGENTES")
    tol = sistema.tolerancia(db)
    ej = cargar_ejercicio(db, periodo.empresa_id, periodo.anio, periodo.mes)
    pt = papeles_trabajo(ej, parametros_papeles(db, periodo, papel.ajuste_resultado))
    c = cruces(ej, periodo.mes, pt, tol)
    ejec = ChecklistEjecucion(periodo_id=periodo.id, tolerancia=tol, dif_maxima=c["maxDif"], resultado="OK" if c["ok"] else "BLOQUEADO", detalle=a_json(c), ejecutado_por=u.id)
    estado = lambda d: "OK" if d == 0 else "TOLERADO" if d <= tol else "NO COINCIDE"  # noqa: E731
    ejec.cruces = [
        ChecklistCruce(numero=1, concepto="RESULTADO CONTABLE: ER VS FISCAL VS BALANCE GENERAL", valor_a=c["c1"]["er"], valor_b=c["c1"]["m2"], valor_c=c["c1"]["bg"], diferencia=c["c1"]["dif"], estado=estado(c["c1"]["dif"])),
        ChecklistCruce(numero=2, concepto="COSTO DE LO VENDIDO VS ESTADO DE RESULTADOS", valor_a=c["c2"]["m2"], valor_b=c["c2"]["er"], diferencia=c["c2"]["dif"], estado=estado(c["c2"]["dif"])),
        ChecklistCruce(numero=3, concepto="PAPELES DE TRABAJO VS BALANZA", valor_a=c["c3"]["papeles"], valor_b=c["c3"]["balanza"], diferencia=c["c3"]["dif"], estado=estado(c["c3"]["dif"])),
    ]
    db.add(ejec)
    det = f"DENTRO DE TOLERANCIA (DIF. MÁX. {c['maxDif']})" if c["ok"] else f"DISCREPANCIA DE {c['maxDif']} — BLOQUEO DE AUDITORÍA"
    sistema.registrar(db, u, "CHECKLIST FINAL EJECUTADO", det, periodo.empresa_id, periodo.id)
    if c["ok"]:
        sistema.notificar(db, usuarios_funcion(db, periodo.empresa_id, "AUTORIZA"), "LISTO PARA AUTORIZAR Y PUBLICAR", f"{periodo.empresa.razon_social} · {texto_periodo(periodo)}", f"/empresas/{periodo.empresa_id}/modulo4")
    return ejec


def tipos_cedula(tiene_trabajadores: bool) -> list[str]:
    return [t for t in TIPOS_CEDULA if t != "IMSS" or tiene_trabajadores]


def contenido_resumen(db: Session, periodo: Periodo) -> dict:
    papel = papel_vigente(db, periodo.id)
    if not papel:
        raise conflicto("NO HAY PAPELES DE TRABAJO VIGENTES")
    ej = cargar_ejercicio(db, periodo.empresa_id, periodo.anio, periodo.mes)
    pt = papeles_trabajo(ej, parametros_papeles(db, periodo, papel.ajuste_resultado))
    return a_json(contenido_cedula("RESUMEN", ej, periodo.anio, periodo.mes, pt, sistema.tolerancia(db), descriptor(catalogo(db, periodo.empresa_id))))


def validar_publicar(db: Session, periodo: Periodo) -> None:
    if periodo.estado != "APROBADO":
        raise conflicto("SOLO SE PUBLICA UN PROCESO APROBADO")
    chk = checklist_vigente(db, periodo.id)
    if not chk or chk.resultado != "OK":
        raise conflicto("EL CHECKLIST FINAL NO ESTÁ APROBADO", "EJECUTE LOS CRUCES DEL MÓDULO 4 DENTRO DE TOLERANCIA.")


def emitir_cedulas(db: Session, u: Usuario, periodo: Periodo, generar_pdf: bool = True) -> list[Cedula]:
    e = periodo.empresa
    papel = papel_vigente(db, periodo.id)
    ej = cargar_ejercicio(db, e.id, periodo.anio, periodo.mes)
    pt = papeles_trabajo(ej, parametros_papeles(db, periodo, papel.ajuste_resultado))
    tol = sistema.tolerancia(db)
    desc = descriptor(catalogo(db, e.id))
    fs = firmas(db, e.id)
    color = (formato_cliente(db, e.id).color if formato_cliente(db, e.id) else "AZUL")
    salida = []
    for tipo in tipos_cedula(e.tiene_trabajadores):
        contenido = a_json(contenido_cedula(tipo, ej, periodo.anio, periodo.mes, pt, tol, desc))
        prev = db.scalar(select(func.max(Cedula.version)).where(Cedula.periodo_id == periodo.id, Cedula.tipo == tipo)) or 0
        db.execute(update(Cedula).where(Cedula.periodo_id == periodo.id, Cedula.tipo == tipo, Cedula.revocada_en.is_(None)).values(revocada_en=ahora()))
        ced = Cedula(periodo_id=periodo.id, empresa_id=e.id, anio=periodo.anio, mes=periodo.mes, tipo=tipo, contenido=contenido, version=prev + 1, autorizado_por=u.id, firmante_nombre=u.nombre)
        if generar_pdf:
            pdf = documentos.pdf_cedula(e.razon_social, e.rfc, contenido, fs, f"CÉDULA AUTORIZADA POR {u.nombre} · {ahora():%d/%m/%Y}", color)
            ced.archivo_ruta, ced.hash = almacenamiento.guardar(f"cedulas/{e.id}/{periodo.anio}-{periodo.mes:02d}/{tipo}_V{prev + 1}.pdf", pdf)
        db.add(ced)
        salida.append(ced)
    return salida


def publicar(db: Session, u: Usuario, periodo_id: int) -> dict:
    periodo = db.get(Periodo, periodo_id)
    validar_publicar(db, periodo)
    cedulas = emitir_cedulas(db, u, periodo)
    from app.servicios.periodos import _transicion

    _transicion(db, periodo, u, "PUBLICADO")
    periodo.publicado_en = ahora()
    sistema.registrar(db, u, "RESUMEN EJECUTIVO PUBLICADO", f"{texto_periodo(periodo)} · {len(cedulas)} CÉDULAS AUTORIZADAS", periodo.empresa_id, periodo.id)
    clientes = db.scalars(select(ClienteEmpresa.usuario_id).where(ClienteEmpresa.empresa_id == periodo.empresa_id)).all()
    sistema.notificar(db, clientes, "NUEVAS CÉDULAS DISPONIBLES", f"{periodo.empresa.razon_social} · {texto_periodo(periodo)}", "/cliente")
    sistema.notificar(db, usuarios_funcion(db, periodo.empresa_id, "ELABORA", "REVISA"), "PERIODO PUBLICADO", f"{periodo.empresa.razon_social} · {texto_periodo(periodo)}", f"/empresas/{periodo.empresa_id}/cedulas")
    db.commit()
    return {"cedulas": [c.id for c in cedulas]}


def pdf_de_cedula(db: Session, ced: Cedula) -> bytes:
    """Regresa el PDF guardado; si la cédula es histórica (sembrada) lo genera y lo guarda la primera vez."""
    if ced.archivo_ruta:
        return almacenamiento.leer(ced.archivo_ruta)
    e = db.get(Periodo, ced.periodo_id).empresa
    f = formato_cliente(db, e.id)
    pdf = documentos.pdf_cedula(e.razon_social, e.rfc, ced.contenido, firmas(db, e.id), f"CÉDULA AUTORIZADA POR {ced.firmante_nombre} · {ced.autorizado_en:%d/%m/%Y}", f.color if f else "AZUL")
    ced.archivo_ruta, ced.hash = almacenamiento.guardar(f"cedulas/{e.id}/{ced.anio}-{ced.mes:02d}/{ced.tipo}_V{ced.version}.pdf", pdf)
    db.commit()
    return pdf
