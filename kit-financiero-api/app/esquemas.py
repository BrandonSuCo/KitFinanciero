"""Esquemas de entrada (JSON en camelCase para el frontend)."""

from datetime import date
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class Modelo(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, str_strip_whitespace=True)


class LoginIn(Modelo):
    usuario: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=1, max_length=200)


class PasswordIn(Modelo):
    password_actual: str | None = None
    password: str = Field(min_length=8, max_length=200)


class UsuarioIn(Modelo):
    tipo: Literal["INTERNO", "CLIENTE"]
    rol: str
    empleado_id: str | None = None
    correo: str | None = None
    nombre: str | None = None
    password: str | None = Field(default=None, min_length=8)
    empresas: list[int] = []


class UsuarioPatch(Modelo):
    rol: str | None = None
    activo: bool | None = None
    nombre: str | None = None
    empresas: list[int] | None = None


class EmpresaIn(Modelo):
    razon_social: str = Field(min_length=3, max_length=200)
    rfc: str = Field(min_length=12, max_length=13)
    tipo_sociedad_id: int
    regimen_clave: str | None = None
    tiene_trabajadores: bool = False
    registro_patronal: str | None = None
    acceso_cliente: bool = False
    anio: int | None = None
    mes: int | None = Field(default=None, ge=1, le=12)
    coeficiente_utilidad: Decimal | None = None
    asignado_a: int | None = None  # usuario responsable (ELABORA)


class EmpresaPatch(Modelo):
    razon_social: str | None = None
    rfc: str | None = None
    tipo_sociedad_id: int | None = None
    regimen_clave: str | None = None
    tiene_trabajadores: bool | None = None
    registro_patronal: str | None = None
    acceso_cliente: bool | None = None
    activa: bool | None = None


class AsignacionesIn(Modelo):
    elabora: list[int] = []
    revisa: list[int] = []
    autoriza: list[int] = []


class ClientesIn(Modelo):
    usuarios: list[int] = []


class ParametroAnualIn(Modelo):
    coeficiente_utilidad: Decimal | None = None
    tasa_isr: Decimal = Decimal("0.30")


class PerdidaIn(Modelo):
    ejercicio_origen: int
    monto: Decimal
    amortizado_previo: Decimal = Decimal("0")


class SaldoFiscalIn(Modelo):
    ejercicio: int
    tipo: Literal["CUFIN", "CUCA"]
    saldo_inicial: Decimal
    periodo_actualizacion: date


class ActivoIn(Modelo):
    codigo_cuenta: str = Field(pattern=r"^12\d{2}$")
    descripcion: str
    moi: Decimal
    fecha_adquisicion: date
    tasa_contable: Decimal
    tasa_fiscal: Decimal


class CuentaIn(Modelo):
    clave16: str = Field(pattern=r"^\d{16}$")
    descripcion: str = Field(min_length=2, max_length=150)


class ConceptoIn(Modelo):
    descripcion: str = Field(min_length=2, max_length=150)


class TextoIn(Modelo):
    texto: str = Field(min_length=3, max_length=2000)


class DatosIn(Modelo):
    datos: dict[str, str | None]


class EstadosIn(Modelo):
    origen: Literal["CLIENTE", "COPIA", "SUPERVISOR"]
    formato_id: int | None = None
    alcance: Literal["MENSUAL", "PERIODO"] = "MENSUAL"
    desde: int | None = Field(default=None, ge=1, le=12)
    hasta: int | None = Field(default=None, ge=1, le=12)


class FormatoIn(Modelo):
    nombre: str = Field(min_length=3, max_length=120)
    origen: Literal["CLIENTE", "SUPERVISOR"]
    empresa_id: int | None = None
    color: Literal["AZUL", "VERDE", "GRIS", "VINO"] = "AZUL"
    detalle: Literal["GRUPO", "CUENTA", "SUBCUENTA"] = "CUENTA"
    firmas: bool = True
    leyenda: str = "CIFRAS EXPRESADAS EN PESOS MEXICANOS"


class FormatoPatch(Modelo):
    nombre: str | None = None
    color: Literal["AZUL", "VERDE", "GRIS", "VINO"] | None = None
    detalle: Literal["GRUPO", "CUENTA", "SUBCUENTA"] | None = None
    firmas: bool | None = None
    leyenda: str | None = None


class InpcIn(Modelo):
    valor: Decimal = Field(gt=0)


class SincronizarIn(Modelo):
    desde: date | None = None
    hasta: date | None = None


class ParametrosIn(Modelo):
    tolerancia: Decimal = Field(ge=0, le=100000, max_digits=8, decimal_places=2)


class MatrizIn(Modelo):
    asignaciones: dict[str, list[str]]


class PushIn(Modelo):
    endpoint: str
    keys: dict[str, str]
