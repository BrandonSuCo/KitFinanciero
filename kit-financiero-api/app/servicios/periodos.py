"""Periodos: consulta del estado del proceso, carga del ejercicio contable y máquina de estados del flujo.

CAPTURA → EN_REVISION → APROBADO → PUBLICADO
EN_REVISION → CAPTURA (devolución con observaciones)
APROBADO → CAPTURA (detener emisión por discrepancias del M4)
"""

from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.contable.catalogo import padre_clave
from app.contable.estados import Ejercicio
from app.contable.papeles import sua_ejemplo
from app.contable.reportes import MESES
from app.core.db import ahora
from app.core.errores import conflicto
from app.core.seguridad import empresas_visibles, puede
from app.modelos import (
    BalanzaCarga,
    BalanzaDetalle,
    Cedula,
    ChecklistEjecucion,
    DatoAdicional,
    Empresa,
    EmpresaParametroAnual,
    EstadoFinanciero,
    IndicadorValor,
    Observacion,
    PapelTrabajo,
    Periodo,
    PeriodoTransicion,
    PlantillaExcel,
    Usuario,
)
from app.servicios import sistema
from app.servicios.empresas import periodo_actual, usuarios_funcion
from app.servicios.indicadores import indicador_inpc

# ------------------------------------------------------------------ lecturas


def texto_periodo(p: Periodo) -> str:
    return f"{MESES[p.mes - 1]} {p.anio}"


def carga_vigente(db: Session, periodo_id: int) -> BalanzaCarga | None:
    return db.scalar(select(BalanzaCarga).where(BalanzaCarga.periodo_id == periodo_id, BalanzaCarga.es_vigente.is_(True)))


def papel_vigente(db: Session, periodo_id: int) -> PapelTrabajo | None:
    return db.scalar(select(PapelTrabajo).where(PapelTrabajo.periodo_id == periodo_id, PapelTrabajo.vigente.is_(True)).order_by(PapelTrabajo.version.desc()))


def estados_vigentes(db: Session, periodo_id: int) -> dict[str, EstadoFinanciero]:
    return {e.tipo: e for e in db.scalars(select(EstadoFinanciero).where(EstadoFinanciero.periodo_id == periodo_id, EstadoFinanciero.vigente.is_(True)))}


def checklist_vigente(db: Session, periodo_id: int) -> ChecklistEjecucion | None:
    """Última ejecución del checklist posterior a la última generación de estados financieros."""
    efs = estados_vigentes(db, periodo_id)
    if not efs:
        return None
    desde = max(e.generado_en for e in efs.values())
    ult = db.scalar(select(ChecklistEjecucion).where(ChecklistEjecucion.periodo_id == periodo_id).order_by(ChecklistEjecucion.ejecutado_en.desc()).limit(1))
    return ult if ult and ult.ejecutado_en >= desde else None


def hojas_detalle(detalles) -> dict[str, dict]:
    """De las filas de una balanza (pueden incluir mayores) toma solo las cuentas de detalle."""
    claves = {d.clave16 for d in detalles}
    padres = {padre_clave(c) for c in claves}
    return {d.clave16: {"si": d.saldo_inicial, "car": d.cargos, "abo": d.abonos, "sf": d.saldo_final} for d in detalles if d.clave16 not in padres}


def hojas_carga(db: Session, carga_id: int) -> dict[str, dict]:
    return hojas_detalle(db.scalars(select(BalanzaDetalle).where(BalanzaDetalle.carga_id == carga_id)).all())


def cargar_ejercicio(db: Session, empresa_id: int, anio: int, hasta_mes: int) -> Ejercicio:
    """Ejercicio con las balanzas GUARDADAS del año hasta el mes indicado."""
    filas = db.execute(
        select(Periodo.mes, BalanzaCarga.id)
        .join(BalanzaCarga, BalanzaCarga.periodo_id == Periodo.id)
        .where(Periodo.empresa_id == empresa_id, Periodo.anio == anio, Periodo.mes <= hasta_mes, BalanzaCarga.es_vigente.is_(True), BalanzaCarga.estado == "GUARDADA")
    ).all()
    meses = {mes: hojas_carga(db, carga_id) for mes, carga_id in filas}
    if hasta_mes not in meses:
        raise conflicto("LA BALANZA DEL PERIODO NO ESTÁ GUARDADA", "VALIDE Y GUARDE LA BALANZA EN EL MÓDULO 1.")
    faltan = [m for m in range(1, hasta_mes) if m not in meses]
    if faltan:
        raise conflicto(
            "FALTAN BALANZAS DE MESES ANTERIORES",
            f"SE REQUIEREN LAS BALANZAS GUARDADAS DE: {', '.join(MESES[m - 1] for m in faltan)} {anio}.",
            meses=faltan,
        )
    return Ejercicio(meses)


def saldo_anterior_fn(db: Session, periodo: Periodo):
    """Saldos finales del mes anterior para la validación de periodos (V4). None si no hay periodo anterior."""
    anio, mes = (periodo.anio, periodo.mes - 1) if periodo.mes > 1 else (periodo.anio - 1, 12)
    prev = db.scalar(select(Periodo).where(Periodo.empresa_id == periodo.empresa_id, Periodo.anio == anio, Periodo.mes == mes))
    carga = carga_vigente(db, prev.id) if prev else None
    if not carga or carga.estado != "GUARDADA":
        return None
    hojas = hojas_carga(db, carga.id)
    nuevo_anio = periodo.mes == 1

    def f(cl: str) -> Decimal:
        if nuevo_anio and cl[0] in "4567":
            return Decimal("0")
        return (hojas.get(cl) or {}).get("sf") or Decimal("0")

    return f


def datos_adicionales(db: Session, periodo_id: int) -> dict[str, DatoAdicional]:
    return {d.clave: d for d in db.scalars(select(DatoAdicional).where(DatoAdicional.periodo_id == periodo_id))}


def requeridos(db: Session, empresa: Empresa, periodo: Periodo) -> list[dict]:
    """Solo se solicita la información que realmente falta (diagrama: INPC, SUA, tasas)."""
    datos = datos_adicionales(db, periodo.id)
    ind = indicador_inpc(db)
    out = []

    def inpc_item(key, anio, mes, label):
        from datetime import date

        v = db.scalar(select(IndicadorValor).where(IndicadorValor.indicador_id == ind.id, IndicadorValor.periodo == date(anio, mes, 1)))
        if v:
            out.append({"key": key, "tipo": "INPC", "label": label, "automatico": True, "valor": str(v.valor), "fuente": v.fuente, "ayuda": "OBTENIDO AUTOMÁTICAMENTE DE LA TABLA DE INDICADORES (BANXICO)."})
        else:
            d = datos.get(key)
            out.append({"key": key, "tipo": "INPC", "label": label, "automatico": False, "valor": d.valor if d else None, "ejemplo": "140.4050", "ayuda": "AÚN NO PUBLICADO EN BANXICO: CAPTURE EL VALOR OFICIAL."})

    inpc_item("inpc", periodo.anio, periodo.mes, f"INPC {MESES[periodo.mes - 1]} {periodo.anio}")
    inpc_item("inpcDic", periodo.anio - 1, 12, f"INPC DICIEMBRE {periodo.anio - 1}")

    par = db.scalar(select(EmpresaParametroAnual).where(EmpresaParametroAnual.empresa_id == empresa.id, EmpresaParametroAnual.ejercicio == periodo.anio))
    if par and par.coeficiente_utilidad is not None:
        out.append({"key": "coeficiente", "tipo": "TASAS", "label": "COEFICIENTE DE UTILIDAD (ISR)", "automatico": True, "valor": str(par.coeficiente_utilidad), "fuente": "REGISTRO", "ayuda": "TOMADO DE LOS PARÁMETROS ANUALES DE LA EMPRESA."})
    else:
        d = datos.get("coeficiente")
        out.append({"key": "coeficiente", "tipo": "TASAS", "label": "COEFICIENTE DE UTILIDAD (ISR)", "automatico": False, "valor": d.valor if d else None, "ejemplo": "0.1850", "ayuda": "SE APLICA A LOS INGRESOS NOMINALES PARA EL PAGO PROVISIONAL."})

    if empresa.tiene_trabajadores:
        d = datos.get("sua")
        ejemplo = None
        try:
            ejemplo = str(sua_ejemplo(cargar_ejercicio(db, empresa.id, periodo.anio, periodo.mes), periodo.mes))
        except Exception:
            ejemplo = None
        out.append({"key": "sua", "tipo": "SUA", "label": "IMPORTE TOTAL DE CUOTAS SEGÚN SUA", "automatico": False, "valor": d.valor if d else None, "ejemplo": ejemplo, "ayuda": "SE CONCILIA CONTRA EL CÁLCULO DE CUOTAS IMSS / INFONAVIT."})
    return out


def datos_completos(reqs: list[dict]) -> bool:
    return all(r["automatico"] or (r["valor"] not in (None, "")) for r in reqs)


def _usuario_nombre(db: Session, uid: int | None) -> str | None:
    u = db.get(Usuario, uid) if uid else None
    return u.nombre if u else None


def resumen(db: Session, periodo: Periodo) -> dict:
    """Estado completo del periodo para el frontend (equivale al 'proceso' del prototipo)."""
    e = periodo.empresa
    carga = carga_vigente(db, periodo.id)
    papel = papel_vigente(db, periodo.id)
    efs = estados_vigentes(db, periodo.id)
    chk = checklist_vigente(db, periodo.id)
    reqs = requeridos(db, e, periodo) if carga and carga.estado == "GUARDADA" else []
    plantilla = db.get(PlantillaExcel, periodo.plantilla_id) if periodo.plantilla_id else None
    obs = db.scalars(select(Observacion).where(Observacion.periodo_id == periodo.id).order_by(Observacion.creada_en.desc())).all()
    n_ced = db.scalar(select(func.count()).select_from(Cedula).where(Cedula.empresa_id == e.id, Cedula.revocada_en.is_(None))) or 0
    datos = datos_adicionales(db, periodo.id)
    r = {
        "id": periodo.id,
        "empresaId": e.id,
        "anio": periodo.anio,
        "mes": periodo.mes,
        "texto": texto_periodo(periodo),
        "estado": periodo.estado,
        "escenarioDemo": periodo.escenario_demo,
        "m1": {
            "cargaId": carga.id if carga else None,
            "archivo": carga.archivo_nombre if carga else None,
            "version": carga.version if carga else None,
            "estado": carga.estado if carga else None,
            "fechaCarga": carga.cargado_en if carga else None,
            "guardada": bool(carga and carga.estado == "GUARDADA"),
        },
        "m2": {
            "plantilla": {"id": plantilla.id, "nombre": plantilla.nombre, "version": plantilla.version} if plantilla else None,
            "datos": {k: v.valor for k, v in datos.items()},
            "requeridos": reqs,
            "completos": datos_completos(reqs) if reqs else False,
            "papelId": papel.id if papel else None,
            "generados": papel is not None,
            "version": papel.version if papel else None,
            "requiereRecalculo": periodo.requiere_recalculo,
        },
        "m3": {"config": periodo.m3_config, "generados": len(efs) == 4, "estados": {t: x.id for t, x in efs.items()}},
        "m4": {
            "ejecucionId": chk.id if chk else None,
            "ejecutado": chk is not None,
            "ok": (chk.resultado == "OK") if chk else None,
            "fecha": chk.ejecutado_en if chk else None,
            "difMaxima": chk.dif_maxima if chk else None,
        },
        "observaciones": [
            {"id": o.id, "tipo": o.tipo, "texto": o.texto, "usuario": _usuario_nombre(db, o.creada_por), "fecha": o.creada_en, "atendida": o.atendida} for o in obs
        ],
        "cedulasEmpresa": n_ced,
    }
    r["pasos"] = pasos(r)
    hechos = sum(1 for p in r["pasos"] if p["estado"] == "hecho")
    r["avance"] = round(hechos * 100 / len(r["pasos"]))
    return r


def pasos(r: dict) -> list[dict]:
    ok34 = r["estado"] in ("APROBADO", "PUBLICADO")
    m2ok = r["m2"]["generados"] and not r["m2"]["requiereRecalculo"]
    return [
        {"id": "catalogo", "label": "CATÁLOGO", "estado": "hecho"},
        {"id": "modulo1", "label": "M1 BALANZA", "estado": "hecho" if r["m1"]["guardada"] else "actual"},
        {"id": "modulo2", "label": "M2 PAPELES", "estado": "bloqueado" if not r["m1"]["guardada"] else "hecho" if m2ok else "actual"},
        {"id": "resumen", "label": "REVISIÓN", "estado": "hecho" if ok34 else "actual" if r["estado"] == "EN_REVISION" else "pendiente"},
        {"id": "modulo3", "label": "M3 ESTADOS", "estado": "bloqueado" if not ok34 else "hecho" if r["m3"]["generados"] else "actual"},
        {"id": "modulo4", "label": "M4 CHECKLIST", "estado": "bloqueado" if not ok34 else "hecho" if r["m4"]["ok"] else "actual" if r["m3"]["generados"] else "pendiente"},
        {"id": "cedulas", "label": "PUBLICACIÓN", "estado": "hecho" if r["estado"] == "PUBLICADO" else "actual" if r["m4"]["ok"] else "bloqueado"},
    ]


def pendientes(db: Session, u: Usuario) -> list[dict]:
    out = []
    empresas = db.scalars(select(Empresa).where(Empresa.id.in_(empresas_visibles(db, u)), Empresa.activa.is_(True))).all()
    for e in empresas:
        p = periodo_actual(db, e.id)
        if not p:
            continue
        r = resumen(db, p)
        obs = next((o for o in r["observaciones"] if not o["atendida"]), None) if p.estado == "CAPTURA" else None

        def add(vista, titulo, tono="azul", detalle=None):
            out.append({"empresaId": e.id, "empresa": e.razon_social, "periodoId": p.id, "estado": p.estado, "vista": vista, "titulo": titulo, "tono": tono, "detalle": detalle or r["texto"]})

        if p.estado == "CAPTURA" and puede(u, "capturar"):
            tono, det = ("rojo", f"DEVUELTO: {obs['texto']}") if obs else ("azul", None)
            if not r["m1"]["guardada"]:
                add("modulo1", "CARGAR Y VALIDAR BALANZA", tono, det)
            elif r["m2"]["requiereRecalculo"]:
                add("modulo2", "RECALCULAR PAPELES DE TRABAJO", "rojo", det)
            elif not r["m2"]["generados"]:
                add("modulo2", "GENERAR PAPELES DE TRABAJO", tono, det)
            else:
                add("modulo2", "ENVIAR A REVISIÓN", tono, det)
        if p.estado == "EN_REVISION" and puede(u, "aprobar"):
            add("resumen", "REVISAR Y APROBAR", "ambar")
        if p.estado == "APROBADO":
            if not r["m3"]["generados"] and puede(u, "generarEF"):
                add("modulo3", "GENERAR ESTADOS FINANCIEROS")
            elif r["m3"]["generados"] and r["m4"]["ok"] is False and puede(u, "checklist"):
                add("modulo4", "CHECKLIST BLOQUEADO: REPORTAR DISCREPANCIAS", "rojo")
            elif r["m3"]["generados"] and not r["m4"]["ok"] and puede(u, "checklist"):
                add("modulo4", "EJECUTAR CHECKLIST FINAL")
            elif r["m4"]["ok"] and puede(u, "publicar"):
                add("modulo4", "AUTORIZAR Y PUBLICAR CÉDULAS", "verde")
        if p.estado == "PUBLICADO" and puede(u, "nuevoPeriodo"):
            sig = (p.anio, p.mes + 1) if p.mes < 12 else (p.anio + 1, 1)
            add("resumen", "INICIAR SIGUIENTE PERIODO", "verde", f"SIGUIENTE: {MESES[sig[1] - 1]} {sig[0]}")
    orden = {"rojo": 0, "ambar": 1, "verde": 2, "azul": 3}
    return sorted(out, key=lambda x: orden[x["tono"]])


# --------------------------------------------------------------- transiciones


def _transicion(db: Session, p: Periodo, u: Usuario, a: str, comentario: str | None = None) -> None:
    db.add(PeriodoTransicion(periodo_id=p.id, de_estado=p.estado, a_estado=a, usuario_id=u.id, comentario=comentario))
    p.estado = a


def _exigir(p: Periodo, *estados: str) -> None:
    if p.estado not in estados:
        raise conflicto("ACCIÓN NO PERMITIDA EN EL ESTADO ACTUAL", f"EL PERIODO ESTÁ EN {p.estado.replace('_', ' ')}.", estado=p.estado)


def enviar_revision(db: Session, p: Periodo, u: Usuario) -> None:
    _exigir(p, "CAPTURA")
    carga = carga_vigente(db, p.id)
    if not carga or carga.estado != "GUARDADA":
        raise conflicto("LA BALANZA NO ESTÁ VALIDADA Y GUARDADA")
    if not papel_vigente(db, p.id) or p.requiere_recalculo:
        raise conflicto("FALTAN LOS PAPELES DE TRABAJO", "GENERE (O RECALCULE) LOS PAPELES DE TRABAJO DEL MÓDULO 2.")
    for o in db.scalars(select(Observacion).where(Observacion.periodo_id == p.id, Observacion.atendida.is_(False))):
        o.atendida, o.atendida_por, o.atendida_en = True, u.id, ahora()
    _transicion(db, p, u, "EN_REVISION")
    sistema.registrar(db, u, "ENVIADO A REVISIÓN", texto_periodo(p), p.empresa_id, p.id)
    sistema.notificar(db, usuarios_funcion(db, p.empresa_id, "REVISA", "AUTORIZA"), "PROCESO POR REVISAR", f"{p.empresa.razon_social} · {texto_periodo(p)}", f"/empresas/{p.empresa_id}/resumen")


def aprobar(db: Session, p: Periodo, u: Usuario) -> None:
    _exigir(p, "EN_REVISION")
    _transicion(db, p, u, "APROBADO")
    sistema.registrar(db, u, "PROCESO APROBADO", "MÓDULOS 3 Y 4 DESBLOQUEADOS", p.empresa_id, p.id)
    sistema.notificar(db, usuarios_funcion(db, p.empresa_id, "ELABORA"), "PROCESO APROBADO", f"{p.empresa.razon_social} · {texto_periodo(p)}", f"/empresas/{p.empresa_id}/modulo3")


def devolver(db: Session, p: Periodo, u: Usuario, texto: str) -> None:
    _exigir(p, "EN_REVISION")
    db.add(Observacion(periodo_id=p.id, tipo="DEVOLUCION", texto=texto, creada_por=u.id))
    _transicion(db, p, u, "CAPTURA", texto)
    sistema.registrar(db, u, "DEVUELTO A CAPTURA", texto, p.empresa_id, p.id)
    sistema.notificar(db, usuarios_funcion(db, p.empresa_id, "ELABORA"), "PROCESO DEVUELTO", texto, f"/empresas/{p.empresa_id}/resumen")


def detener_emision(db: Session, p: Periodo, u: Usuario, texto: str) -> None:
    _exigir(p, "APROBADO")
    chk = checklist_vigente(db, p.id)
    if not chk or chk.resultado != "BLOQUEADO":
        raise conflicto("NO HAY DISCREPANCIAS QUE REPORTAR", "EL ÚLTIMO CHECKLIST NO ESTÁ BLOQUEADO.")
    db.add(Observacion(periodo_id=p.id, tipo="DISCREPANCIA", texto=texto, creada_por=u.id))
    p.requiere_recalculo = True
    for ef in estados_vigentes(db, p.id).values():
        ef.vigente = False
    _transicion(db, p, u, "CAPTURA", texto)
    sistema.registrar(db, u, "EMISIÓN DETENIDA POR DISCREPANCIAS", texto, p.empresa_id, p.id)
    sistema.notificar(db, usuarios_funcion(db, p.empresa_id, "ELABORA"), "DISCREPANCIAS EN CHECKLIST", texto, f"/empresas/{p.empresa_id}/modulo2")


def nuevo_periodo(db: Session, e: Empresa, u: Usuario) -> Periodo:
    p = periodo_actual(db, e.id)
    if p and p.estado != "PUBLICADO":
        raise conflicto("EL PERIODO ACTUAL NO ESTÁ PUBLICADO", f"{texto_periodo(p)} SE ENCUENTRA EN {p.estado.replace('_', ' ')}.")
    anio, mes = ((p.anio, p.mes + 1) if p.mes < 12 else (p.anio + 1, 1)) if p else (ahora().year, ahora().month)
    nuevo = Periodo(empresa_id=e.id, anio=anio, mes=mes, estado="CAPTURA", abierto_por=u.id)
    db.add(nuevo)
    db.flush()
    db.add(PeriodoTransicion(periodo_id=nuevo.id, de_estado=None, a_estado="CAPTURA", usuario_id=u.id))
    sistema.registrar(db, u, "PERIODO INICIADO", texto_periodo(nuevo), e.id, nuevo.id)
    return nuevo
