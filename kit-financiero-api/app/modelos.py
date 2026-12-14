"""Modelo de datos (PostgreSQL). Esquema lógico por bloques: acceso, catálogos, empresa, flujo,
módulos 1-4, publicación, indicadores (Banxico) y sistema."""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base, ahora

TS = DateTime(timezone=True)


# ---------------------------------------------------------------- acceso ----


class Rol(Base):
    __tablename__ = "rol"
    id: Mapped[int] = mapped_column(primary_key=True)
    clave: Mapped[str] = mapped_column(String(20), unique=True)
    nombre: Mapped[str] = mapped_column(String(80))
    descripcion: Mapped[str] = mapped_column(String(300), default="")
    permisos: Mapped[list["Permiso"]] = relationship(secondary="rol_permiso", lazy="selectin")


class Permiso(Base):
    __tablename__ = "permiso"
    id: Mapped[int] = mapped_column(primary_key=True)
    clave: Mapped[str] = mapped_column(String(50), unique=True)
    descripcion: Mapped[str] = mapped_column(String(200))


class RolPermiso(Base):
    __tablename__ = "rol_permiso"
    rol_id: Mapped[int] = mapped_column(ForeignKey("rol.id", ondelete="CASCADE"), primary_key=True)
    permiso_id: Mapped[int] = mapped_column(ForeignKey("permiso.id", ondelete="CASCADE"), primary_key=True)


class Usuario(Base):
    __tablename__ = "usuario"
    __table_args__ = (CheckConstraint("tipo IN ('INTERNO','CLIENTE')", name="ck_usuario_tipo"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    tipo: Mapped[str] = mapped_column(String(10))
    # Enlace lógico con la BD de personal (SQL Server). No es FK: son bases distintas.
    empleado_id: Mapped[str | None] = mapped_column(String(40), unique=True)
    usuario: Mapped[str] = mapped_column(String(120), unique=True)
    rol_id: Mapped[int] = mapped_column(ForeignKey("rol.id"))
    # Copia (caché) de datos de personal, se refresca en login y sincronización nocturna.
    nombre: Mapped[str] = mapped_column(String(150))
    correo: Mapped[str | None] = mapped_column(String(150))
    puesto: Mapped[str | None] = mapped_column(String(120))
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    sincronizado_en: Mapped[datetime | None] = mapped_column(TS)
    ultimo_acceso: Mapped[datetime | None] = mapped_column(TS)
    creado_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    rol: Mapped[Rol] = relationship(lazy="joined")

    @property
    def permisos(self) -> set[str]:
        return {p.clave for p in self.rol.permisos}


class CredencialCliente(Base):
    """Solo para clientes: no existen en la BD de personal."""

    __tablename__ = "credencial_cliente"
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), primary_key=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    intentos_fallidos: Mapped[int] = mapped_column(Integer, default=0)
    bloqueado_hasta: Mapped[datetime | None] = mapped_column(TS)
    actualizado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class TokenRefresco(Base):
    __tablename__ = "token_refresco"
    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expira: Mapped[datetime] = mapped_column(TS)
    revocado: Mapped[bool] = mapped_column(Boolean, default=False)
    creado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class AsignacionEmpresa(Base):
    """Quién elabora, revisa y autoriza cada empresa (de aquí salen las firmas)."""

    __tablename__ = "asignacion_empresa"
    __table_args__ = (
        UniqueConstraint("empresa_id", "funcion", "usuario_id", name="uq_asignacion"),
        CheckConstraint("funcion IN ('ELABORA','REVISA','AUTORIZA')", name="ck_asignacion_funcion"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"), index=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id"))
    funcion: Mapped[str] = mapped_column(String(10))
    vigente: Mapped[bool] = mapped_column(Boolean, default=True)
    usuario: Mapped[Usuario] = relationship(lazy="joined")


class ClienteEmpresa(Base):
    __tablename__ = "cliente_empresa"
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"), primary_key=True)


# ------------------------------------------------------------- catálogos ----


class TipoSociedad(Base):
    __tablename__ = "tipo_sociedad"
    id: Mapped[int] = mapped_column(primary_key=True)
    clave: Mapped[str] = mapped_column(String(30), unique=True)
    persona: Mapped[str] = mapped_column(String(6))
    longitud_rfc: Mapped[int] = mapped_column(Integer)


class RegimenFiscal(Base):
    __tablename__ = "regimen_fiscal"
    clave: Mapped[str] = mapped_column(String(3), primary_key=True)
    descripcion: Mapped[str] = mapped_column(String(200))
    persona: Mapped[str] = mapped_column(String(6))


class CuentaGeneral(Base):
    __tablename__ = "cuenta_general"
    __table_args__ = (
        CheckConstraint("length(clave16) = 16", name="ck_cg_clave16"),
        CheckConstraint("naturaleza IN ('D','A')", name="ck_cg_naturaleza"),
        CheckConstraint("nivel BETWEEN 1 AND 4", name="ck_cg_nivel"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    clave16: Mapped[str] = mapped_column(String(16), unique=True)
    codigo: Mapped[str] = mapped_column(String(4))
    nivel: Mapped[int] = mapped_column(Integer)
    padre_id: Mapped[int | None] = mapped_column(ForeignKey("cuenta_general.id"))
    nombre: Mapped[str] = mapped_column(String(150))
    naturaleza: Mapped[str] = mapped_column(String(1))
    rubro: Mapped[int] = mapped_column(Integer)
    agrupador_sat: Mapped[str | None] = mapped_column(String(10))
    nota: Mapped[str | None] = mapped_column(String(300))
    activa: Mapped[bool] = mapped_column(Boolean, default=True)


class PlantillaExcel(Base):
    __tablename__ = "plantilla_excel"
    __table_args__ = (UniqueConstraint("tipo_sociedad_id", "version", name="uq_plantilla_version"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    tipo_sociedad_id: Mapped[int] = mapped_column(ForeignKey("tipo_sociedad.id"))
    nombre: Mapped[str] = mapped_column(String(200))
    version: Mapped[int] = mapped_column(Integer, default=1)
    vigente_desde: Mapped[date] = mapped_column(Date)
    archivo_ruta: Mapped[str | None] = mapped_column(String(300))
    hash: Mapped[str | None] = mapped_column(String(64))
    responsable_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    activa: Mapped[bool] = mapped_column(Boolean, default=True)
    tipo_sociedad: Mapped[TipoSociedad] = relationship(lazy="joined")


class FormatoEF(Base):
    __tablename__ = "formato_ef"
    __table_args__ = (CheckConstraint("origen IN ('CLIENTE','SUPERVISOR')", name="ck_formato_origen"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    nombre: Mapped[str] = mapped_column(String(120))
    origen: Mapped[str] = mapped_column(String(10))
    empresa_id: Mapped[int | None] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"))
    color: Mapped[str] = mapped_column(String(10), default="AZUL")
    detalle: Mapped[str] = mapped_column(String(10), default="CUENTA")
    firmas: Mapped[bool] = mapped_column(Boolean, default=True)
    leyenda: Mapped[str] = mapped_column(String(200), default="CIFRAS EXPRESADAS EN PESOS MEXICANOS")
    activo: Mapped[bool] = mapped_column(Boolean, default=True)
    creado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    creado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


# --------------------------------------------------------------- empresa ----


class Empresa(Base):
    __tablename__ = "empresa"
    id: Mapped[int] = mapped_column(primary_key=True)
    razon_social: Mapped[str] = mapped_column(String(200))
    rfc: Mapped[str] = mapped_column(String(13), unique=True)
    tipo_sociedad_id: Mapped[int] = mapped_column(ForeignKey("tipo_sociedad.id"))
    regimen_clave: Mapped[str | None] = mapped_column(ForeignKey("regimen_fiscal.clave"))
    tiene_trabajadores: Mapped[bool] = mapped_column(Boolean, default=False)
    registro_patronal: Mapped[str | None] = mapped_column(String(20))
    acceso_cliente: Mapped[bool] = mapped_column(Boolean, default=False)
    activa: Mapped[bool] = mapped_column(Boolean, default=True)
    # Solo demostración: semilla para generar balanzas de ejemplo
    demo_escala: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))
    demo_cuenta_nueva: Mapped[bool] = mapped_column(Boolean, default=False)
    creada_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    creada_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    tipo_sociedad: Mapped[TipoSociedad] = relationship(lazy="joined")


class EmpresaParametroAnual(Base):
    __tablename__ = "empresa_parametro_anual"
    __table_args__ = (UniqueConstraint("empresa_id", "ejercicio", name="uq_parametro_anual"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"))
    ejercicio: Mapped[int] = mapped_column(Integer)
    coeficiente_utilidad: Mapped[Decimal | None] = mapped_column(Numeric(6, 4))
    tasa_isr: Mapped[Decimal] = mapped_column(Numeric(5, 4), default=Decimal("0.30"))


class PerdidaFiscal(Base):
    __tablename__ = "perdida_fiscal"
    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"), index=True)
    ejercicio_origen: Mapped[int] = mapped_column(Integer)
    monto: Mapped[Decimal]
    amortizado_previo: Mapped[Decimal] = mapped_column(default=Decimal("0"))


class SaldoFiscal(Base):
    __tablename__ = "saldo_fiscal"
    __table_args__ = (
        UniqueConstraint("empresa_id", "ejercicio", "tipo", name="uq_saldo_fiscal"),
        CheckConstraint("tipo IN ('CUFIN','CUCA')", name="ck_saldo_fiscal_tipo"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"))
    ejercicio: Mapped[int] = mapped_column(Integer)
    tipo: Mapped[str] = mapped_column(String(5))
    saldo_inicial: Mapped[Decimal]
    periodo_actualizacion: Mapped[date] = mapped_column(Date)


class ActivoFijo(Base):
    __tablename__ = "activo_fijo"
    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"), index=True)
    codigo_cuenta: Mapped[str] = mapped_column(String(4))
    descripcion: Mapped[str] = mapped_column(String(150))
    moi: Mapped[Decimal]
    fecha_adquisicion: Mapped[date] = mapped_column(Date)
    tasa_contable: Mapped[Decimal] = mapped_column(Numeric(5, 4))
    tasa_fiscal: Mapped[Decimal] = mapped_column(Numeric(5, 4))
    activo: Mapped[bool] = mapped_column(Boolean, default=True)


class CuentaEmpresa(Base):
    """Catálogo propio de la empresa (copia del general + subcuentas N4). Solo se edita la descripción."""

    __tablename__ = "cuenta_empresa"
    __table_args__ = (
        UniqueConstraint("empresa_id", "clave16", name="uq_cuenta_empresa"),
        CheckConstraint("length(clave16) = 16", name="ck_ce_clave16"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"), index=True)
    clave16: Mapped[str] = mapped_column(String(16))
    cuenta_general_id: Mapped[int | None] = mapped_column(ForeignKey("cuenta_general.id"))
    nivel: Mapped[int] = mapped_column(Integer)
    descripcion: Mapped[str] = mapped_column(String(150))
    naturaleza: Mapped[str] = mapped_column(String(1))
    activa: Mapped[bool] = mapped_column(Boolean, default=True)
    creada_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    creada_en: Mapped[datetime] = mapped_column(TS, default=ahora)


# ------------------------------------------------------- periodo y flujo ----

ESTADOS = ("CAPTURA", "EN_REVISION", "APROBADO", "PUBLICADO")


class Periodo(Base):
    __tablename__ = "periodo"
    __table_args__ = (
        UniqueConstraint("empresa_id", "anio", "mes", name="uq_periodo"),
        CheckConstraint("mes BETWEEN 1 AND 12", name="ck_periodo_mes"),
        CheckConstraint("estado IN ('CAPTURA','EN_REVISION','APROBADO','PUBLICADO')", name="ck_periodo_estado"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id", ondelete="CASCADE"), index=True)
    anio: Mapped[int] = mapped_column(Integer)
    mes: Mapped[int] = mapped_column(Integer)
    estado: Mapped[str] = mapped_column(String(12), default="CAPTURA")
    escenario_demo: Mapped[str] = mapped_column(String(12), default="LIMPIO")  # INCIDENCIAS | LIMPIO
    plantilla_id: Mapped[int | None] = mapped_column(ForeignKey("plantilla_excel.id"))
    requiere_recalculo: Mapped[bool] = mapped_column(Boolean, default=False)
    m3_config: Mapped[dict | None]
    abierto_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    abierto_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    publicado_en: Mapped[datetime | None] = mapped_column(TS)
    empresa: Mapped[Empresa] = relationship(lazy="joined")


class PeriodoTransicion(Base):
    __tablename__ = "periodo_transicion"
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"), index=True)
    de_estado: Mapped[str | None] = mapped_column(String(12))
    a_estado: Mapped[str] = mapped_column(String(12))
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    fecha: Mapped[datetime] = mapped_column(TS, default=ahora)
    comentario: Mapped[str | None] = mapped_column(Text)


class Observacion(Base):
    __tablename__ = "observacion"
    __table_args__ = (CheckConstraint("tipo IN ('DEVOLUCION','DISCREPANCIA')", name="ck_observacion_tipo"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"), index=True)
    tipo: Mapped[str] = mapped_column(String(12))
    texto: Mapped[str] = mapped_column(Text)
    creada_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    creada_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    atendida: Mapped[bool] = mapped_column(Boolean, default=False)
    atendida_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    atendida_en: Mapped[datetime | None] = mapped_column(TS)


# ------------------------------------------------------- Módulo 1 balanza ----


class BalanzaCarga(Base):
    __tablename__ = "balanza_carga"
    __table_args__ = (
        Index(
            "uq_balanza_vigente",
            "periodo_id",
            unique=True,
            postgresql_where=text("es_vigente"),
            sqlite_where=text("es_vigente"),
        ),
        CheckConstraint("estado IN ('CON_INCIDENCIAS','VALIDA','GUARDADA','REEMPLAZADA')", name="ck_balanza_estado"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"), index=True)
    archivo_nombre: Mapped[str] = mapped_column(String(200))
    archivo_ruta: Mapped[str | None] = mapped_column(String(300))
    hash: Mapped[str | None] = mapped_column(String(64))
    version: Mapped[int] = mapped_column(Integer, default=1)
    estado: Mapped[str] = mapped_column(String(16))
    es_vigente: Mapped[bool] = mapped_column(Boolean, default=True)
    resumen_validacion: Mapped[dict | None]
    cargado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    cargado_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    guardado_en: Mapped[datetime | None] = mapped_column(TS)


class BalanzaDetalle(Base):
    __tablename__ = "balanza_detalle"
    id: Mapped[int] = mapped_column(primary_key=True)
    carga_id: Mapped[int] = mapped_column(ForeignKey("balanza_carga.id", ondelete="CASCADE"), index=True)
    fila: Mapped[int] = mapped_column(Integer)
    clave16: Mapped[str] = mapped_column(String(16))
    descripcion_archivo: Mapped[str] = mapped_column(String(200), default="")
    saldo_inicial: Mapped[Decimal | None]
    cargos: Mapped[Decimal | None]
    abonos: Mapped[Decimal | None]
    saldo_final: Mapped[Decimal | None]
    # RESTRICT: no se puede borrar una clave del catálogo si ya tiene movimientos.
    cuenta_empresa_id: Mapped[int | None] = mapped_column(ForeignKey("cuenta_empresa.id", ondelete="RESTRICT"))


class ValidacionIncidencia(Base):
    __tablename__ = "validacion_incidencia"
    id: Mapped[int] = mapped_column(primary_key=True)
    carga_id: Mapped[int] = mapped_column(ForeignKey("balanza_carga.id", ondelete="CASCADE"), index=True)
    validacion: Mapped[str] = mapped_column(String(4))
    estado: Mapped[str] = mapped_column(String(10))
    clave16: Mapped[str | None] = mapped_column(String(16))
    diferencia: Mapped[Decimal | None]
    mensaje: Mapped[str] = mapped_column(String(300))


# ------------------------------------------------ Módulo 2 papeles trabajo ----


class DatoAdicional(Base):
    __tablename__ = "dato_adicional"
    __table_args__ = (UniqueConstraint("periodo_id", "clave", name="uq_dato_adicional"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"))
    clave: Mapped[str] = mapped_column(String(20))
    valor: Mapped[str] = mapped_column(String(40))
    fuente: Mapped[str] = mapped_column(String(10), default="MANUAL")
    capturado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    capturado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class PapelTrabajo(Base):
    __tablename__ = "papel_trabajo"
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"), index=True)
    plantilla_id: Mapped[int | None] = mapped_column(ForeignKey("plantilla_excel.id"))
    version: Mapped[int] = mapped_column(Integer, default=1)
    vigente: Mapped[bool] = mapped_column(Boolean, default=True)
    # Ajuste manual registrado en la plantilla (diferencia contra contabilidad que detecta el M4)
    ajuste_resultado: Mapped[Decimal] = mapped_column(default=Decimal("0"))
    resultado: Mapped[dict]
    archivo_ruta: Mapped[str | None] = mapped_column(String(300))
    generado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    generado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class CifraControl(Base):
    """Cifras clave por origen (M1/M2/M3) que el Módulo 4 compara entre sí."""

    __tablename__ = "cifra_control"
    __table_args__ = (UniqueConstraint("periodo_id", "origen", "concepto", name="uq_cifra_control"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"))
    origen: Mapped[str] = mapped_column(String(2))
    concepto: Mapped[str] = mapped_column(String(40))
    valor: Mapped[Decimal]
    generado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


# ---------------------------------------------- Módulo 3 estados financieros --


class EstadoFinanciero(Base):
    __tablename__ = "estado_financiero"
    __table_args__ = (CheckConstraint("tipo IN ('BG','ER','ECC','EFE')", name="ck_ef_tipo"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"), index=True)
    tipo: Mapped[str] = mapped_column(String(3))
    formato: Mapped[dict]
    alcance: Mapped[str] = mapped_column(String(10))
    mes_desde: Mapped[int] = mapped_column(Integer)
    mes_hasta: Mapped[int] = mapped_column(Integer)
    contenido: Mapped[dict]
    version: Mapped[int] = mapped_column(Integer, default=1)
    vigente: Mapped[bool] = mapped_column(Boolean, default=True)
    generado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    generado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


# ------------------------------------------------ Módulo 4 y publicación ----


class ChecklistEjecucion(Base):
    __tablename__ = "checklist_ejecucion"
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="CASCADE"), index=True)
    tolerancia: Mapped[Decimal]
    dif_maxima: Mapped[Decimal]
    resultado: Mapped[str] = mapped_column(String(10))
    detalle: Mapped[dict]
    ejecutado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    ejecutado_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    cruces: Mapped[list["ChecklistCruce"]] = relationship(lazy="selectin", cascade="all, delete-orphan")


class ChecklistCruce(Base):
    __tablename__ = "checklist_cruce"
    id: Mapped[int] = mapped_column(primary_key=True)
    ejecucion_id: Mapped[int] = mapped_column(ForeignKey("checklist_ejecucion.id", ondelete="CASCADE"))
    numero: Mapped[int] = mapped_column(Integer)
    concepto: Mapped[str] = mapped_column(String(200))
    valor_a: Mapped[Decimal]
    valor_b: Mapped[Decimal]
    valor_c: Mapped[Decimal | None]
    diferencia: Mapped[Decimal]
    estado: Mapped[str] = mapped_column(String(12))


class Cedula(Base):
    __tablename__ = "cedula"
    __table_args__ = (Index("ix_cedula_empresa_periodo", "empresa_id", "anio", "mes"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    periodo_id: Mapped[int] = mapped_column(ForeignKey("periodo.id", ondelete="RESTRICT"))
    empresa_id: Mapped[int] = mapped_column(ForeignKey("empresa.id"))
    anio: Mapped[int] = mapped_column(Integer)
    mes: Mapped[int] = mapped_column(Integer)
    tipo: Mapped[str] = mapped_column(String(10))
    contenido: Mapped[dict]
    archivo_ruta: Mapped[str | None] = mapped_column(String(300))
    hash: Mapped[str | None] = mapped_column(String(64))
    version: Mapped[int] = mapped_column(Integer, default=1)
    autorizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    autorizado_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    firmante_nombre: Mapped[str] = mapped_column(String(150))
    revocada_en: Mapped[datetime | None] = mapped_column(TS)


class CedulaDescarga(Base):
    __tablename__ = "cedula_descarga"
    id: Mapped[int] = mapped_column(primary_key=True)
    cedula_id: Mapped[int] = mapped_column(ForeignKey("cedula.id", ondelete="CASCADE"), index=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    formato: Mapped[str] = mapped_column(String(5))
    ip: Mapped[str | None] = mapped_column(String(45))
    fecha: Mapped[datetime] = mapped_column(TS, default=ahora)


# ------------------------------------------------------ indicadores Banxico --


class Indicador(Base):
    __tablename__ = "indicador"
    id: Mapped[int] = mapped_column(primary_key=True)
    clave: Mapped[str] = mapped_column(String(20), unique=True)
    serie_banxico: Mapped[str] = mapped_column(String(20))
    descripcion: Mapped[str] = mapped_column(String(200))
    base: Mapped[str | None] = mapped_column(String(80))


class IndicadorValor(Base):
    __tablename__ = "indicador_valor"
    __table_args__ = (
        UniqueConstraint("indicador_id", "periodo", name="uq_indicador_periodo"),
        CheckConstraint("fuente IN ('BANXICO','MANUAL','MUESTRA')", name="ck_indicador_fuente"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    indicador_id: Mapped[int] = mapped_column(ForeignKey("indicador.id", ondelete="CASCADE"))
    periodo: Mapped[date] = mapped_column(Date)  # primer día del mes
    valor: Mapped[Decimal] = mapped_column(Numeric(12, 6))
    fuente: Mapped[str] = mapped_column(String(10))
    obtenido_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class SincronizacionLog(Base):
    __tablename__ = "sincronizacion_log"
    id: Mapped[int] = mapped_column(primary_key=True)
    indicador_id: Mapped[int] = mapped_column(ForeignKey("indicador.id", ondelete="CASCADE"))
    ejecutado_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    estado: Mapped[str] = mapped_column(String(10))
    registros: Mapped[int] = mapped_column(Integer, default=0)
    mensaje: Mapped[str] = mapped_column(String(500), default="")


# ----------------------------------------------------------------- sistema --


class ParametroSistema(Base):
    __tablename__ = "parametro_sistema"
    clave: Mapped[str] = mapped_column(String(50), primary_key=True)
    valor: Mapped[str] = mapped_column(String(200))
    descripcion: Mapped[str] = mapped_column(String(300), default="")
    actualizado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    actualizado_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class Bitacora(Base):
    __tablename__ = "bitacora"
    id: Mapped[int] = mapped_column(BigInteger().with_variant(Integer, "sqlite"), primary_key=True)
    fecha: Mapped[datetime] = mapped_column(TS, default=ahora, index=True)
    usuario_id: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    empresa_id: Mapped[int | None] = mapped_column(ForeignKey("empresa.id", ondelete="SET NULL"), index=True)
    periodo_id: Mapped[int | None] = mapped_column(ForeignKey("periodo.id", ondelete="SET NULL"))
    accion: Mapped[str] = mapped_column(String(80))
    detalle: Mapped[str | None] = mapped_column(String(600))
    ip: Mapped[str | None] = mapped_column(String(45))


class Notificacion(Base):
    __tablename__ = "notificacion"
    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), index=True)
    titulo: Mapped[str] = mapped_column(String(150))
    mensaje: Mapped[str] = mapped_column(String(500))
    url: Mapped[str | None] = mapped_column(String(300))
    leida: Mapped[bool] = mapped_column(Boolean, default=False)
    creada_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class SuscripcionPush(Base):
    __tablename__ = "suscripcion_push"
    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[int] = mapped_column(ForeignKey("usuario.id", ondelete="CASCADE"), index=True)
    endpoint: Mapped[str] = mapped_column(String(600), unique=True)
    p256dh: Mapped[str] = mapped_column(String(200))
    auth: Mapped[str] = mapped_column(String(100))
    creada_en: Mapped[datetime] = mapped_column(TS, default=ahora)


class Trabajo(Base):
    """Procesos en segundo plano (generación de documentos, publicación)."""

    __tablename__ = "trabajo"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    tipo: Mapped[str] = mapped_column(String(40))
    estado: Mapped[str] = mapped_column(String(12), default="PENDIENTE")
    progreso: Mapped[int] = mapped_column(Integer, default=0)
    mensaje: Mapped[str] = mapped_column(String(300), default="")
    resultado: Mapped[dict | None]
    creado_por: Mapped[int | None] = mapped_column(ForeignKey("usuario.id"))
    creado_en: Mapped[datetime] = mapped_column(TS, default=ahora)
    terminado_en: Mapped[datetime | None] = mapped_column(TS)
