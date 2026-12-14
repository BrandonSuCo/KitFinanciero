"""Datos iniciales (catálogos, roles, permisos, INPC de muestra) y escenario de demostración.

Uso:
    python -m app.semilla            # siembra si la BD está vacía
    python -m app.semilla --reset    # borra todo, aplica migraciones y vuelve a sembrar

Desde la aplicación (solo DEMO=true): POST /api/v1/demo/reiniciar → reiniciar_demo().
"""

import sys
from datetime import date
from decimal import Decimal

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.contable.catalogo import CATALOGO_BASE, clave16, nivel_codigo, padre_clave
from app.contable.catalogo import naturaleza as nat
from app.contable.estados import Ejercicio
from app.contable.numeros import a_json
from app.contable.papeles import papeles_trabajo
from app.core import db as dbmod
from app.core.config import settings
from app.core.seguridad import hash_password
from app.integraciones.personal import _DEMO
from app.modelos import (
    AsignacionEmpresa,
    ClienteEmpresa,
    CredencialCliente,
    CuentaGeneral,
    DatoAdicional,
    Empresa,
    EmpresaParametroAnual,
    FormatoEF,
    ParametroSistema,
    PerdidaFiscal,
    Periodo,
    Permiso,
    PlantillaExcel,
    RegimenFiscal,
    Rol,
    SaldoFiscal,
    TipoSociedad,
    Usuario,
)
from app.servicios import demo, modulos, periodos
from app.servicios.empresas import crear_catalogo
from app.servicios.indicadores import indicador_inpc, sembrar_muestra

ROLES = [
    ("SA", "SUPERADMINISTRADOR", "CONTROL TOTAL: ALTA DE EMPRESAS, PARÁMETROS, CAPTURA, REVISIÓN Y PUBLICACIÓN."),
    ("SOCIO", "SOCIO", "APRUEBA LA REVISIÓN Y AUTORIZA LA EMISIÓN Y PUBLICACIÓN DE CÉDULAS AL CLIENTE."),
    ("ASESOR", "ASESOR", "SUPERVISA: REVISA LA CAPTURA, APRUEBA O DEVUELVE CON OBSERVACIONES Y DEFINE FORMATOS."),
    ("CONTADOR", "CONTADOR", "OPERATIVO: CARGA BALANZA (M1), PAPELES DE TRABAJO (M2), GENERA ESTADOS (M3) Y CHECKLIST (M4)."),
    ("CLIENTE", "CLIENTE", "CONSULTA EL CATÁLOGO DE CÉDULAS Y DESCARGA LAS CÉDULAS AUTORIZADAS."),
]
INTERNOS = ["SA", "SOCIO", "ASESOR", "CONTADOR"]
PERMISOS = [
    ("gestionarEmpresas", "ALTA / EDICIÓN DE EMPRESAS, USUARIOS Y ACCESO DEL CLIENTE", ["SA"]),
    ("parametros", "PARÁMETROS DEL SISTEMA (TOLERANCIA, PLANTILLAS, INPC)", ["SA"]),
    ("consultar", "CONSULTAR EMPRESAS, CATÁLOGO Y PROCESO", INTERNOS),
    ("capturar", "M1 CARGAR / VALIDAR BALANZA · M2 GENERAR PAPELES", ["SA", "CONTADOR"]),
    ("enviarRevision", "ENVIAR A REVISIÓN (ROL SUPERIOR)", ["SA", "CONTADOR"]),
    ("aprobar", "APROBAR O DEVOLVER EL PROCESO", ["SA", "SOCIO", "ASESOR"]),
    ("generarEF", "M3 GENERAR ESTADOS FINANCIEROS", INTERNOS),
    ("formatoSupervisor", "M3 CREAR FORMATO DE SUPERVISOR / GERENTE", ["SA", "SOCIO", "ASESOR"]),
    ("checklist", "M4 EJECUTAR CRUCES Y CHECKLIST FINAL", INTERNOS),
    ("publicar", "AUTORIZAR Y PUBLICAR EN CATÁLOGO DE CÉDULAS", ["SA", "SOCIO"]),
    ("nuevoPeriodo", "INICIAR SIGUIENTE PERIODO", ["SA", "CONTADOR"]),
    ("cedulas", "CONSULTAR / DESCARGAR CÉDULAS AUTORIZADAS", ["SA", "SOCIO", "ASESOR", "CONTADOR", "CLIENTE"]),
]
TIPOS = [
    ("S.A. DE C.V.", "MORAL", 12, "PLANTILLA PM · RÉGIMEN GENERAL DE LEY (S.A.)"),
    ("S. DE R.L. DE C.V.", "MORAL", 12, "PLANTILLA PM · RÉGIMEN GENERAL DE LEY (S. DE R.L.)"),
    ("S.A.P.I. DE C.V.", "MORAL", 12, "PLANTILLA PM · RÉGIMEN GENERAL (S.A.P.I.)"),
    ("S.A.S.", "MORAL", 12, "PLANTILLA PM · S.A.S. RÉGIMEN GENERAL"),
    ("S.C.", "MORAL", 12, "PLANTILLA PM · SOCIEDAD CIVIL"),
    ("PERSONA FÍSICA", "FISICA", 13, "PLANTILLA PF · ACTIVIDAD EMPRESARIAL Y PROFESIONAL"),
]
REGIMENES = [
    ("601", "GENERAL DE LEY PERSONAS MORALES", "MORAL"),
    ("603", "PERSONAS MORALES CON FINES NO LUCRATIVOS", "MORAL"),
    ("612", "PERSONAS FÍSICAS CON ACTIVIDADES EMPRESARIALES Y PROFESIONALES", "FISICA"),
    ("626", "RÉGIMEN SIMPLIFICADO DE CONFIANZA", "AMBAS"),
]
ANIO_DEMO, MES_DEMO = 2026, 10
CLIENTE_DEMO = ("cliente@ejemplo.com", "ASPRINT", "KIT2026")


def sembrar_base(db: Session) -> None:
    roles = {}
    for clave, nombre, desc in ROLES:
        roles[clave] = Rol(clave=clave, nombre=nombre, descripcion=desc)
        db.add(roles[clave])
    for clave, desc, rs in PERMISOS:
        p = Permiso(clave=clave, descripcion=desc)
        db.add(p)
        for r in rs:
            roles[r].permisos.append(p)
    for clave, persona, lon, _ in TIPOS:
        db.add(TipoSociedad(clave=clave, persona=persona, longitud_rfc=lon))
    for clave, desc, persona in REGIMENES:
        db.add(RegimenFiscal(clave=clave, descripcion=desc, persona=persona))
    db.flush()
    ids: dict[str, int] = {}
    for codigo, nombre, nota in CATALOGO_BASE:
        cl = clave16(codigo)
        c = CuentaGeneral(clave16=cl, codigo=codigo, nivel=nivel_codigo(codigo), padre_id=ids.get(padre_clave(cl) or ""), nombre=nombre, naturaleza=nat(codigo), rubro=int(codigo[0]), nota=nota)
        db.add(c)
        db.flush()
        ids[cl] = c.id
    for t in db.scalars(select(TipoSociedad)):
        db.add(PlantillaExcel(tipo_sociedad_id=t.id, nombre=next(x[3] for x in TIPOS if x[0] == t.clave), version=1, vigente_desde=date(ANIO_DEMO, 1, 1)))
    db.add(ParametroSistema(clave="TOLERANCIA_CIERRE", valor="5.00", descripcion="DIFERENCIA MÁXIMA PERMITIDA EN MXN (MÓDULOS 1 Y 4)"))
    indicador_inpc(db)
    sembrar_muestra(db, date(ANIO_DEMO, MES_DEMO, 1))
    db.commit()


def _usuarios(db: Session) -> dict[str, Usuario]:
    roles = {r.clave: r for r in db.scalars(select(Rol))}
    out = {}
    for e, rol in zip(_DEMO[:4], ["SA", "SOCIO", "ASESOR", "CONTADOR"]):
        u = Usuario(tipo="INTERNO", empleado_id=e.empleado_id, usuario=e.usuario, rol_id=roles[rol].id, nombre=e.nombre, correo=e.correo, puesto=e.puesto)
        db.add(u)
        out[rol] = u
    correo, nombre, pw = CLIENTE_DEMO
    cli = Usuario(tipo="CLIENTE", usuario=correo, correo=correo, rol_id=roles["CLIENTE"].id, nombre=nombre, puesto="CLIENTE")
    db.add(cli)
    db.flush()
    db.add(CredencialCliente(usuario_id=cli.id, password_hash=hash_password(pw)))
    out["CLIENTE"] = cli
    return out


def _empresa(db: Session, us: dict, rfc: str, nombre: str, tipo: str, trabajadores: bool, cliente: bool, escala: str, cuenta_nueva=False) -> Empresa:
    t = db.scalar(select(TipoSociedad).where(TipoSociedad.clave == tipo))
    e = Empresa(razon_social=nombre, rfc=rfc, tipo_sociedad_id=t.id, regimen_clave="601", tiene_trabajadores=trabajadores, acceso_cliente=cliente, demo_escala=Decimal(escala), demo_cuenta_nueva=cuenta_nueva, creada_por=us["SA"].id)
    db.add(e)
    db.flush()
    crear_catalogo(db, e, us["SA"].id)
    for funcion, rol in (("ELABORA", "CONTADOR"), ("REVISA", "ASESOR"), ("AUTORIZA", "SOCIO")):
        db.add(AsignacionEmpresa(empresa_id=e.id, usuario_id=us[rol].id, funcion=funcion))
    if cliente:
        db.add(ClienteEmpresa(usuario_id=us["CLIENTE"].id, empresa_id=e.id))
    db.flush()
    return e


def _periodo_actual(db: Session, e: Empresa, us: dict, coef: str | None, sua: bool) -> Periodo:
    """Periodo de octubre en CAPTURA, con balanza guardada, plantilla, datos y papeles generados."""
    p = Periodo(empresa_id=e.id, anio=ANIO_DEMO, mes=MES_DEMO, estado="CAPTURA", abierto_por=us["CONTADOR"].id)
    db.add(p)
    db.flush()
    demo.insertar_carga(db, e, p, demo.hojas_demo(e, MES_DEMO), "GUARDADA", us["CONTADOR"], dbmod.ahora())
    p.plantilla_id = db.scalar(select(PlantillaExcel.id).where(PlantillaExcel.tipo_sociedad_id == e.tipo_sociedad_id))
    if coef:
        db.add(DatoAdicional(periodo_id=p.id, clave="coeficiente", valor=coef, capturado_por=us["CONTADOR"].id))
    db.flush()
    if sua:
        req = next(r for r in periodos.requeridos(db, e, p) if r["key"] == "sua")
        db.add(DatoAdicional(periodo_id=p.id, clave="sua", valor=req["ejemplo"], capturado_por=us["CONTADOR"].id))
    db.commit()
    modulos.generar_papeles(db, us["CONTADOR"], p.id)
    return p


def sembrar_demo(db: Session) -> None:
    us = _usuarios(db)
    db.add(FormatoEF(nombre="FORMATO EJECUTIVO DEL DESPACHO", origen="SUPERVISOR", color="AZUL", detalle="GRUPO", creado_por=us["SOCIO"].id))
    db.add(FormatoEF(nombre="FORMATO NIF ANALÍTICO", origen="SUPERVISOR", color="GRIS", detalle="SUBCUENTA", leyenda="CIFRAS EXPRESADAS EN PESOS MEXICANOS · NIF SERIE B", creado_por=us["ASESOR"].id))
    db.flush()

    # 1) TECH SOLUTIONS — CAPTURA con balanza con incidencias (flujo completo desde cero)
    e1 = _empresa(db, us, "TSO120304AB1", "TECH SOLUTIONS S.A. DE C.V.", "S.A. DE C.V.", True, True, "1.00", cuenta_nueva=True)
    db.add(PerdidaFiscal(empresa_id=e1.id, ejercicio_origen=2023, monto=Decimal("350000")))
    db.add(SaldoFiscal(empresa_id=e1.id, ejercicio=ANIO_DEMO, tipo="CUFIN", saldo_inicial=Decimal("1850000"), periodo_actualizacion=date(ANIO_DEMO - 1, 12, 1)))
    demo.sembrar_historial(db, e1, ANIO_DEMO, MES_DEMO - 1, us["CONTADOR"], us["SOCIO"], Decimal("0.1850"), con_cedulas=True)
    p1 = Periodo(empresa_id=e1.id, anio=ANIO_DEMO, mes=MES_DEMO, estado="CAPTURA", escenario_demo="INCIDENCIAS", abierto_por=us["CONTADOR"].id)
    db.add(p1)
    db.commit()

    # 2) INDUSTRIAS ALFA — APROBADO: falta generar estados, checklist y publicar
    e2 = _empresa(db, us, "IAL980102CD2", "INDUSTRIAS ALFA S. DE R.L. DE C.V.", "S. DE R.L. DE C.V.", True, True, "1.60")
    db.add(SaldoFiscal(empresa_id=e2.id, ejercicio=ANIO_DEMO, tipo="CUFIN", saldo_inicial=Decimal("3200000"), periodo_actualizacion=date(ANIO_DEMO - 1, 12, 1)))
    db.add(FormatoEF(nombre="FORMATO INDUSTRIAS ALFA", origen="CLIENTE", empresa_id=e2.id, color="VERDE", detalle="CUENTA", creado_por=us["ASESOR"].id))
    demo.sembrar_historial(db, e2, ANIO_DEMO, MES_DEMO - 1, us["CONTADOR"], us["SOCIO"], Decimal("0.2150"), con_cedulas=True)
    p2 = _periodo_actual(db, e2, us, "0.2150", sua=True)
    periodos.enviar_revision(db, p2, us["CONTADOR"])
    periodos.aprobar(db, p2, us["ASESOR"])
    db.commit()

    # 3) SERVICIOS GENERALES DEL NORTE — EN REVISIÓN, con un ajuste manual en la plantilla que el M4 detecta
    e3 = _empresa(db, us, "SGN050607EF3", "SERVICIOS GENERALES DEL NORTE S.A.P.I. DE C.V.", "S.A.P.I. DE C.V.", False, False, "0.70")
    db.add(EmpresaParametroAnual(empresa_id=e3.id, ejercicio=ANIO_DEMO, coeficiente_utilidad=Decimal("0.1720")))
    db.add(PerdidaFiscal(empresa_id=e3.id, ejercicio_origen=2024, monto=Decimal("120000")))
    demo.sembrar_historial(db, e3, ANIO_DEMO, MES_DEMO - 1, us["CONTADOR"], us["SOCIO"], Decimal("0.1720"), con_cedulas=True)
    p3 = _periodo_actual(db, e3, us, None, sua=False)
    papel = periodos.papel_vigente(db, p3.id)
    papel.ajuste_resultado = Decimal("1250.00")
    ej = periodos.cargar_ejercicio(db, e3.id, ANIO_DEMO, MES_DEMO)
    papel.resultado = a_json(papeles_trabajo(ej, modulos.parametros_papeles(db, p3, papel.ajuste_resultado)))
    periodos.enviar_revision(db, p3, us["CONTADOR"])
    db.commit()

    # 4) COMERCIALIZADORA DEL BAJÍO — PUBLICADO (fin de flujo); lista para iniciar noviembre
    e4 = _empresa(db, us, "CBA150910GH4", "COMERCIALIZADORA DEL BAJÍO S.A.S.", "S.A.S.", True, False, "0.45")
    db.add(EmpresaParametroAnual(empresa_id=e4.id, ejercicio=ANIO_DEMO, coeficiente_utilidad=Decimal("0.1430")))
    f4 = FormatoEF(nombre="FORMATO BAJÍO", origen="CLIENTE", empresa_id=e4.id, color="VINO", detalle="CUENTA", creado_por=us["ASESOR"].id)
    db.add(f4)
    demo.sembrar_historial(db, e4, ANIO_DEMO, MES_DEMO - 1, us["CONTADOR"], us["SOCIO"], Decimal("0.1430"), con_cedulas=True)
    p4 = _periodo_actual(db, e4, us, None, sua=True)
    periodos.enviar_revision(db, p4, us["CONTADOR"])
    periodos.aprobar(db, p4, us["ASESOR"])
    db.commit()
    formato = modulos.resolver_formato(db, us["ASESOR"], p4, "CLIENTE", None)
    modulos.generar_estados(db, us["ASESOR"], p4.id, {"origen": "CLIENTE", "formato": formato, "alcance": "MENSUAL", "desde": 1, "hasta": MES_DEMO})
    modulos.ejecutar_checklist(db, us["CONTADOR"], p4)
    db.commit()
    modulos.publicar(db, us["SOCIO"], p4.id)


def sembrar(db: Session) -> str:
    if db.scalar(select(Rol).limit(1)):
        return "LA BASE YA TIENE DATOS: NO SE SEMBRÓ NADA (USE --reset PARA REINICIAR)"
    sembrar_base(db)
    if settings.demo:
        sembrar_demo(db)
    return "SEMILLA APLICADA"


def vaciar(db: Session) -> None:
    """Vacía todas las tablas conservando el esquema y la versión de Alembic (no requiere reiniciar la API)."""
    tablas = dbmod.Base.metadata.sorted_tables
    if db.get_bind().dialect.name == "postgresql":
        # TRUNCATE no dispara los triggers por fila de inmutabilidad de periodos publicados.
        db.execute(text("TRUNCATE TABLE " + ", ".join(f'"{t.name}"' for t in tablas) + " RESTART IDENTITY CASCADE"))
    else:
        for t in reversed(tablas):
            db.execute(t.delete())
    db.commit()


def reiniciar_demo(db: Session) -> None:
    """Restaura el escenario de demostración desde cero (4 empresas, una en cada estado del flujo)."""
    vaciar(db)
    sembrar_base(db)
    sembrar_demo(db)


def reiniciar() -> None:
    from alembic import command
    from alembic.config import Config

    with dbmod.engine.begin() as c:
        if dbmod.engine.dialect.name == "postgresql":
            c.execute(text("DROP SCHEMA public CASCADE"))
            c.execute(text("CREATE SCHEMA public"))
        else:
            dbmod.Base.metadata.drop_all(c)
    command.upgrade(Config("alembic.ini"), "head")


if __name__ == "__main__":
    if "--reset" in sys.argv:
        reiniciar()
    with dbmod.SessionLocal() as s:
        print(sembrar(s))
