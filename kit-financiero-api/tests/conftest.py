"""Las pruebas usan la base kit_financiero_test (misma URL de .env con otro nombre de base)."""

import os
import re
import tempfile
from pathlib import Path

import pytest

_env = Path(__file__).resolve().parents[1] / ".env"
_url = os.environ.get("TEST_DATABASE_URL")
if not _url and _env.exists():
    for linea in _env.read_text(encoding="utf-8-sig").splitlines():
        if linea.startswith("DATABASE_URL="):
            _url = re.sub(r"/kit_financiero$", "/kit_financiero_test", linea.split("=", 1)[1].strip())
os.environ["DATABASE_URL"] = _url or "sqlite:///./pruebas.db"
os.environ["ENTORNO"] = "pruebas"
os.environ["PROGRAMADOR_ACTIVO"] = "false"
os.environ["BANXICO_TOKEN"] = ""
os.environ["ALMACENAMIENTO_DIR"] = tempfile.mkdtemp(prefix="kitfin_")


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app import semilla
    from app.core import db as dbmod
    from app.main import app

    semilla.reiniciar()
    with dbmod.SessionLocal() as s:
        semilla.sembrar(s)
    with TestClient(app) as c:
        yield c


def login(client, usuario, password="KIT2026"):
    r = client.post("/api/v1/auth/login", json={"usuario": usuario, "password": password})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['accessToken']}"}
