from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


class ErrorNegocio(Exception):
    """Errores esperados del flujo. Se responden como application/problem+json."""

    def __init__(self, status: int, titulo: str, detalle: str = "", extra: dict | None = None):
        self.status, self.titulo, self.detalle, self.extra = status, titulo, detalle, extra or {}
        super().__init__(titulo)


def conflicto(titulo: str, detalle: str = "", **extra) -> ErrorNegocio:
    return ErrorNegocio(409, titulo, detalle, extra)


def no_encontrado(que: str) -> ErrorNegocio:
    return ErrorNegocio(404, f"{que} NO ENCONTRADO")


def prohibido(detalle: str = "SU ROL NO TIENE PERMISO PARA ESTA ACCIÓN") -> ErrorNegocio:
    return ErrorNegocio(403, "ACCESO DENEGADO", detalle)


def _problema(status: int, titulo: str, detalle: str = "", **extra) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={"type": "about:blank", "title": titulo, "status": status, "detail": detalle, **extra},
        media_type="application/problem+json",
    )


def registrar_manejadores(app: FastAPI) -> None:
    @app.exception_handler(ErrorNegocio)
    async def _negocio(_: Request, e: ErrorNegocio):
        return _problema(e.status, e.titulo, e.detalle, **e.extra)

    @app.exception_handler(RequestValidationError)
    async def _validacion(_: Request, e: RequestValidationError):
        errores = [{"campo": ".".join(str(x) for x in err["loc"][1:]), "mensaje": err["msg"]} for err in e.errors()]
        return _problema(422, "DATOS INVÁLIDOS", "REVISE LOS CAMPOS INDICADOS", errores=errores)

    @app.exception_handler(ValueError)
    async def _valor(_: Request, e: ValueError):
        return _problema(409, "NO SE PUEDE COMPLETAR LA OPERACIÓN", str(e).upper())
