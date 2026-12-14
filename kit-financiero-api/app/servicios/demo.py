"""Datos de demostración: historial de balanzas (y cédulas) generado con el simulador."""

from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy.orm import Session

from app.contable import simulador
from app.contable.balanza import construir_filas
from app.contable.estados import Ejercicio
from app.contable.numeros import a_json
from app.contable.papeles import ParametrosPapeles, papeles_trabajo, sua_ejemplo
from app.contable.reportes import MESES, contenido_cedula
from app.modelos import BalanzaCarga, BalanzaDetalle, Cedula, Empresa, Periodo, PeriodoTransicion, Usuario
from app.servicios.empresas import catalogo, descriptor
from app.servicios.indicadores import buscador_inpc


def _fecha(anio: int, mes: int, dia: int = 12, hora: int = 10) -> datetime:
    if mes > 12:
        anio, mes = anio + 1, mes - 12
    return datetime(anio, mes, dia, hora, tzinfo=timezone.utc)


def insertar_carga(db: Session, e: Empresa, periodo: Periodo, hojas: dict, estado: str, autor: Usuario | None, fecha: datetime) -> BalanzaCarga:
    cat = catalogo(db, e.id)
    filas = construir_filas(hojas, descriptor(cat))
    carga = BalanzaCarga(
        periodo_id=periodo.id, archivo_nombre=f"BALANZA_{MESES[periodo.mes - 1]}_{periodo.anio}_{e.rfc}.XLSX", version=1, estado=estado, es_vigente=True,
        cargado_por=autor.id if autor else None, cargado_en=fecha, guardado_en=fecha if estado == "GUARDADA" else None,
        resumen_validacion={"bloqueante": False, "v0": 0, "v1": 0, "v2": 0, "v3": 0, "v4": 0},
    )
    db.add(carga)
    db.flush()
    for i, f in enumerate(filas, start=5):
        db.add(BalanzaDetalle(carga_id=carga.id, fila=i, clave16=f["clave"], descripcion_archivo=f["desc"], saldo_inicial=f["si"], cargos=f["car"], abonos=f["abo"], saldo_final=f["sf"], cuenta_empresa_id=cat[f["clave"]].id if f["clave"] in cat else None))
    return carga


def hojas_demo(e: Empresa, mes: int) -> dict:
    return simulador.hojas_mes(e.rfc, e.demo_escala or 1, e.demo_cuenta_nueva, mes)


def sembrar_historial(db: Session, e: Empresa, anio: int, hasta_mes: int, autor: Usuario | None, autorizo: Usuario | None, coeficiente: Decimal, con_cedulas: bool) -> None:
    """Crea los periodos ENE..hasta_mes como PUBLICADOS con su balanza guardada (y cédulas si se indica)."""
    inpc = buscador_inpc(db)
    desc = descriptor(catalogo(db, e.id))
    meses: dict[int, dict] = {}
    for m in range(1, hasta_mes + 1):
        p = Periodo(empresa_id=e.id, anio=anio, mes=m, estado="PUBLICADO", escenario_demo="HISTORICO", abierto_en=_fecha(anio, m, 1), publicado_en=_fecha(anio, m + 1))
        db.add(p)
        db.flush()
        db.add(PeriodoTransicion(periodo_id=p.id, de_estado="APROBADO", a_estado="PUBLICADO", usuario_id=autorizo.id if autorizo else None, fecha=_fecha(anio, m + 1), comentario="CARGA HISTÓRICA"))
        meses[m] = hojas_demo(e, m)
        insertar_carga(db, e, p, meses[m], "GUARDADA", autor, _fecha(anio, m + 1, 5))
        if con_cedulas:
            ej = Ejercicio({k: v for k, v in meses.items()})
            P = ParametrosPapeles(anio=anio, mes=m, inpc=inpc, coeficiente=coeficiente, tiene_trabajadores=e.tiene_trabajadores, sua_declarado=sua_ejemplo(ej, m) if e.tiene_trabajadores else None)
            pt = papeles_trabajo(ej, P)
            for tipo in ("RESUMEN", "EF", "ISR", "IVA", "IMSS", "CHECKLIST"):
                if tipo == "IMSS" and not e.tiene_trabajadores:
                    continue
                db.add(Cedula(
                    periodo_id=p.id, empresa_id=e.id, anio=anio, mes=m, tipo=tipo, contenido=a_json(contenido_cedula(tipo, ej, anio, m, pt, Decimal("5.00"), desc)),
                    autorizado_por=autorizo.id if autorizo else None, autorizado_en=_fecha(anio, m + 1), firmante_nombre=autorizo.nombre if autorizo else "ADMINISTRADOR",
                ))
    db.flush()
