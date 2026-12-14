from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.errores import ErrorNegocio
from app.core.seguridad import verificar_empresa
from app.modelos import Periodo, Usuario

XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
PDF = "application/pdf"
CSV = "text/csv; charset=utf-8"
ZIP = "application/zip"


def obtener(db: Session, modelo, ident, nombre: str):
    obj = db.get(modelo, ident)
    if obj is None:
        raise ErrorNegocio(404, f"{nombre} NO ENCONTRADO")
    return obj


def periodo_de(db: Session, u: Usuario, periodo_id: int) -> Periodo:
    p = obtener(db, Periodo, periodo_id, "PERIODO")
    verificar_empresa(db, u, p.empresa_id)
    return p


def adjunto(contenido: bytes, nombre: str, tipo: str, en_linea: bool = False) -> Response:
    disp = "inline" if en_linea else "attachment"
    return Response(contenido, media_type=tipo, headers={"Content-Disposition": f'{disp}; filename="{nombre}"', "Access-Control-Expose-Headers": "Content-Disposition"})
