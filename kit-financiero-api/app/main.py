import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.core import db as dbmod
from app.core.config import settings
from app.core.errores import registrar_manejadores
from app.routers import admin, auth, catalogos, cedulas, demo, empresas, indicadores, notificaciones, proceso
from app.tareas import iniciar_programador

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
VERSION = "1.0.0"


@asynccontextmanager
async def lifespan(_: FastAPI):
    programador = iniciar_programador() if settings.entorno != "pruebas" else None
    yield
    if programador:
        programador.shutdown(wait=False)


app = FastAPI(
    title=settings.app_nombre,
    version=VERSION,
    description="API REST del Sistema Kit Financiero 2026: balanza (M1), papeles de trabajo (M2), estados financieros (M3), checklist y publicación (M4), cédulas para el cliente e INPC de Banxico.",
    lifespan=lifespan,
    docs_url="/api/docs",
    redoc_url="/api/redoc",
    openapi_url="/api/openapi.json",
)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origenes, allow_credentials=True, allow_methods=["*"], allow_headers=["*"], expose_headers=["Content-Disposition"])
registrar_manejadores(app)

api = APIRouter(prefix="/api/v1")
for r in (auth, admin, catalogos, empresas, proceso, cedulas, indicadores, notificaciones, demo):
    api.include_router(r.router)


@api.get("/health", tags=["Sistema"])
def health():
    with dbmod.engine.connect() as c:
        c.execute(text("SELECT 1"))
    return {"estado": "OK", "bd": dbmod.engine.dialect.name, "version": VERSION}


@api.get("/version", tags=["Sistema"])
def version():
    return {"version": VERSION, "entorno": settings.entorno, "demo": settings.demo, "personal": settings.personal_proveedor}


app.include_router(api)
