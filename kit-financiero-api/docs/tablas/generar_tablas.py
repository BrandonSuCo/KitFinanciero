# -*- coding: utf-8 -*-
"""Genera imágenes estilo tabla de Word (COLUMNA | TIPO | NULO | NOTA) del modelo v2
y un mapa de relaciones. Uso: python tablas_png.py <carpeta_salida>"""
import os
import re
import sys

from PIL import Image, ImageDraw, ImageFont

S = 2  # escala (imágenes nítidas)
FD = "C:/Windows/Fonts/"
_cache = {}


def F(size, bold=False):
    k = (size, bold)
    if k not in _cache:
        _cache[k] = ImageFont.truetype(FD + ("calibrib.ttf" if bold else "calibri.ttf"), int(size * S))
    return _cache[k]


NEGRO = (0, 0, 0)
GRIS = (110, 110, 110)
BLANCO = (255, 255, 255)


def hexc(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# ----------------------------------------------------------------------------- texto
def parse(text, bold=False):
    """'**negritas**' -> fichas [palabra, negrita, espacio_antes]"""
    toks, espacio = [], False
    for p in re.split(r"(\*\*.+?\*\*)", text):
        if not p:
            continue
        b = bold
        if p.startswith("**") and p.endswith("**") and len(p) > 4:
            p, b = p[2:-2], True
        for i, w in enumerate(p.split(" ")):
            if i > 0:
                espacio = True
            if w == "":
                continue
            toks.append((w, b, espacio))
            espacio = False
    return toks


def acomodar(toks, size, ancho):
    lineas, x = [[]], 0
    for w, b, sp in toks:
        f = F(size, b)
        ww = f.getlength(w)
        spw = f.getlength(" ") if sp else 0
        if lineas[-1] and x + spw + ww > ancho:
            lineas.append([])
            x, spw = 0, 0
        lineas[-1].append((x + spw, w, b))
        x += spw + ww
    return lineas


def alto_linea(size):
    return int(size * S * 1.22)


def dibujar_lineas(d, lineas, size, x0, y0, color=NEGRO):
    lh = alto_linea(size)
    asc = int(size * S * 0.86)
    for i, ln in enumerate(lineas):
        for x, w, b in ln:
            d.text((x0 + x, y0 + i * lh + asc), w, font=F(size, b), fill=color, anchor="ls")


# ----------------------------------------------------------------------------- tabla Word
def tabla(archivo, nombre, descripcion, encabezados, anchos, filas, reglas=None,
          relleno_titulo="#D9E2F3"):
    T, TT, TR = 17, 19, 15          # tamaños: celdas, título, reglas
    px, py = 9 * S, 7 * S            # relleno de celda
    M = 22 * S                       # margen exterior
    W = [a * S for a in anchos]
    ancho = sum(W)

    # bloques (fila combinada o fila de 4 celdas)
    bloques = []
    tit = acomodar(parse(f"**{nombre}**  —  {descripcion}"), TT, ancho - 2 * px)
    bloques.append(("comb", tit, TT, relleno_titulo))
    bloques.append(("fila", [acomodar(parse(h, True), T, w - 2 * px) for h, w in zip(encabezados, W)], T, "#F2F2F2"))
    for f in filas:
        bloques.append(("fila", [acomodar(parse(c), T, w - 2 * px) for c, w in zip(f, W)], T, None))
    if reglas:
        bloques.append(("comb", acomodar(parse(reglas), TR, ancho - 2 * px), TR, None))

    def alto(b):
        tipo, cont, size, _ = b
        n = len(cont) if tipo == "comb" else max(len(c) for c in cont)
        return n * alto_linea(size) + 2 * py

    altos = [alto(b) for b in bloques]
    pie = 26 * S
    img = Image.new("RGB", (ancho + 2 * M, sum(altos) + 2 * M + pie), BLANCO)
    d = ImageDraw.Draw(img)
    lw = max(1, S)

    y = M
    for b, h in zip(bloques, altos):
        tipo, cont, size, rel = b
        if rel:
            d.rectangle([M, y, M + ancho, y + h], fill=hexc(rel))
        if tipo == "comb":
            yy = y + (h - len(cont) * alto_linea(size)) // 2
            dibujar_lineas(d, cont, size, M + px, yy)
        else:
            x = M
            for c, w in zip(cont, W):
                yy = y + (h - len(c) * alto_linea(size)) // 2
                dibujar_lineas(d, c, size, x + px, yy)
                x += w
            x = M
            for w in W[:-1]:
                x += w
                d.line([x, y, x, y + h], fill=NEGRO, width=lw)
        d.line([M, y, M + ancho, y], fill=NEGRO, width=lw)
        y += h
    d.line([M, y, M + ancho, y], fill=NEGRO, width=lw)
    d.line([M, M, M, y], fill=NEGRO, width=lw)
    d.line([M + ancho, M, M + ancho, y], fill=NEGRO, width=lw)

    d.text((M + ancho, y + 18 * S), "Kit Financiero 2026 · Modelo de datos v2 · PostgreSQL 17",
           font=F(13), fill=GRIS, anchor="rs")
    img.save(archivo, dpi=(192, 192))
    print("ok", archivo, img.size)


ANCHOS = [205, 195, 62, 538]
ENC = ["COLUMNA", "TIPO", "NULO", "NOTA"]
ANCHOS_V = [190, 150, 200, 460]
ENC_V = ["COLUMNA", "TIPO", "ORIGEN", "NOTA"]


def tablas(out):
    tabla(os.path.join(out, "01_empresa.png"), "cartera.empresa", "Empresas cliente del despacho", ENC, ANCHOS, [
        ["id", "bigint", "NO", "**PK** · identidad autoincremental"],
        ["rfc", "rfc_mx (varchar 13)", "NO", "Único. 12 posiciones persona moral / 13 persona física"],
        ["razon_social", "varchar(200)", "NO", "Nombre o razón social"],
        ["tipo_sociedad_id", "smallint", "NO", "**FK →** catalogo.tipo_sociedad (S.A. de C.V., S. de R.L., S.C., persona física…)"],
        ["persona", "varchar(6)", "NO", "MORAL / FISICA. Viene del tipo de sociedad (FK compuesta) y valida el RFC"],
        ["regimen_clave", "char(3)", "SÍ", "**FK →** catalogo.regimen_fiscal (c_RegimenFiscal del SAT)"],
        ["tiene_trabajadores", "boolean", "NO", "Default false. Activa la cédula del IMSS"],
        ["registro_patronal", "varchar(11)", "SÍ", "Solo si tiene trabajadores (11 caracteres)"],
        ["acceso_cliente", "boolean", "NO", "Default false. Habilita el portal de cédulas del cliente"],
        ["activa", "boolean", "NO", "Default true"],
        ["ejercicio_inicio", "ejercicio_num", "NO", "Primer ejercicio que se trabaja en el sistema (2000–2100)"],
        ["mes_inicio", "mes_num", "NO", "Primer mes que se trabaja (1–12)"],
        ["creada_por", "bigint", "SÍ", "**FK →** acceso.usuario"],
        ["creada_en", "timestamptz", "NO", "Default now()"],
        ["actualizado_en", "timestamptz", "NO", "Default now()"],
    ], reglas="**Reglas:** no se borra, se desactiva (activa = false). La longitud del RFC se valida contra "
              "persona. De aquí cuelgan asignaciones, formatos, catálogo propio y periodos (empresa_id).")

    tabla(os.path.join(out, "02_asignacion_empresa.png"), "cartera.asignacion_empresa",
          "Quién elabora, revisa y autoriza cada empresa", ENC, ANCHOS, [
        ["id", "bigint", "NO", "**PK** · identidad autoincremental"],
        ["empresa_id", "bigint", "NO", "**FK →** cartera.empresa (ON DELETE CASCADE)"],
        ["usuario_id", "bigint", "NO", "**FK →** acceso.usuario (solo personal INTERNO)"],
        ["tipo_usuario", "varchar(10)", "NO", "Fijo 'INTERNO'. Parte de la FK compuesta (usuario_id, tipo)"],
        ["funcion", "varchar(10)", "NO", "**ELABORA** · **REVISA** · **AUTORIZA**"],
        ["vigente_desde", "date", "NO", "Default fecha actual"],
        ["vigente_hasta", "date", "SÍ", "NULL = vigente. Se cierra en lugar de borrar"],
        ["asignado_por", "bigint", "SÍ", "**FK →** acceso.usuario (quién hizo la asignación)"],
    ], reglas="**Reglas:** un solo ELABORA vigente por empresa y la misma persona no se repite en la misma "
              "función. Al cerrar vigente_hasta se conserva quién firmó los periodos anteriores. "
              "De aquí salen las firmas Elaboró / Revisó / Autorizó y la bandeja de pendientes.")

    tabla(os.path.join(out, "03_formato_ef.png"), "catalogo.formato_ef",
          "Formatos de estados financieros (M3)", ENC, ANCHOS, [
        ["id", "integer", "NO", "**PK** · identidad autoincremental"],
        ["nombre", "varchar(120)", "NO", "Nombre del formato"],
        ["origen", "varchar(10)", "NO", "CLIENTE (propio de una empresa) / SUPERVISOR (del despacho, para todas)"],
        ["empresa_id", "bigint", "SÍ", "**FK →** cartera.empresa. Obligatorio cuando origen = CLIENTE"],
        ["copiado_de_id", "integer", "SÍ", "**FK →** catalogo.formato_ef (opción “copiar de otro cliente”)"],
        ["color", "varchar(10)", "NO", "AZUL · VERDE · GRIS · VINO (default AZUL)"],
        ["detalle", "varchar(10)", "NO", "GRUPO · CUENTA · SUBCUENTA (default CUENTA)"],
        ["firmas", "boolean", "NO", "Default true. Imprime el bloque de firmas"],
        ["leyenda", "varchar(200)", "NO", "Default “CIFRAS EXPRESADAS EN PESOS MEXICANOS”"],
        ["activo", "boolean", "NO", "Default true"],
        ["creado_por", "bigint", "SÍ", "**FK →** acceso.usuario"],
        ["creado_en", "timestamptz", "NO", "Default now()"],
        ["actualizado_en", "timestamptz", "NO", "Default now()"],
    ], reglas="**Reglas:** origen = CLIENTE exige empresa_id; SUPERVISOR no lleva empresa. "
              "Los nombres de las firmas no se guardan aquí: salen de cartera.asignacion_empresa.")

    tabla(os.path.join(out, "04_cuenta_general.png"), "catalogo.cuenta_general",
          "Catálogo maestro de cuentas del despacho", ENC, ANCHOS, [
        ["id", "integer", "NO", "**PK** · identidad autoincremental"],
        ["clave", "clave_cuenta (varchar 16)", "NO", "Única. 16 dígitos RUBRO-GRUPO-CUENTA-SUBCUENTA, p. ej. 1000-1100-1102-0000"],
        ["nombre", "varchar(150)", "NO", "Nombre de la cuenta"],
        ["naturaleza", "char(1)", "NO", "D deudora / A acreedora"],
        ["agrupador_sat", "varchar(10)", "SÍ", "**FK →** catalogo.agrupador_sat (código agrupador, Anexo 24)"],
        ["nota", "varchar(300)", "SÍ", "Comentario libre"],
        ["activa", "boolean", "NO", "Default true"],
        ["nivel", "smallint", "NO", "Calculada: 1 RUBRO · 2 GRUPO · 3 CUENTA · 4 SUBCUENTA"],
        ["rubro", "smallint", "NO", "Calculada: primer dígito de la clave"],
        ["codigo", "char(4)", "NO", "Calculada: código de 4 dígitos de la cuenta de mayor"],
        ["clave_padre", "varchar(16)", "SÍ", "Calculada. **FK →** cuenta_general.clave (jerarquía). NULL en nivel 1"],
    ], reglas="**Reglas:** catálogo precargado (N1–N3 y subcuentas N4 por defecto). Las columnas calculadas "
              "salen de la clave y la FK de clave_padre garantiza que todo nivel tenga a su padre. "
              "Cada empresa nueva recibe una copia en cartera.cuenta_empresa.")

    tabla(os.path.join(out, "05_cuenta_empresa.png"), "cartera.cuenta_empresa",
          "Catálogo propio de cada empresa (copia del maestro + subcuentas)", ENC, ANCHOS, [
        ["id", "bigint", "NO", "**PK** · identidad autoincremental"],
        ["empresa_id", "bigint", "NO", "**FK →** cartera.empresa (ON DELETE CASCADE)"],
        ["clave", "clave_cuenta (varchar 16)", "NO", "Única por empresa. No se puede modificar"],
        ["cuenta_general_id", "integer", "SÍ", "**FK →** catalogo.cuenta_general. Obligatoria en N1–N3"],
        ["descripcion", "varchar(150)", "NO", "Lo único editable (en la app: subcuentas de activo)"],
        ["naturaleza", "char(1)", "NO", "D / A. No se puede modificar"],
        ["activa", "boolean", "NO", "Default true"],
        ["nivel · rubro · codigo", "smallint · char(4)", "NO", "Calculadas de la clave (igual que en el maestro)"],
        ["clave_padre", "varchar(16)", "SÍ", "Calculada. **FK →** (empresa_id, clave) de esta misma tabla"],
        ["creada_por", "bigint", "SÍ", "**FK →** acceso.usuario"],
        ["creada_en", "timestamptz", "NO", "Default now()"],
        ["actualizado_en", "timestamptz", "NO", "Default now()"],
    ], reglas="**Reglas:** las cuentas de mayor (N1–N3) siempre vienen del catálogo maestro; la empresa "
              "solo agrega subcuentas N4. Un disparador impide cambiar clave y naturaleza.")

    tabla(os.path.join(out, "06_v_firma_vigente.png"), "VISTA cartera.v_firma_vigente",
          "Firmas vigentes por empresa", ENC_V, ANCHOS_V, [
        ["empresa_id", "bigint", "asignacion_empresa", "Empresa a la que pertenece la firma"],
        ["funcion", "varchar(10)", "asignacion_empresa", "**ELABORA** · **REVISA** · **AUTORIZA**"],
        ["usuario_id", "bigint", "usuario.id", "Persona asignada"],
        ["nombre", "varchar(150)", "usuario", "Nombre que se imprime en la firma"],
        ["puesto", "varchar(120)", "usuario", "Puesto que va debajo del nombre"],
    ], reglas="**Filtro:** vigente_hasta IS NULL y usuario activo. Une cartera.asignacion_empresa con "
              "acceso.usuario. Es la fuente de las firmas Elaboró / Revisó / Autorizó.",
        relleno_titulo="#E2EFD9")

    tabla(os.path.join(out, "07_v_balanza.png"), "VISTA cierre.v_balanza",
          "Balanza definitiva en todos los niveles del catálogo", ENC_V, ANCHOS_V, [
        ["periodo_id", "bigint", "saldo_cuenta", "Periodo (mes) de la empresa"],
        ["empresa_id", "bigint", "cuenta_empresa", "Empresa"],
        ["cuenta_empresa_id", "bigint", "cuenta_empresa.id", "Cuenta de cualquier nivel (N1–N4)"],
        ["clave", "clave_cuenta", "cuenta_empresa", "Clave de 16 dígitos"],
        ["nivel", "smallint", "cuenta_empresa", "1 RUBRO · 2 GRUPO · 3 CUENTA · 4 SUBCUENTA"],
        ["descripcion", "varchar(150)", "cuenta_empresa", "Nombre de la cuenta en la empresa"],
        ["naturaleza", "char(1)", "cuenta_empresa", "D / A"],
        ["saldo_inicial", "dinero", "Σ saldo_cuenta", "Acumulado desde las hojas"],
        ["cargos", "dinero", "Σ saldo_cuenta", "Suma de cargos del periodo"],
        ["abonos", "dinero", "Σ saldo_cuenta", "Suma de abonos del periodo"],
        ["saldo_final", "dinero", "Σ saldo_cuenta", "Acumulado desde las hojas"],
    ], reglas="**Cálculo:** toma los saldos de las hojas (cierre.saldo_cuenta) y los acumula en sus mayores "
              "N1–N3 del catálogo de la empresa; las cuentas de naturaleza contraria restan. "
              "dinero = numeric(18,2).",
        relleno_titulo="#E2EFD9")


# ----------------------------------------------------------------------------- mapa de relaciones
COL = {"cartera": "#1F4E79", "catalogo": "#843C0C", "acceso": "#595959", "vista": "#548235"}
PKC, FKC = hexc("#BF8F00"), hexc("#2E75B6")


def linea_punteada(d, a, b, color, w, dash=7 * S, gap=5 * S):
    (x1, y1), (x2, y2) = a, b
    L = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
    if L == 0:
        return
    ux, uy = (x2 - x1) / L, (y2 - y1) / L
    t = 0
    while t < L:
        e = min(t + dash, L)
        d.line([x1 + ux * t, y1 + uy * t, x1 + ux * e, y1 + uy * e], fill=color, width=w)
        t += dash + gap


def caja(d, x, y, w, esquema, tabla_, filas, etiqueta=None, vista=False, grueso=False):
    x, y, w = x * S, y * S, w * S
    th, rh, pb = 34 * S, 25 * S, 8 * S
    h = th + len(filas) * rh + pb
    col = hexc(COL["vista" if vista else esquema])
    d.rectangle([x, y, x + w, y + h], fill=BLANCO)
    d.rectangle([x, y, x + w, y + th], fill=col)
    d.text((x + 10 * S, y + th / 2), f"{esquema}.", font=F(14), fill=(225, 225, 225), anchor="lm")
    xo = x + 10 * S + F(14).getlength(f"{esquema}.")
    d.text((xo, y + th / 2), tabla_, font=F(17, True), fill=BLANCO, anchor="lm")
    if etiqueta:
        d.text((x + w - 10 * S, y + th / 2), etiqueta, font=F(12, True), fill=(235, 235, 235), anchor="rm")
    filas_y = {}
    for i, (tag, nom, tipo) in enumerate(filas):
        cy = y + th + 4 * S + i * rh + rh / 2
        filas_y[nom] = cy / S
        if tag:
            d.text((x + 10 * S, cy), tag, font=F(13, True), fill=PKC if tag == "PK" else FKC, anchor="lm")
        d.text((x + 38 * S, cy), nom, font=F(15, tag == "PK"), fill=NEGRO, anchor="lm")
        if tipo:
            d.text((x + w - 10 * S, cy), tipo, font=F(13), fill=GRIS, anchor="rm")
        if i:
            d.line([x + 8 * S, cy - rh / 2, x + w - 8 * S, cy - rh / 2], fill=(232, 232, 232), width=1)
    bw = (3 if grueso else 2) * S // 2 * 2
    if vista:
        for a, b in [((x, y), (x + w, y)), ((x + w, y), (x + w, y + h)),
                     ((x + w, y + h), (x, y + h)), ((x, y + h), (x, y))]:
            linea_punteada(d, a, b, col, bw)
    else:
        d.rectangle([x, y, x + w, y + h], outline=col, width=bw)
    return {"x": x / S, "y": y / S, "w": w / S, "h": h / S, "f": filas_y}


def flecha(d, pts, color="#404040", punteada=False, n=True, etiqueta=None, lado="der"):
    col = hexc(color)
    P = [(px * S, py * S) for px, py in pts]
    for a, b in zip(P, P[1:]):
        if punteada:
            linea_punteada(d, a, b, col, 2 * S)
        else:
            d.line([a, b], fill=col, width=2 * S)
    (x1, y1), (x2, y2) = P[-2], P[-1]
    L = ((x2 - x1) ** 2 + (y2 - y1) ** 2) ** 0.5
    ux, uy = (x2 - x1) / L, (y2 - y1) / L
    a, b = 12 * S, 6 * S
    d.polygon([(x2, y2), (x2 - ux * a - uy * b, y2 - uy * a + ux * b),
               (x2 - ux * a + uy * b, y2 - uy * a - ux * b)], fill=col)
    if n:  # cardinalidad: N en el hijo, 1 en el padre
        def marca(p, q, txt):
            (ax, ay), (bx, by) = p, q
            LL = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
            vx, vy = (bx - ax) / LL, (by - ay) / LL
            dist = 24 * S
            if abs(vy) < 0.5:   # tramo horizontal: etiqueta arriba de la línea
                pos = (ax + vx * dist, ay - 11 * S)
            else:               # tramo vertical: etiqueta a la izquierda
                pos = (ax - 12 * S, ay + vy * dist)
            d.text(pos, txt, font=F(13, True), fill=GRIS, anchor="mm")
        marca(P[0], P[1], "N")
        marca(P[-1], P[-2], "1")
    if etiqueta:
        (ax, ay), (bx, by) = P[len(P) // 2 - 1], P[len(P) // 2]
        mx, my = (ax + bx) / 2, (ay + by) / 2
        if lado == "der":
            d.text((mx + 9 * S, my), etiqueta, font=F(13), fill=col if punteada else GRIS, anchor="lm")
        else:
            d.text((mx - 9 * S, my), etiqueta, font=F(13), fill=col if punteada else GRIS, anchor="rm")


def mapa(out):
    Wc, Hc = 1500, 945
    img = Image.new("RGB", (Wc * S, Hc * S), BLANCO)
    d = ImageDraw.Draw(img)
    d.text((50 * S, 46 * S), "Kit Financiero 2026 · Relaciones principales del modelo v2",
           font=F(26, True), fill=NEGRO, anchor="ls")
    d.text((50 * S, 74 * S), "Las firmas Elaboró · Revisó · Autorizó salen de asignacion_empresa; "
           "el catálogo maestro se copia a cada empresa y sobre esa copia se arma la balanza.",
           font=F(16), fill=GRIS, anchor="ls")

    xa, xb, xc, w = 50, 580, 1110, 340
    usu = caja(d, xa, 130, w, "acceso", "usuario", [
        ("PK", "id", "bigint"), ("", "usuario", "varchar(120)"), ("", "nombre", "varchar(150)"),
        ("", "tipo", "INTERNO | CLIENTE"), ("FK", "rol_id", "→ rol")])
    tso = caja(d, xb, 130, w, "catalogo", "tipo_sociedad", [
        ("PK", "id", "smallint"), ("", "clave", "S.A. de C.V., S.C., …"), ("", "persona", "MORAL | FISICA")])
    cgn = caja(d, xc, 130, w, "catalogo", "cuenta_general", [
        ("PK", "id", "integer"), ("", "clave", "16 dígitos"), ("", "nombre", "varchar(150)"),
        ("", "naturaleza", "D | A"), ("FK", "clave_padre", "→ misma tabla")], etiqueta="CATÁLOGO MAESTRO")
    asg = caja(d, xa, 390, w, "cartera", "asignacion_empresa", [
        ("PK", "id", "bigint"), ("FK", "empresa_id", "→ empresa"), ("FK", "usuario_id", "→ usuario"),
        ("", "funcion", "ELABORA | REVISA | AUTORIZA"), ("", "vigente_hasta", "NULL = vigente")])
    emp = caja(d, xb, 390, w, "cartera", "empresa", [
        ("PK", "id", "bigint"), ("", "rfc", "rfc_mx"), ("", "razon_social", "varchar(200)"),
        ("FK", "tipo_sociedad_id", "→ tipo_sociedad"), ("FK", "regimen_clave", "→ regimen_fiscal"),
        ("", "activa", "boolean")], grueso=True)
    cem = caja(d, xc, 390, w, "cartera", "cuenta_empresa", [
        ("PK", "id", "bigint"), ("FK", "empresa_id", "→ empresa"), ("FK", "cuenta_general_id", "→ cuenta_general"),
        ("", "clave · descripcion", "N1 – N4"), ("FK", "clave_padre", "→ misma tabla")])
    vfi = caja(d, xa, 700, w, "cartera", "v_firma_vigente", [
        ("", "empresa_id · funcion", ""), ("", "usuario_id", "→ usuario"), ("", "nombre · puesto", "para la firma")],
        etiqueta="VISTA", vista=True)
    fef = caja(d, xb, 700, w, "catalogo", "formato_ef", [
        ("PK", "id", "integer"), ("FK", "empresa_id", "→ empresa"), ("FK", "copiado_de_id", "→ misma tabla"),
        ("", "origen", "CLIENTE | SUPERVISOR"), ("", "color · detalle · firmas", "")])
    vba = caja(d, xc, 700, w, "cierre", "v_balanza", [
        ("", "periodo_id · empresa_id", ""), ("", "clave · nivel · descripcion", "N1 – N4"),
        ("", "saldo_inicial · cargos", "dinero"), ("", "abonos · saldo_final", "dinero")],
        etiqueta="VISTA", vista=True)

    def bajo(c):
        return c["y"] + c["h"]

    # FKs horizontales hacia empresa.id (codo a media distancia)
    y1, y2 = asg["f"]["empresa_id"], emp["f"]["id"]
    mx = (xa + w + xb) / 2
    flecha(d, [(xa + w, y1), (mx, y1), (mx, y2), (xb, y2)])
    y1 = cem["f"]["empresa_id"]
    mx = (xb + w + xc) / 2
    flecha(d, [(xc, y1), (mx, y1), (mx, y2), (xb + w, y2)])
    # FKs verticales
    cx = xa + w / 2
    flecha(d, [(cx, asg["y"]), (cx, bajo(usu))], etiqueta="usuario_id")
    cx = xb + w / 2
    flecha(d, [(cx, emp["y"]), (cx, bajo(tso))], etiqueta="tipo_sociedad_id")
    flecha(d, [(cx, fef["y"]), (cx, bajo(emp))], etiqueta="empresa_id")
    cx = xc + w / 2
    flecha(d, [(cx, cem["y"]), (cx, bajo(cgn))], etiqueta="cuenta_general_id  (copia)")
    # vistas (punteadas)
    v = COL["vista"]
    flecha(d, [(xa + w / 2, bajo(asg)), (xa + w / 2, vfi["y"])], color=v, punteada=True, n=False,
           etiqueta="+ usuario  (solo vigentes)")
    flecha(d, [(xc + w / 2, bajo(cem)), (xc + w / 2, vba["y"])], color=v, punteada=True, n=False,
           etiqueta="+ saldo_cuenta  (acumula mayores)")

    # leyenda
    y = 905 * S
    x = 50 * S
    for k, txt in [("cartera", "cartera"), ("catalogo", "catalogo"), ("acceso", "acceso")]:
        d.rectangle([x, y - 7 * S, x + 14 * S, y + 7 * S], fill=hexc(COL[k]))
        d.text((x + 20 * S, y), txt, font=F(14), fill=NEGRO, anchor="lm")
        x += 20 * S + F(14).getlength(txt) + 22 * S
    linea_punteada(d, (x, y - 7 * S), (x + 14 * S, y - 7 * S), hexc(COL["vista"]), 2 * S, 4 * S, 3 * S)
    linea_punteada(d, (x, y + 7 * S), (x + 14 * S, y + 7 * S), hexc(COL["vista"]), 2 * S, 4 * S, 3 * S)
    d.text((x + 20 * S, y), "vista", font=F(14), fill=NEGRO, anchor="lm")
    x += 20 * S + F(14).getlength("vista") + 40 * S
    d.text((x, y), "PK", font=F(13, True), fill=PKC, anchor="lm")
    x += F(13, True).getlength("PK") + 6 * S
    d.text((x, y), "llave primaria", font=F(14), fill=NEGRO, anchor="lm")
    x += F(14).getlength("llave primaria") + 22 * S
    d.text((x, y), "FK", font=F(13, True), fill=FKC, anchor="lm")
    x += F(13, True).getlength("FK") + 6 * S
    d.text((x, y), "llave foránea", font=F(14), fill=NEGRO, anchor="lm")
    x += F(14).getlength("llave foránea") + 30 * S
    d.text((x, y), "N", font=F(13, True), fill=GRIS, anchor="lm")
    x += 14 * S
    d.line([x, y, x + 46 * S, y], fill=hexc("#404040"), width=2 * S)
    d.polygon([(x + 52 * S, y), (x + 40 * S, y - 6 * S), (x + 40 * S, y + 6 * S)], fill=hexc("#404040"))
    d.text((x + 60 * S, y), "1   muchos a uno (la flecha apunta a la tabla padre)",
           font=F(14), fill=NEGRO, anchor="lm")
    d.text((1450 * S, y), "PostgreSQL 17", font=F(13), fill=GRIS, anchor="rm")

    p = os.path.join(out, "00_relaciones.png")
    img.save(p, dpi=(192, 192))
    print("ok", p, img.size)


if __name__ == "__main__":
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    tablas(out)
    mapa(out)
