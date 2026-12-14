"""Empresas, asignaciones, parámetros fiscales, catálogo propio y periodos."""

import re
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.contable.balanza import editable_por_clave
from app.contable.catalogo import codigo_de_clave, fmt_clave, nivel_clave, padre_clave
from app.core.config import settings
from app.core.db import ahora, get_db
from app.core.errores import ErrorNegocio, conflicto
from app.core.seguridad import empresas_visibles, requiere, verificar_empresa
from app.esquemas import ActivoIn, AsignacionesIn, ClientesIn, ConceptoIn, CuentaIn, EmpresaIn, EmpresaPatch, ParametroAnualIn, PerdidaIn, SaldoFiscalIn
from app.modelos import (
    ActivoFijo,
    AsignacionEmpresa,
    BalanzaDetalle,
    ClienteEmpresa,
    CuentaEmpresa,
    CuentaGeneral,
    Empresa,
    EmpresaParametroAnual,
    PerdidaFiscal,
    Periodo,
    SaldoFiscal,
    TipoSociedad,
    Usuario,
)
from app.routers.comun import XLSX, adjunto, obtener
from app.servicios import documentos, modulos, periodos, sistema
from app.servicios.empresas import catalogo, crear_catalogo, empresa_dict, firmas, formato_cliente, formato_dict, periodo_actual

router = APIRouter(tags=["Empresas"])
RFC_RE = re.compile(r"^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$")
SA = requiere("gestionarEmpresas")
LEER = requiere("consultar")


def _validar_rfc(db: Session, rfc: str, tipo_id: int) -> TipoSociedad:
    tipo = obtener(db, TipoSociedad, tipo_id, "TIPO DE SOCIEDAD")
    if not RFC_RE.match(rfc):
        raise ErrorNegocio(422, "FORMATO DE RFC INVÁLIDO")
    if len(rfc) != tipo.longitud_rfc:
        raise ErrorNegocio(422, f"{'PERSONA FÍSICA' if tipo.persona == 'FISICA' else 'PERSONA MORAL'} REQUIERE RFC DE {tipo.longitud_rfc} POSICIONES")
    return tipo


def _empresa(db: Session, u: Usuario, eid: int) -> Empresa:
    return verificar_empresa(db, u, eid)


@router.get("/empresas")
def listar(u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    salida = []
    for e in db.scalars(select(Empresa).where(Empresa.id.in_(empresas_visibles(db, u))).order_by(Empresa.razon_social)):
        p = periodo_actual(db, e.id)
        r = periodos.resumen(db, p) if p else None
        salida.append({**empresa_dict(e), "periodoActual": {k: r[k] for k in ("id", "anio", "mes", "texto", "estado", "avance", "pasos")} if r else None})
    return salida


@router.post("/empresas", status_code=201, summary="Alta de empresa (SA): copia el catálogo general y abre el periodo inicial")
def crear(datos: EmpresaIn, u: Usuario = Depends(SA), db: Session = Depends(get_db)):
    rfc = datos.rfc.upper()
    _validar_rfc(db, rfc, datos.tipo_sociedad_id)
    if db.scalar(select(Empresa).where(Empresa.rfc == rfc)):
        raise conflicto("YA EXISTE UNA EMPRESA CON ESE RFC")
    responsable = None
    if datos.asignado_a:
        responsable = obtener(db, Usuario, datos.asignado_a, "USUARIO")
        if responsable.tipo != "INTERNO" or not responsable.activo or "capturar" not in responsable.permisos:
            raise ErrorNegocio(422, "RESPONSABLE INVÁLIDO", "ASIGNE LA EMPRESA A UN USUARIO ACTIVO QUE PUEDA CAPTURAR (CONTADOR O SA).")
    h = sum(ord(c) * (i + 1) for i, c in enumerate(rfc))
    e = Empresa(
        razon_social=datos.razon_social.upper(), rfc=rfc, tipo_sociedad_id=datos.tipo_sociedad_id, regimen_clave=datos.regimen_clave, tiene_trabajadores=datos.tiene_trabajadores,
        registro_patronal=datos.registro_patronal, acceso_cliente=datos.acceso_cliente, creada_por=u.id, demo_escala=Decimal(50 + h % 130) / 100 if settings.demo else None,
    )
    db.add(e)
    db.flush()
    crear_catalogo(db, e, u.id)
    if responsable:
        # Responsable = ELABORA. Revisión y autorización quedan con los asesores y socios activos
        # (el SA puede ajustarlo después en "Asignaciones").
        db.add(AsignacionEmpresa(empresa_id=e.id, usuario_id=responsable.id, funcion="ELABORA"))
        for funcion, rol in (("REVISA", "ASESOR"), ("AUTORIZA", "SOCIO")):
            for uid in db.scalars(select(Usuario.id).where(Usuario.activo.is_(True), Usuario.tipo == "INTERNO", Usuario.rol.has(clave=rol))):
                db.add(AsignacionEmpresa(empresa_id=e.id, usuario_id=uid, funcion=funcion))
    db.flush()
    hoy = ahora()
    anio, mes = datos.anio or hoy.year, datos.mes or hoy.month
    if datos.coeficiente_utilidad is not None:
        db.add(EmpresaParametroAnual(empresa_id=e.id, ejercicio=anio, coeficiente_utilidad=datos.coeficiente_utilidad))
    if settings.demo and mes > 1:
        from app.servicios.demo import sembrar_historial

        sembrar_historial(db, e, anio, mes - 1, u, u, datos.coeficiente_utilidad or Decimal("0.1850"), con_cedulas=False)
    p = Periodo(empresa_id=e.id, anio=anio, mes=mes, estado="CAPTURA", abierto_por=u.id)
    db.add(p)
    sistema.registrar(db, u, "EMPRESA DADA DE ALTA", f"{e.razon_social} · {rfc}", e.id)
    db.commit()
    return {**empresa_dict(e), "periodoActualId": p.id}


@router.get("/empresas/{eid}")
def detalle(eid: int, u: Usuario = Depends(requiere("consultar", "cedulas")), db: Session = Depends(get_db)):
    e = _empresa(db, u, eid)
    base = empresa_dict(e)
    if u.tipo == "CLIENTE":
        return base
    p = periodo_actual(db, e.id)
    clientes = db.scalars(select(Usuario).join(ClienteEmpresa, ClienteEmpresa.usuario_id == Usuario.id).where(ClienteEmpresa.empresa_id == e.id)).all()
    return {
        **base,
        "firmas": firmas(db, e.id),
        "formatoCliente": formato_dict(formato_cliente(db, e.id)),
        "periodoActual": periodos.resumen(db, p) if p else None,
        "clientes": [{"id": c.id, "nombre": c.nombre, "correo": c.correo} for c in clientes],
        "parametros": [{"ejercicio": x.ejercicio, "coeficienteUtilidad": x.coeficiente_utilidad, "tasaIsr": x.tasa_isr} for x in db.scalars(select(EmpresaParametroAnual).where(EmpresaParametroAnual.empresa_id == e.id))],
    }


@router.patch("/empresas/{eid}")
def editar(eid: int, datos: EmpresaPatch, u: Usuario = Depends(SA), db: Session = Depends(get_db)):
    e = _empresa(db, u, eid)
    cambios = datos.model_dump(exclude_none=True)
    if "rfc" in cambios or "tipo_sociedad_id" in cambios:
        rfc = cambios.get("rfc", e.rfc).upper()
        _validar_rfc(db, rfc, cambios.get("tipo_sociedad_id", e.tipo_sociedad_id))
        cambios["rfc"] = rfc
    for k, v in cambios.items():
        setattr(e, k, v.upper() if k == "razon_social" else v)
    sistema.registrar(db, u, "EMPRESA EDITADA", e.razon_social, e.id)
    db.commit()
    db.refresh(e)
    return empresa_dict(e)


@router.get("/empresas/{eid}/asignaciones")
def asignaciones(eid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    out = {"elabora": [], "revisa": [], "autoriza": []}
    for a in db.scalars(select(AsignacionEmpresa).where(AsignacionEmpresa.empresa_id == eid, AsignacionEmpresa.vigente.is_(True))):
        out[a.funcion.lower()].append({"usuarioId": a.usuario_id, "nombre": a.usuario.nombre, "rol": a.usuario.rol.clave})
    return out


@router.put("/empresas/{eid}/asignaciones", summary="Quién elabora, revisa y autoriza (de aquí salen las firmas)")
def guardar_asignaciones(eid: int, datos: AsignacionesIn, u: Usuario = Depends(SA), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    db.execute(AsignacionEmpresa.__table__.delete().where(AsignacionEmpresa.empresa_id == eid))
    for funcion, ids in (("ELABORA", datos.elabora), ("REVISA", datos.revisa), ("AUTORIZA", datos.autoriza)):
        for uid in dict.fromkeys(ids):
            usr = obtener(db, Usuario, uid, "USUARIO")
            if usr.tipo != "INTERNO":
                raise conflicto("SOLO SE ASIGNA PERSONAL INTERNO")
            db.add(AsignacionEmpresa(empresa_id=eid, usuario_id=uid, funcion=funcion))
    sistema.registrar(db, u, "ASIGNACIONES ACTUALIZADAS", f"E:{datos.elabora} R:{datos.revisa} A:{datos.autoriza}", eid)
    db.commit()
    return asignaciones(eid, u, db)


@router.put("/empresas/{eid}/clientes")
def guardar_clientes(eid: int, datos: ClientesIn, u: Usuario = Depends(SA), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    db.execute(ClienteEmpresa.__table__.delete().where(ClienteEmpresa.empresa_id == eid))
    for uid in dict.fromkeys(datos.usuarios):
        if obtener(db, Usuario, uid, "USUARIO").tipo != "CLIENTE":
            raise conflicto("SOLO SE ASIGNAN USUARIOS CLIENTE")
        db.add(ClienteEmpresa(usuario_id=uid, empresa_id=eid))
    sistema.registrar(db, u, "ACCESO DE CLIENTES ACTUALIZADO", str(datos.usuarios), eid)
    db.commit()
    return {"usuarios": datos.usuarios}


@router.put("/empresas/{eid}/parametros/{ejercicio}")
def parametros_anuales(eid: int, ejercicio: int, datos: ParametroAnualIn, u: Usuario = Depends(requiere("gestionarEmpresas", "capturar")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    p = db.scalar(select(EmpresaParametroAnual).where(EmpresaParametroAnual.empresa_id == eid, EmpresaParametroAnual.ejercicio == ejercicio)) or EmpresaParametroAnual(empresa_id=eid, ejercicio=ejercicio)
    p.coeficiente_utilidad, p.tasa_isr = datos.coeficiente_utilidad, datos.tasa_isr
    db.add(p)
    sistema.registrar(db, u, "PARÁMETROS ANUALES ACTUALIZADOS", f"{ejercicio}: CU {datos.coeficiente_utilidad}", eid)
    db.commit()
    return {"ejercicio": ejercicio, "coeficienteUtilidad": p.coeficiente_utilidad, "tasaIsr": p.tasa_isr}


@router.get("/empresas/{eid}/perdidas-fiscales")
def perdidas(eid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    return [{"id": p.id, "ejercicioOrigen": p.ejercicio_origen, "monto": p.monto, "amortizadoPrevio": p.amortizado_previo} for p in db.scalars(select(PerdidaFiscal).where(PerdidaFiscal.empresa_id == eid))]


@router.post("/empresas/{eid}/perdidas-fiscales", status_code=201)
def crear_perdida(eid: int, datos: PerdidaIn, u: Usuario = Depends(requiere("gestionarEmpresas", "capturar")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    db.add(PerdidaFiscal(empresa_id=eid, **datos.model_dump()))
    sistema.registrar(db, u, "PÉRDIDA FISCAL REGISTRADA", f"{datos.ejercicio_origen}: {datos.monto}", eid)
    db.commit()
    return perdidas(eid, u, db)


@router.get("/empresas/{eid}/saldos-fiscales")
def saldos(eid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    return [{"id": s.id, "ejercicio": s.ejercicio, "tipo": s.tipo, "saldoInicial": s.saldo_inicial, "periodoActualizacion": s.periodo_actualizacion} for s in db.scalars(select(SaldoFiscal).where(SaldoFiscal.empresa_id == eid))]


@router.post("/empresas/{eid}/saldos-fiscales", status_code=201)
def guardar_saldo(eid: int, datos: SaldoFiscalIn, u: Usuario = Depends(requiere("gestionarEmpresas", "capturar")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    s = db.scalar(select(SaldoFiscal).where(SaldoFiscal.empresa_id == eid, SaldoFiscal.ejercicio == datos.ejercicio, SaldoFiscal.tipo == datos.tipo)) or SaldoFiscal(empresa_id=eid, ejercicio=datos.ejercicio, tipo=datos.tipo)
    s.saldo_inicial, s.periodo_actualizacion = datos.saldo_inicial, datos.periodo_actualizacion
    db.add(s)
    sistema.registrar(db, u, f"SALDO {datos.tipo} REGISTRADO", f"{datos.ejercicio}: {datos.saldo_inicial}", eid)
    db.commit()
    return saldos(eid, u, db)


@router.get("/empresas/{eid}/activos-fijos")
def activos(eid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    return [
        {"id": a.id, "codigoCuenta": a.codigo_cuenta, "descripcion": a.descripcion, "moi": a.moi, "fechaAdquisicion": a.fecha_adquisicion, "tasaContable": a.tasa_contable, "tasaFiscal": a.tasa_fiscal}
        for a in db.scalars(select(ActivoFijo).where(ActivoFijo.empresa_id == eid, ActivoFijo.activo.is_(True)))
    ]


@router.post("/empresas/{eid}/activos-fijos", status_code=201)
def crear_activo(eid: int, datos: ActivoIn, u: Usuario = Depends(requiere("gestionarEmpresas", "capturar")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    db.add(ActivoFijo(empresa_id=eid, **{**datos.model_dump(), "descripcion": datos.descripcion.upper()}))
    sistema.registrar(db, u, "ACTIVO FIJO REGISTRADO", datos.descripcion.upper(), eid)
    db.commit()
    return activos(eid, u, db)


# -------------------------------------------------------- catálogo de la empresa


@router.get("/empresas/{eid}/catalogo")
def catalogo_empresa(eid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    notas = dict(db.execute(select(CuentaGeneral.clave16, CuentaGeneral.nota)).all())
    usadas = set(db.scalars(select(BalanzaDetalle.cuenta_empresa_id).where(BalanzaDetalle.cuenta_empresa_id.is_not(None)).distinct()))
    return [
        {
            "clave": c.clave16,
            "codigo": codigo_de_clave(c.clave16) if c.nivel < 4 else f"{c.clave16[8:12]}-{c.clave16[12:]}",
            "nombre": c.descripcion,
            "nivel": c.nivel,
            "naturaleza": c.naturaleza,
            "rubro": int(c.clave16[0]),
            "nota": notas.get(c.clave16),
            "editable": editable_por_clave(c.clave16),
            "utilizada": c.id in usadas,
        }
        for c in sorted(catalogo(db, eid).values(), key=lambda x: x.clave16)
    ]


@router.get("/empresas/{eid}/catalogo/exportar", summary="Exporta el catálogo de la empresa (XLSX con filtros o CSV)")
def exportar_catalogo_empresa(eid: int, formato: str = Query("xlsx", pattern="^(xlsx|csv)$"), u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    from app.routers.catalogos import NIVELES, exportar_catalogo

    e = _empresa(db, u, eid)
    filas = [
        [c["codigo"], fmt_clave(c["clave"]), c["nombre"], NIVELES[c["nivel"]], "DEUDORA" if c["naturaleza"] == "D" else "ACREEDORA", "SÍ" if c["utilizada"] else "NO"]
        for c in catalogo_empresa(eid, u, db)
    ]
    return exportar_catalogo(filas, f"CATÁLOGO DE CUENTAS · {e.razon_social}", f"RFC {e.rfc} · INCLUYE SUBCUENTAS ANALÍTICAS (N4)", formato, f"CATALOGO_{e.rfc}")


@router.post("/empresas/{eid}/catalogo/cuentas", status_code=201, summary="Crear nueva clave contable (subcuenta N4; solo se captura la descripción)")
def crear_cuenta(eid: int, datos: CuentaIn, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    c = modulos.crear_clave(db, u, eid, datos.clave16, datos.descripcion)
    db.commit()
    return {"clave": c.clave16, "nombre": c.descripcion, "nivel": c.nivel, "naturaleza": c.naturaleza}


@router.patch("/empresas/{eid}/catalogo/cuentas/{clave}", summary="Editar SOLO el concepto (cualquier cuenta: rubro, grupo, cuenta o subcuenta)")
def editar_concepto(eid: int, clave: str, datos: ConceptoIn, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    p = periodo_actual(db, eid)
    if p and p.estado != "CAPTURA":
        raise conflicto("LOS CONCEPTOS SOLO SE EDITAN CON EL PERIODO EN CAPTURA")
    c = catalogo(db, eid).get(clave)
    if not c:
        raise ErrorNegocio(404, "CUENTA NO ENCONTRADA")
    anterior = c.descripcion
    c.descripcion = datos.descripcion.upper()
    sistema.registrar(db, u, "CONCEPTO EDITADO", f"{fmt_clave(clave)}: {anterior} → {c.descripcion}", eid, p.id if p else None)
    db.commit()
    return {"clave": clave, "nombre": c.descripcion}


@router.delete("/empresas/{eid}/catalogo/cuentas/{clave}", status_code=204)
def borrar_cuenta(eid: int, clave: str, u: Usuario = Depends(requiere("capturar")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    c = catalogo(db, eid).get(clave)
    if not c:
        raise ErrorNegocio(404, "CUENTA NO ENCONTRADA")
    if db.scalar(select(exists().where(BalanzaDetalle.cuenta_empresa_id == c.id))):
        raise conflicto("BLOQUEADO: NO SE PERMITE ELIMINAR CLAVES YA UTILIZADAS", "LA CLAVE TIENE SALDOS O MOVIMIENTOS EN ALGUNA BALANZA.")
    if nivel_clave(clave) < 4:
        raise conflicto("SOLO SE PUEDEN ELIMINAR SUBCUENTAS ANALÍTICAS SIN USO")
    c.activa = False
    sistema.registrar(db, u, "CLAVE CONTABLE DESACTIVADA", fmt_clave(clave), eid)
    db.commit()


@router.get("/empresas/{eid}/plantilla-balanza", summary="Formato de carga de balanza con las claves de la empresa")
def plantilla_balanza(eid: int, u: Usuario = Depends(LEER), db: Session = Depends(get_db)):
    e = _empresa(db, u, eid)
    cat = catalogo(db, eid)
    padres = {padre_clave(c) for c in cat}
    hojas = [(c, x.descripcion) for c, x in sorted(cat.items()) if x.nivel >= 3 and c not in padres]
    return adjunto(documentos.excel_plantilla_balanza(e.razon_social, e.rfc, hojas), f"FORMATO_BALANZA_{e.rfc}.xlsx", XLSX)


# -------------------------------------------------------------------- periodos


@router.get("/empresas/{eid}/periodos")
def listar_periodos(eid: int, u: Usuario = Depends(requiere("consultar", "cedulas")), db: Session = Depends(get_db)):
    _empresa(db, u, eid)
    return [
        {"id": p.id, "anio": p.anio, "mes": p.mes, "texto": periodos.texto_periodo(p), "estado": p.estado, "historico": p.escenario_demo == "HISTORICO", "publicadoEn": p.publicado_en}
        for p in db.scalars(select(Periodo).where(Periodo.empresa_id == eid).order_by(Periodo.anio.desc(), Periodo.mes.desc()))
    ]


@router.post("/empresas/{eid}/periodos", status_code=201, summary="Iniciar el siguiente periodo (el actual debe estar PUBLICADO)")
def iniciar_periodo(eid: int, u: Usuario = Depends(requiere("nuevoPeriodo")), db: Session = Depends(get_db)):
    e = _empresa(db, u, eid)
    p = periodos.nuevo_periodo(db, e, u)
    db.commit()
    return periodos.resumen(db, p)
