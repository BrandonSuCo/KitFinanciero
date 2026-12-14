"""Almacenamiento de archivos (local). En producción puede sustituirse por S3/MinIO con la misma interfaz."""

import hashlib
from pathlib import Path

from app.core.config import settings


def _raiz() -> Path:
    p = Path(settings.almacenamiento_dir).resolve()
    p.mkdir(parents=True, exist_ok=True)
    return p


def guardar(ruta_relativa: str, contenido: bytes) -> tuple[str, str]:
    """Guarda y regresa (ruta_relativa, sha256)."""
    destino = (_raiz() / ruta_relativa).resolve()
    if _raiz() not in destino.parents:
        raise ValueError("Ruta de almacenamiento inválida")
    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_bytes(contenido)
    return ruta_relativa, hashlib.sha256(contenido).hexdigest()


def leer(ruta_relativa: str) -> bytes:
    destino = (_raiz() / ruta_relativa).resolve()
    if _raiz() not in destino.parents or not destino.exists():
        raise FileNotFoundError(ruta_relativa)
    return destino.read_bytes()
