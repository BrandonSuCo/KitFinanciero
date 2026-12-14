"""Flujo completo por rol a través de la API REST (contra PostgreSQL de pruebas)."""

from datetime import date
from decimal import Decimal

import httpx

from app.contable.catalogo import clave16
from tests.conftest import login

API = "/api/v1"


def _empresa(client, h, rfc):
    return next(e for e in client.get(f"{API}/empresas", headers=h).json() if e["rfc"] == rfc)


def _esperar(client, h, trabajo):
    t = client.get(f"{API}/trabajos/{trabajo['id']}", headers=h).json()
    assert t["estado"] == "LISTO", t
    return t


def test_login_y_permisos(client):
    assert client.post(f"{API}/auth/login", json={"usuario": "CONTADOR", "password": "MAL"}).status_code == 401
    r = client.post(f"{API}/auth/login", json={"usuario": "CONTADOR2", "password": "KIT2026"})
    assert r.status_code == 403 and "SIN ACCESO" in r.json()["title"]  # válido en personal, sin alta en el sistema
    h = login(client, "CONTADOR")
    me = client.get(f"{API}/auth/me", headers=h).json()
    assert me["rol"] == "CONTADOR" and "capturar" in me["permisos"] and "publicar" not in me["permisos"]
    hc = login(client, "cliente@ejemplo.com")
    assert client.get(f"{API}/empresas", headers=hc).status_code == 403
    assert client.get(f"{API}/health").json()["bd"] == "postgresql"
    # refresh con cookie httpOnly
    assert client.post(f"{API}/auth/refresh").status_code == 200


def test_flujo_completo_tech_solutions(client):
    hc, ha, hs = login(client, "CONTADOR"), login(client, "ASESOR"), login(client, "SOCIO")
    pend = client.get(f"{API}/pendientes", headers=hc).json()
    assert any(p["titulo"] == "CARGAR Y VALIDAR BALANZA" and "TECH" in p["empresa"] for p in pend)
    e = _empresa(client, hc, "TSO120304AB1")
    pid = e["periodoActual"]["id"]

    # M1: archivo con incidencias
    b = client.post(f"{API}/periodos/{pid}/balanzas/ejemplo", headers=hc).json()
    v = b["validacion"]
    assert v["bloqueante"] and len(v["v0"]) == 1 and len(v["v1"]) == 1 and len(v["v3"]["errores"]) == 1 and len(v["v3"]["tolerados"]) == 1
    assert client.post(f"{API}/balanzas/{b['id']}/guardar", headers=hc).status_code == 409
    santander = clave16("1102", 3)
    assert client.post(f"{API}/empresas/{e['id']}/catalogo/cuentas", headers=hc, json={"clave16": santander, "descripcion": "SANTANDER CTA. 8910"}).status_code == 201
    v = client.post(f"{API}/balanzas/{b['id']}/revalidar", headers=hc).json()["validacion"]
    assert not v["v1"]
    b = client.post(f"{API}/periodos/{pid}/balanzas/ejemplo", headers=hc).json()  # corregida
    assert not b["validacion"]["bloqueante"] and b["version"] == 2
    assert client.post(f"{API}/balanzas/{b['id']}/guardar", headers=hc).json()["estado"] == "GUARDADA"

    # reglas del catálogo
    assert client.delete(f"{API}/empresas/{e['id']}/catalogo/cuentas/{santander}", headers=hc).status_code == 409
    # todos los conceptos son editables (rubros, grupos, cuentas y subcuentas de cualquier rubro)
    assert client.patch(f"{API}/empresas/{e['id']}/catalogo/cuentas/{clave16('4101')}", headers=hc, json={"descripcion": "VENTAS NACIONALES"}).json()["nombre"] == "VENTAS NACIONALES"
    assert client.patch(f"{API}/empresas/{e['id']}/catalogo/cuentas/{clave16('4000')}", headers=hc, json={"descripcion": "INGRESOS"}).json()["nombre"] == "INGRESOS"
    original = next(c["nombre"] for c in client.get(f"{API}/catalogos/cuentas", headers=hc).json() if c["clave"] == clave16("1101"))
    assert client.patch(f"{API}/catalogos/cuentas/{clave16('1101')}", headers=hc, json={"descripcion": "caja general"}).json()["nombre"] == "CAJA GENERAL"
    client.patch(f"{API}/catalogos/cuentas/{clave16('1101')}", headers=hc, json={"descripcion": original})
    assert client.patch(f"{API}/empresas/{e['id']}/catalogo/cuentas/{clave16('1102', 1)}", headers=hc, json={"descripcion": "bbva cuenta 0123"}).json()["nombre"] == "BBVA CUENTA 0123"

    # M2
    req = client.get(f"{API}/periodos/{pid}/datos-requeridos", headers=hc).json()
    faltan = {r["key"]: r for r in req["requeridos"] if not r["automatico"]}
    assert set(faltan) == {"coeficiente", "sua"} and not req["completos"]
    assert client.post(f"{API}/periodos/{pid}/papeles", headers=hc).status_code == 409  # sin plantilla
    client.post(f"{API}/periodos/{pid}/plantilla", headers=hc)
    req = client.put(f"{API}/periodos/{pid}/datos-adicionales", headers=hc, json={"datos": {"coeficiente": "0.1850", "sua": faltan["sua"]["ejemplo"]}}).json()
    assert req["completos"]
    t = client.post(f"{API}/periodos/{pid}/papeles", headers=hc)
    assert t.status_code == 202
    papel_id = _esperar(client, hc, t.json())["resultado"]["papelId"]
    papel = client.get(f"{API}/papeles/{papel_id}", headers=hc).json()["resultado"]
    assert len(papel["isr"]) == 10 and papel["imss"]["dif"] == 1.8
    assert client.get(f"{API}/papeles/{papel_id}/descarga", headers=hc).headers["content-type"].startswith("application/vnd.openxml")

    # Revisión
    assert client.post(f"{API}/periodos/{pid}/estados-financieros", headers=ha, json={"origen": "SUPERVISOR", "formatoId": 1}).status_code == 409  # bloqueado
    assert client.post(f"{API}/periodos/{pid}/aprobar", headers=hc).status_code == 403
    assert client.post(f"{API}/periodos/{pid}/enviar-revision", headers=hc).json()["estado"] == "EN_REVISION"
    assert client.post(f"{API}/periodos/{pid}/aprobar", headers=ha).json()["estado"] == "APROBADO"

    # M3
    formatos = client.get(f"{API}/formatos-ef?origen=SUPERVISOR", headers=ha).json()
    t = client.post(f"{API}/periodos/{pid}/estados-financieros", headers=ha, json={"origen": "SUPERVISOR", "formatoId": formatos[1]["id"], "alcance": "MENSUAL"})
    ids = _esperar(client, ha, t.json())["resultado"]["estados"]
    bg = client.get(f"{API}/estados-financieros/{ids['BG']}", headers=ha).json()["contenido"]
    assert bg["cuadra"] and bg["columnas"] == ["SEPTIEMBRE", "OCTUBRE", "VARIACIÓN"]
    assert client.get(f"{API}/estados-financieros/{ids['EFE']}", headers=ha).json()["contenido"]["cuadra"]
    pdf = client.get(f"{API}/estados-financieros/{ids['ER']}/descarga?formato=pdf", headers=ha)
    assert pdf.headers["content-type"] == "application/pdf" and pdf.content[:4] == b"%PDF"
    t = client.post(f"{API}/periodos/{pid}/estados-financieros", headers=ha, json={"origen": "COPIA", "formatoId": next(f["id"] for f in client.get(f"{API}/formatos-ef?origen=CLIENTE", headers=ha).json()), "alcance": "PERIODO", "desde": 1, "hasta": 10})
    _esperar(client, ha, t.json())

    # M4 y publicación
    chk = client.post(f"{API}/periodos/{pid}/checklist", headers=hc).json()
    assert chk["ok"] and chk["difMaxima"] == 0
    assert client.get(f"{API}/periodos/{pid}/resumen-ejecutivo/previa", headers=hs).json()["kpis"]["ventasMes"] > 0
    assert client.post(f"{API}/periodos/{pid}/publicar", headers=ha).status_code == 403
    t = client.post(f"{API}/periodos/{pid}/publicar", headers=hs)
    assert len(_esperar(client, hs, t.json())["resultado"]["cedulas"]) == 6
    assert client.get(f"{API}/periodos/{pid}", headers=hs).json()["estado"] == "PUBLICADO"

    # Cliente
    hcli = login(client, "cliente@ejemplo.com")
    ced = client.get(f"{API}/cedulas?empresaId={e['id']}&mes=10", headers=hcli).json()
    assert len(ced) == 6 and ced[0]["tipo"] == "RESUMEN"
    d = client.get(f"{API}/cedulas/{ced[0]['id']}/descarga", headers=hcli)
    assert d.content[:4] == b"%PDF"
    assert client.get(f"{API}/periodos/{pid}/cedulas/paquete", headers=hcli).headers["content-type"] == "application/zip"
    hist = client.get(f"{API}/cedulas?empresaId={e['id']}&mes=3", headers=hcli).json()
    assert client.get(f"{API}/cedulas/{hist[1]['id']}/descarga?formato=pdf", headers=hcli).content[:4] == b"%PDF"  # PDF histórico generado al vuelo
    noti = client.get(f"{API}/notificaciones", headers=hcli).json()
    assert noti["noLeidas"] >= 1

    # Siguiente periodo
    nuevo = client.post(f"{API}/empresas/{e['id']}/periodos", headers=hc).json()
    assert nuevo["mes"] == 11 and nuevo["estado"] == "CAPTURA"


def test_discrepancia_servicios_norte(client):
    hc, ha = login(client, "CONTADOR"), login(client, "ASESOR")
    e = _empresa(client, ha, "SGN050607EF3")
    pid = e["periodoActual"]["id"]
    client.post(f"{API}/periodos/{pid}/aprobar", headers=ha)
    f = client.get(f"{API}/formatos-ef?origen=SUPERVISOR", headers=ha).json()[0]
    _esperar(client, ha, client.post(f"{API}/periodos/{pid}/estados-financieros", headers=ha, json={"origen": "SUPERVISOR", "formatoId": f["id"]}).json())
    chk = client.post(f"{API}/periodos/{pid}/checklist", headers=ha).json()
    assert not chk["ok"] and chk["difMaxima"] == 1250
    assert client.post(f"{API}/periodos/{pid}/publicar", headers=login(client, "SOCIO")).status_code == 409
    r = client.post(f"{API}/periodos/{pid}/detener-emision", headers=ha, json={"texto": "Diferencia en resultado contable"}).json()
    assert r["estado"] == "CAPTURA" and r["m2"]["requiereRecalculo"]
    papel_id = _esperar(client, hc, client.post(f"{API}/periodos/{pid}/papeles", headers=hc).json())["resultado"]["papelId"]
    assert client.get(f"{API}/papeles/{papel_id}", headers=hc).json()["resultado"]["cierre"]["ajusteManual"] == 0
    assert client.post(f"{API}/periodos/{pid}/enviar-revision", headers=hc).json()["estado"] == "EN_REVISION"


def test_carga_csv_real_y_errores(client):
    hc = login(client, "CONTADOR")
    hsa = login(client, "SUPERADMIN")
    nueva = client.post(f"{API}/empresas", headers=hsa, json={"razonSocial": "Constructora Prueba", "rfc": "CPR200101AB1", "tipoSociedadId": 1, "anio": 2026, "mes": 1}).json()
    client.put(f"{API}/empresas/{nueva['id']}/asignaciones", headers=hsa, json={"elabora": [4], "revisa": [3], "autoriza": [2]})
    pid = nueva["periodoActualId"]
    malo = "CLAVE,DESCRIPCION,SALDO INICIAL,CARGOS,ABONOS,SALDO FINAL\n12345,X,1,1,1,1\n0101,Y,1,abc,1,1\n"
    r = client.post(f"{API}/periodos/{pid}/balanzas", headers=hc, files={"archivo": ("b.csv", malo.encode(), "text/csv")})
    assert r.status_code == 422 and r.json()["errores"]
    csv = (
        "Cuenta;Nombre;Saldo inicial;Debe;Haber;Saldo final\n"
        "1101;CAJA;1,000.00;500.00;200.00;1,300.00\n"
        "1000-1100-1102-0001;BBVA;5000;0;0;5000\n"
        "2102;PROVEEDORES;3000;0;0;3000\n"
        "3101;CAPITAL SOCIAL;3000;300;-;2700\n"
        "4101;VENTAS;0;0;600;600\n"
    )
    r = client.post(f"{API}/periodos/{pid}/balanzas", headers=hc, files={"archivo": ("balanza.csv", csv.encode("utf-8"), "text/csv")})
    assert r.status_code == 201, r.text
    v = r.json()["validacion"]
    assert not v["v0"] and not v["v1"] and not v["v3"]["errores"] and v["v4"]["sinAnterior"]
    assert v["sumas"]["dif"] == 0
    assert client.get(f"{API}/empresas/{nueva['id']}/plantilla-balanza", headers=hc).status_code == 200


def test_indicadores_y_banxico(client):
    h = login(client, "SUPERADMIN")
    f = client.get(f"{API}/indicadores/factor-actualizacion?reciente=2026-10&antiguo=2025-12", headers=h).json()
    assert Decimal(str(f["factor"])) >= 1
    r = client.post(f"{API}/indicadores/INPC/sincronizar", headers=h).json()
    assert r["estado"] == "ERROR" and "TOKEN" in r["mensaje"]
    assert client.put(f"{API}/indicadores/INPC/2026/11", headers=h, json={"valor": "141.1"}).json()["fuente"] == "MANUAL"
    assert client.get(f"{API}/indicadores/INPC/estado", headers=h).json()["ultimoPeriodo"] == "2026-11"
    assert client.put(f"{API}/indicadores/INPC/2026/11", headers=login(client, "CONTADOR"), json={"valor": "1"}).status_code == 403


def test_cliente_banxico_parseo(monkeypatch):
    from app.core.config import settings
    from app.integraciones import banxico

    monkeypatch.setattr(settings, "banxico_token", "token-prueba")

    def responder(req: httpx.Request):
        assert req.headers["Bmx-Token"] == "token-prueba" and "/series/SP1/datos/2026-01-01/2026-03-31" in str(req.url)
        return httpx.Response(200, json={"bmx": {"series": [{"idSerie": "SP1", "datos": [
            {"fecha": "01/01/2026", "dato": "139.567"}, {"fecha": "01/02/2026", "dato": "N/E"}, {"fecha": "01/03/2026", "dato": "140,012.5"}]}]}})

    datos = banxico.obtener_serie("SP1", date(2026, 1, 1), date(2026, 3, 31), httpx.Client(transport=httpx.MockTransport(responder)))
    assert datos == [(date(2026, 1, 1), Decimal("139.567")), (date(2026, 3, 1), Decimal("140012.5"))]


def test_ajustes_configuracion_y_exportaciones(client):
    import io

    from openpyxl import load_workbook

    hsa = login(client, "SUPERADMIN")
    m = client.get(f"{API}/roles/matriz", headers=hsa).json()
    por = {p["clave"]: p for p in m["permisos"]}
    assert "SA" in por["gestionarEmpresas"]["bloqueados"] and "CLIENTE" in por["capturar"]["bloqueados"]
    # Quitar un permiso protegido al SA no surte efecto
    sin_param = [k for k, p in por.items() if "SA" in p["roles"] and k != "parametros"]
    r = client.put(f"{API}/roles/matriz", headers=hsa, json={"asignaciones": {"SA": sin_param}}).json()
    assert "SA" in next(p for p in r["permisos"] if p["clave"] == "parametros")["roles"]
    # El cliente no puede recibir permisos internos
    assert client.put(f"{API}/roles/matriz", headers=hsa, json={"asignaciones": {"CLIENTE": ["cedulas", "capturar"]}}).status_code == 409
    # Quitar "nuevoPeriodo" al CONTADOR aplica de inmediato
    cont = [k for k, p in por.items() if "CONTADOR" in p["roles"]]
    client.put(f"{API}/roles/matriz", headers=hsa, json={"asignaciones": {"CONTADOR": [x for x in cont if x != "nuevoPeriodo"]}})
    hc = login(client, "CONTADOR")
    e4 = _empresa(client, hc, "CBA150910GH4")
    assert client.post(f"{API}/empresas/{e4['id']}/periodos", headers=hc).status_code == 403
    client.put(f"{API}/roles/matriz", headers=hsa, json={"asignaciones": {"CONTADOR": cont}})

    # Tolerancia en MXN con 2 decimales
    assert client.put(f"{API}/parametros", headers=hsa, json={"tolerancia": "5.555"}).status_code == 422
    assert client.put(f"{API}/parametros", headers=hsa, json={"tolerancia": "-1"}).status_code == 422
    assert client.put(f"{API}/parametros", headers=hsa, json={"tolerancia": "7.50"}).json() == {"tolerancia": 7.5, "moneda": "MXN"}
    client.put(f"{API}/parametros", headers=hsa, json={"tolerancia": "5.00"})

    # Alta de empresa con responsable
    contador = client.get(f"{API}/usuarios?rol=CONTADOR", headers=hsa).json()[0]
    cliente = client.get(f"{API}/usuarios?rol=CLIENTE", headers=hsa).json()[0]
    base = {"razonSocial": "Nueva Asignada", "tipoSociedadId": 1, "anio": 2026, "mes": 10}
    assert client.post(f"{API}/empresas", headers=hsa, json={**base, "rfc": "NVB210101AB1", "asignadoA": cliente["id"]}).status_code == 422
    nueva = client.post(f"{API}/empresas", headers=hsa, json={**base, "rfc": "NVA210101AB1", "asignadoA": contador["id"]}).json()
    asig = client.get(f"{API}/empresas/{nueva['id']}/asignaciones", headers=hsa).json()
    assert asig["elabora"][0]["usuarioId"] == contador["id"] and asig["revisa"] and asig["autoriza"]
    assert any(e["id"] == nueva["id"] for e in client.get(f"{API}/empresas", headers=hc).json())

    # Exportaciones
    xlsx = client.get(f"{API}/catalogos/cuentas/exportar", headers=hsa)
    assert xlsx.content[:2] == b"PK" and "tblCatalogo" in load_workbook(io.BytesIO(xlsx.content)).active.tables
    assert "UTILIZADA" in client.get(f"{API}/empresas/{nueva['id']}/catalogo/exportar?formato=csv", headers=hsa).text
    assert client.get(f"{API}/cedulas/exportar?empresaId={e4['id']}", headers=hsa).content[:2] == b"PK"
    alfa = _empresa(client, hsa, "IAL980102CD2")
    papel_id = client.get(f"{API}/empresas/{alfa['id']}", headers=hsa).json()["periodoActual"]["m2"]["papelId"]
    px = client.get(f"{API}/papeles/{papel_id}/descarga?formato=xlsx", headers=hsa).content
    wb = load_workbook(io.BytesIO(px))
    assert "tblISR" in wb["ISR"].tables and "kf_Empresa" in wb.defined_names
    assert client.get(f"{API}/papeles/{papel_id}/descarga?formato=pdf", headers=hsa).content[:4] == b"%PDF"
    assert "PAGOS PROVISIONALES DE ISR" in client.get(f"{API}/papeles/{papel_id}/descarga?formato=csv", headers=hsa).text
    bg = client.get(f"{API}/empresas/{e4['id']}", headers=hsa).json()["periodoActual"]["m3"]["estados"]["BG"]
    assert "TOTAL ACTIVO" in client.get(f"{API}/estados-financieros/{bg}/descarga?formato=csv", headers=hsa).text


def test_reiniciar_demostracion(client):
    """Va al final: deja la base como recién sembrada para quien corra después."""
    hc = login(client, "CONTADOR")
    e1 = _empresa(client, hc, "TSO120304AB1")
    pid = client.get(f"{API}/empresas/{e1['id']}", headers=hc).json()["periodoActual"]["id"]
    client.post(f"{API}/periodos/{pid}/balanzas/ejemplo", headers=hc)
    assert client.get(f"{API}/periodos/{pid}", headers=hc).json()["m1"]["cargaId"]

    assert client.post(f"{API}/demo/reiniciar", headers=login(client, "cliente@ejemplo.com")).status_code == 403
    r = client.post(f"{API}/demo/reiniciar", headers=hc)
    assert r.status_code == 200, r.text
    assert r.json()["mensaje"] == "DEMOSTRACIÓN REINICIADA"

    hsa = login(client, "SUPERADMIN")
    empresas = client.get(f"{API}/empresas", headers=hsa).json()
    assert sorted(e["periodoActual"]["estado"] for e in empresas) == ["APROBADO", "CAPTURA", "EN_REVISION", "PUBLICADO"]
    e1 = _empresa(client, hsa, "TSO120304AB1")
    assert client.get(f"{API}/periodos/{e1['periodoActual']['id']}", headers=hsa).json()["m1"]["cargaId"] is None
    bit = client.get(f"{API}/bitacora?limite=5", headers=hsa).json()["registros"]
    assert any(b["accion"] == "DEMOSTRACIÓN REINICIADA" and b["usuario"] == "CARMEN MUÑOZ" for b in bit)
