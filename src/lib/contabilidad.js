// Motor contable simulado (sin base de datos).
// Genera, de forma determinista por empresa, un ejercicio completo ENE-DIC con pólizas cuadradas,
// de donde salen la balanza (M1), los papeles de trabajo (M2), los estados financieros (M3)
// y los cruces del checklist final (M4). Todo cuadra por construcción, salvo las incidencias
// que se inyectan a propósito en el "archivo cargado" para demostrar las validaciones.

import {
  CATALOGO_BASE,
  CATALOGO_MAP,
  DESCRIPCIONES_ARCHIVO,
  clave16,
  codigoDeClave,
  naturalezaClave,
  nivelClave,
  padreClave,
} from '../data/catalogo';
import { r2 } from './format';

export const K = {
  CAJA: clave16('1101'),
  BBVA: clave16('1102', 1),
  BANORTE: clave16('1102', 2),
  SANTANDER: clave16('1102', 3),
  CLI1: clave16('1103', 1),
  CLI2: clave16('1103', 2),
  INV: clave16('1104'),
  DEUD: clave16('1106'),
  IVA_ACR: clave16('1107'),
  TERRENO: clave16('1201'),
  MOB: clave16('1202'),
  TRANSP: clave16('1203'),
  COMPUTO: clave16('1206'),
  SEG_ANT: clave16('1304'),
  PROV: clave16('2102'),
  ACRE: clave16('2103'),
  IMP: clave16('2105'),
  IVA_TRAS: clave16('2107'),
  HIPO: clave16('2201'),
  CAPITAL: clave16('3101'),
  UTIL: clave16('3201'),
  PERD: clave16('3202'),
  VENTAS: clave16('4101'),
  DEVCMP: clave16('4102'),
  COMPRAS: clave16('5101'),
  DEVVTA: clave16('5102'),
  GCOMPRA: clave16('5104'),
  SUEL_V: clave16('6101'),
  ENER_V: clave16('6102'),
  SUEL_A: clave16('6201'),
  ENER_A: clave16('6202'),
  PAPEL_A: clave16('6203'),
  SEGUROS_A: clave16('6204'),
  INT_CARGO: clave16('6301'),
  COMIS: clave16('6302'),
  INT_FAVOR: clave16('6401'),
};

const VARIACION = [0.92, 0.95, 1.03, 0.98, 1.05, 1.08, 1.0, 1.02, 1.06, 1.1, 1.12, 1.25];

function hash(str) {
  let h = 2166136261;
  for (const ch of str) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
const ruido = (seed, m) => (hash(`${seed}:${m}`) % 600) / 10000 - 0.03; // ±3 %

const cache = new Map();

/** Ejercicio completo de la empresa: apertura + 12 meses { clave: {si, car, abo, sf} }. */
export function ejercicio(empresa) {
  const key = `${empresa.id}|${empresa.escala}|${empresa.movSantander ? 1 : 0}`;
  if (cache.has(key)) return cache.get(key);

  const k = Number(empresa.escala) || 1;
  const S0 = r2(1_000_000 * k);
  const ap = {};
  const set = (cl, v) => (ap[cl] = r2(v * k));
  set(K.CAJA, 15000);
  set(K.BBVA, 850000);
  set(K.BANORTE, 320000);
  set(K.CLI1, 600000);
  set(K.CLI2, 380000);
  set(K.INV, 1200000);
  set(K.DEUD, 45000);
  set(K.TERRENO, 2500000);
  set(K.MOB, 480000);
  set(K.TRANSP, 750000);
  set(K.COMPUTO, 210000);
  set(K.SEG_ANT, 72000);
  set(K.PROV, 780000);
  set(K.ACRE, 95000);
  set(K.IMP, 60000);
  set(K.HIPO, 1800000);
  set(K.CAPITAL, 2000000);
  let deudor = 0;
  let acreedor = 0;
  for (const [cl, v] of Object.entries(ap)) naturalezaClave(cl) === 'D' ? (deudor += v) : (acreedor += v);
  ap[K.UTIL] = r2(deudor - acreedor); // utilidades acumuladas = cifra de cuadre de apertura

  const meses = [];
  const prev = { ...ap };
  let retPendiente = ap[K.IMP];
  let compraActivo = 0;

  for (let m = 0; m < 12; m++) {
    const S = r2(S0 * VARIACION[m] * (1 + ruido(empresa.id, m)));
    const mov = {};
    const post = (lineas) => {
      let d = 0;
      let h = 0;
      for (const [cl, debe, haber] of lineas) {
        const x = (mov[cl] ??= { car: 0, abo: 0 });
        x.car = r2(x.car + debe);
        x.abo = r2(x.abo + haber);
        d = r2(d + debe);
        h = r2(h + haber);
      }
      if (Math.abs(d - h) > 0.001) throw new Error(`Póliza descuadrada (${d} vs ${h})`);
    };

    // 1. Ventas a crédito
    const vta = S;
    const ivaV = r2(vta * 0.16);
    const totV = r2(vta + ivaV);
    const v1 = r2(totV * 0.6);
    post([[K.CLI1, v1, 0], [K.CLI2, r2(totV - v1), 0], [K.VENTAS, 0, vta], [K.IVA_TRAS, 0, ivaV]]);
    // 2. Cobranza
    const cob = r2(totV * 0.9);
    const cobB = r2(cob * 0.7);
    const cob1 = r2(cob * 0.6);
    post([[K.BBVA, cobB, 0], [K.BANORTE, r2(cob - cobB), 0], [K.CLI1, 0, cob1], [K.CLI2, 0, r2(cob - cob1)]]);
    // 3. Compras a crédito
    const cmp = r2(S * 0.55);
    const ivaC = r2(cmp * 0.16);
    post([[K.COMPRAS, cmp, 0], [K.IVA_ACR, ivaC, 0], [K.PROV, 0, r2(cmp + ivaC)]]);
    // 4. Pago a proveedores
    const pp = r2(S * 0.6);
    post([[K.PROV, pp, 0], [K.BBVA, 0, pp]]);
    // 5. Gastos de compra (fletes)
    const gc = r2(S * 0.02);
    const ivaGc = r2(gc * 0.16);
    post([[K.GCOMPRA, gc, 0], [K.IVA_ACR, ivaGc, 0], [K.BBVA, 0, r2(gc + ivaGc)]]);
    // 6. Devoluciones sobre ventas
    const dv = r2(S * 0.01);
    const ivaDv = r2(dv * 0.16);
    post([[K.DEVVTA, dv, 0], [K.IVA_TRAS, ivaDv, 0], [K.CLI1, 0, r2(dv + ivaDv)]]);
    // 7. Devoluciones sobre compras
    const dc = r2(S * 0.008);
    const ivaDc = r2(dc * 0.16);
    post([[K.PROV, r2(dc + ivaDc), 0], [K.DEVCMP, 0, dc], [K.IVA_ACR, 0, ivaDc]]);
    // 8. Nómina
    const sv = r2(S * 0.08);
    const sa = r2(S * 0.06);
    const ret = r2((sv + sa) * 0.12);
    post([[K.SUEL_V, sv, 0], [K.SUEL_A, sa, 0], [K.BANORTE, 0, r2(sv + sa - ret)], [K.IMP, 0, ret]]);
    // 9. Energía eléctrica
    const ev = r2(S * 0.006);
    const ea = r2(S * 0.004);
    const ivaE = r2((ev + ea) * 0.16);
    post([[K.ENER_V, ev, 0], [K.ENER_A, ea, 0], [K.IVA_ACR, ivaE, 0], [K.BBVA, 0, r2(ev + ea + ivaE)]]);
    // 10. Papelería
    const pa = r2(S * 0.003);
    const ivaP = r2(pa * 0.16);
    post([[K.PAPEL_A, pa, 0], [K.IVA_ACR, ivaP, 0], [K.CAJA, 0, r2(pa + ivaP)]]);
    // 11. Amortización de seguros pagados por adelantado
    const sg = r2(S0 * 0.005);
    post([[K.SEGUROS_A, sg, 0], [K.SEG_ANT, 0, sg]]);
    // 12. Pago de hipoteca (capital + intereses)
    const intH = r2(S0 * 0.004);
    const capH = r2(S0 * 0.01);
    post([[K.INT_CARGO, intH, 0], [K.HIPO, capH, 0], [K.BBVA, 0, r2(intH + capH)]]);
    // 13. Comisiones bancarias
    const com = r2(S * 0.001);
    post([[K.COMIS, com, 0], [K.BANORTE, 0, com]]);
    // 14. Intereses a favor
    const inf = r2(S * 0.002);
    post([[K.BBVA, inf, 0], [K.INT_FAVOR, 0, inf]]);
    // 15. Entero de retenciones del mes anterior
    post([[K.IMP, retPendiente, 0], [K.BBVA, 0, retPendiente]]);
    retPendiente = ret;
    // 16. Reposición de caja
    const rc = r2(S0 * 0.004);
    post([[K.CAJA, rc, 0], [K.BANORTE, 0, rc]]);
    // 17. Préstamos a empleados y recuperación
    const pd = r2(S0 * 0.005);
    const rd = r2(S0 * 0.004);
    post([[K.DEUD, pd, 0], [K.BBVA, 0, pd]]);
    post([[K.BBVA, rd, 0], [K.DEUD, 0, rd]]);
    // 18. Compra de equipo de cómputo (mayo) y pago al acreedor (junio)
    if (m === 4) {
      compraActivo = r2(S0 * 0.04);
      const ivaAf = r2(compraActivo * 0.16);
      post([[K.COMPUTO, compraActivo, 0], [K.IVA_ACR, ivaAf, 0], [K.ACRE, 0, r2(compraActivo + ivaAf)]]);
    }
    if (m === 5) {
      const tot = r2(compraActivo * 1.16);
      post([[K.ACRE, tot, 0], [K.BBVA, 0, tot]]);
    }
    // 19. Apertura de cuenta nueva (solo empresas marcadas) — genera la clave inexistente en catálogo
    if (empresa.movSantander && m === 9) {
      const tr = r2(150000 * k);
      post([[K.SANTANDER, tr, 0], [K.BBVA, 0, tr]]);
    }

    const datos = {};
    for (const cl of new Set([...Object.keys(prev), ...Object.keys(mov)])) {
      const si = prev[cl] ?? 0;
      const { car = 0, abo = 0 } = mov[cl] ?? {};
      const sf = naturalezaClave(cl) === 'D' ? r2(si + car - abo) : r2(si - car + abo);
      datos[cl] = { si, car, abo, sf };
      prev[cl] = sf;
    }
    meses.push(datos);
  }

  const hojas = [...new Set(meses.flatMap((d) => Object.keys(d)))].sort();
  const res = { apertura: ap, meses, hojas };
  cache.set(key, res);
  return res;
}

// ---------------------------------------------------------------------------
// Catálogo de la empresa
// ---------------------------------------------------------------------------

export function descripcionClave(empresa, clave) {
  if (empresa?.conceptos?.[clave]) return empresa.conceptos[clave];
  if (nivelClave(clave) === 4) {
    const s = empresa?.subcuentas?.find((x) => x.clave === clave);
    if (s) return s.nombre;
    return DESCRIPCIONES_ARCHIVO[clave] ?? `SUBCUENTA ${clave.slice(12)}`;
  }
  return CATALOGO_MAP[codigoDeClave(clave)]?.nombre ?? 'CUENTA SIN CATÁLOGO';
}

export function existeEnCatalogo(empresa, clave) {
  if (nivelClave(clave) === 4) return (empresa.subcuentas ?? []).some((s) => s.clave === clave);
  return !!CATALOGO_MAP[codigoDeClave(clave)];
}

// ---------------------------------------------------------------------------
// Módulo 1: balanza de comprobación
// ---------------------------------------------------------------------------

const vacio = (v) => v.si === 0 && v.car === 0 && v.abo === 0 && v.sf === 0;

/** Construye las filas jerárquicas N1-N4 a partir de las hojas (sumas con signo según naturaleza). */
export function construirFilas(empresa, hojas, respaldo = {}) {
  const filas = {};
  for (const [cl, v] of Object.entries(hojas)) {
    filas[cl] = { ...v, clave: cl, nivel: nivelClave(cl), hoja: true };
    const base = respaldo[cl] ?? v;
    const val = (c) => (v[c] === null || v[c] === undefined ? base[c] ?? 0 : v[c]);
    let p = padreClave(cl);
    while (p) {
      const fp = (filas[p] ??= { clave: p, nivel: nivelClave(p), hoja: false, si: 0, car: 0, abo: 0, sf: 0 });
      const signo = naturalezaClave(cl) === naturalezaClave(p) ? 1 : -1;
      fp.si = r2(fp.si + signo * val('si'));
      fp.car = r2(fp.car + val('car'));
      fp.abo = r2(fp.abo + val('abo'));
      fp.sf = r2(fp.sf + signo * val('sf'));
      p = padreClave(p);
    }
  }
  return Object.values(filas)
    .sort((a, b) => a.clave.localeCompare(b.clave))
    .map((f) => ({ ...f, desc: descripcionClave(empresa, f.clave), nat: naturalezaClave(f.clave), rubro: f.clave[0] }));
}

/**
 * Simula el archivo de balanza que sube el usuario.
 *  INCIDENCIAS: dato faltante + error de cuadre > tolerancia + diferencia tolerada.
 *  CORREGIDA:   solo la diferencia tolerada.
 *  LIMPIO:      sin incidencias.
 */
export function archivoBalanza(empresa, mes, version) {
  const ej = ejercicio(empresa);
  const verdad = ej.meses[mes];
  const hojas = {};
  for (const [cl, v] of Object.entries(verdad)) if (!vacio(v)) hojas[cl] = { ...v };
  if (version === 'INCIDENCIAS') {
    if (hojas[K.DEUD]) hojas[K.DEUD].abo = null;
    if (hojas[K.CLI1]) hojas[K.CLI1].sf = r2(hojas[K.CLI1].sf + 1250);
  }
  if ((version === 'INCIDENCIAS' || version === 'CORREGIDA') && hojas[K.ENER_A]) {
    hojas[K.ENER_A].sf = r2(hojas[K.ENER_A].sf + 3.5);
  }
  return construirFilas(empresa, hojas, verdad);
}

/** Balanza validada (cifras definitivas) de un mes. */
export function balanzaMes(empresa, mes) {
  const ej = ejercicio(empresa);
  const hojas = {};
  for (const [cl, v] of Object.entries(ej.meses[mes])) if (!vacio(v)) hojas[cl] = { ...v };
  return construirFilas(empresa, hojas);
}

const faltante = (x) => x === null || x === undefined || Number.isNaN(x);

/** Las 5 validaciones del diagrama + completitud de columnas (corrección "faltan datos"). */
export function validarBalanza(empresa, mes, filas, tol) {
  const ej = ejercicio(empresa);
  const prevSF = (cl) => (mes === 0 ? ej.apertura[cl] ?? 0 : ej.meses[mes - 1][cl]?.sf ?? 0);
  const hojas = filas.filter((f) => f.hoja);
  const porFila = {};
  const marca = (cl, tipo, msg) => {
    const orden = { ERROR: 3, FALTA: 3, NUEVA: 2, TOLERADO: 1 };
    if (!porFila[cl] || orden[tipo] > orden[porFila[cl].tipo]) porFila[cl] = { tipo, msg };
  };

  // V0 Completitud
  const v0 = hojas
    .map((f) => ({ ...f, campos: [['si', 'S.I. SALDO INICIAL'], ['car', 'C CARGOS'], ['abo', 'A ABONOS'], ['sf', 'S.F. SALDO FINAL']].filter(([c]) => faltante(f[c])).map(([, l]) => l) }))
    .filter((f) => f.campos.length);
  v0.forEach((f) => marca(f.clave, 'FALTA', `FALTA CAPTURAR: ${f.campos.join(', ')}`));

  // V1 Claves en catálogo
  const v1 = hojas.filter((f) => !existeEnCatalogo(empresa, f.clave));
  v1.forEach((f) => marca(f.clave, 'NUEVA', 'CLAVE INEXISTENTE EN CATÁLOGO'));

  // V2 Jerarquía: subcuentas = cuenta; cuentas = grupo; grupos = rubro (saldo final)
  const v2 = { revisadas: 0, errores: [], tolerados: [] };
  for (const f of filas.filter((x) => !x.hoja)) {
    const hijos = filas.filter((c) => padreClave(c.clave) === f.clave);
    const suma = r2(hijos.reduce((s, c) => s + (c.nat === f.nat ? 1 : -1) * (c.sf ?? 0), 0));
    const dif = r2(f.sf - suma);
    v2.revisadas++;
    if (Math.abs(dif) > tol) v2.errores.push({ ...f, dif, suma });
    else if (dif !== 0) v2.tolerados.push({ ...f, dif, suma });
  }

  // V3 Saldos: S.I. + C - A = S.F. (deudoras) / S.I. - C + A = S.F. (acreedoras)
  const v3 = { revisadas: 0, errores: [], tolerados: [] };
  for (const f of hojas) {
    if (['si', 'car', 'abo', 'sf'].some((c) => faltante(f[c]))) continue;
    const calc = f.nat === 'D' ? r2(f.si + f.car - f.abo) : r2(f.si - f.car + f.abo);
    const dif = r2(f.sf - calc);
    v3.revisadas++;
    if (Math.abs(dif) > tol) {
      v3.errores.push({ ...f, calc, dif });
      marca(f.clave, 'ERROR', `NO CUADRA: DIFERENCIA ${dif.toFixed(2)}`);
    } else if (dif !== 0) {
      v3.tolerados.push({ ...f, calc, dif });
      marca(f.clave, 'TOLERADO', `DIFERENCIA TOLERADA ${dif.toFixed(2)}`);
    }
  }

  // V4 Periodos: S.I. mes actual = S.F. mes anterior
  const v4 = { comparadas: [], errores: [], tolerados: [] };
  for (const f of hojas) {
    if (faltante(f.si)) continue;
    const anterior = prevSF(f.clave);
    const dif = r2(f.si - anterior);
    const item = { ...f, anterior, dif };
    v4.comparadas.push(item);
    if (Math.abs(dif) > tol) {
      v4.errores.push(item);
      marca(f.clave, 'ERROR', `S.I. DISTINTO AL S.F. ANTERIOR (${dif.toFixed(2)})`);
    } else if (dif !== 0) v4.tolerados.push(item);
  }

  // V5 Regla de edición
  const v5 = {
    permitidas: hojas.filter((f) => f.rubro === '1').length,
    prohibidas: hojas.filter((f) => '45678'.includes(f.rubro)).length,
    soloLectura: hojas.filter((f) => '239'.includes(f.rubro)).length,
  };

  const sumD = r2(hojas.filter((f) => f.nat === 'D').reduce((s, f) => s + (f.sf ?? 0), 0));
  const sumA = r2(hojas.filter((f) => f.nat === 'A').reduce((s, f) => s + (f.sf ?? 0), 0));

  return {
    v0,
    v1,
    v2,
    v3,
    v4,
    v5,
    porFila,
    sumas: { deudoras: sumD, acreedoras: sumA, dif: r2(sumD - sumA) },
    bloqueante: v0.length > 0 || v1.length > 0 || v2.errores.length > 0 || v3.errores.length > 0 || v4.errores.length > 0,
    soloRecargaResuelve: v0.length > 0 || v3.errores.length > 0 || v4.errores.length > 0 || v2.errores.length > 0,
  };
}

/** Regla de edición del diagrama: solo concepto de subcuentas analíticas de ACTIVO (rubro 1). */
export function reglaEdicion(fila) {
  if (!fila.hoja) return { editable: false, motivo: 'CUENTA DE MAYOR: SE CALCULA CON SUS SUBCUENTAS' };
  if (fila.rubro === '1') return { editable: true, motivo: 'PERMITIDO: SUBCUENTA ANALÍTICA DE ACTIVO (SOLO CONCEPTO)' };
  if ('45678'.includes(fila.rubro)) return { editable: false, motivo: 'PROHIBIDO: NO SE PERMITE MODIFICAR CUENTAS DE RESULTADOS (4 AL 8)' };
  return { editable: false, motivo: 'SOLO LECTURA: ÚNICAMENTE SE EDITAN SUBCUENTAS ANALÍTICAS DE ACTIVO' };
}

// ---------------------------------------------------------------------------
// Utilidades para estados financieros
// ---------------------------------------------------------------------------

/** col = { tipo:'punto', mes }  ó  { tipo:'rango', desde, hasta } */
function valor(ej, cl, col) {
  if (col.tipo === 'punto') return ej.meses[col.mes][cl]?.sf ?? 0;
  return r2((ej.meses[col.hasta][cl]?.sf ?? 0) - (ej.meses[col.desde][cl]?.si ?? 0));
}

const codigoHoja = (cl) => cl.slice(8, 12);

function sumaCodigos(ej, col, codigos) {
  let t = 0;
  for (const cl of ej.hojas) if (codigos.includes(codigoHoja(cl))) t += valor(ej, cl, col);
  return r2(t);
}

const esResultado = (cl) => '4567'.includes(cl[0]);

/** Resultado del ejercicio (acreedoras - deudoras de resultados). */
export function resultado(ej, col) {
  let t = 0;
  for (const cl of ej.hojas) if (esResultado(cl)) t += (naturalezaClave(cl) === 'A' ? 1 : -1) * valor(ej, cl, col);
  return r2(t);
}

function resultadoInicio(ej, mes) {
  let t = 0;
  for (const cl of ej.hojas) if (esResultado(cl)) t += (naturalezaClave(cl) === 'A' ? 1 : -1) * (ej.meses[mes][cl]?.si ?? 0);
  return r2(t);
}

const cuentasDeGrupo = (g) => CATALOGO_BASE.filter((c) => c.nivel === 3 && c.codigo.slice(0, 2) + '00' === g);
const sumar = (a, b) => a.map((x, i) => r2(x + b[i]));
const restar = (a, b) => a.map((x, i) => r2(x - b[i]));
const neg = (a) => a.map((x) => r2(-x));

// ---------------------------------------------------------------------------
// Módulo 3: estados financieros
// ---------------------------------------------------------------------------

export function balanceGeneral(empresa, cols, detalle = 'CUENTA') {
  const ej = ejercicio(empresa);
  const rows = [];
  const resCols = cols.map((c) => resultado(ej, c));

  const seccion = (rubro, titulo) => {
    rows.push({ tipo: 'titulo', label: titulo });
    let total = cols.map(() => 0);
    for (const g of CATALOGO_BASE.filter((c) => c.nivel === 2 && c.codigo[0] === rubro)) {
      const hojasG = ej.hojas.filter((cl) => cl.slice(4, 8) === g.codigo);
      const sg = (cl) => (naturalezaClave(cl) === g.naturaleza ? 1 : -1);
      let tot = cols.map((c) => r2(hojasG.reduce((s, cl) => s + sg(cl) * valor(ej, cl, c), 0)));
      const esCapGanado = g.codigo === '3200';
      if (esCapGanado) tot = sumar(tot, resCols);
      if (tot.every((x) => x === 0) && !hojasG.length) continue;
      if (detalle === 'GRUPO') {
        rows.push({ tipo: 'cuenta', label: g.nombre, valores: tot });
      } else {
        rows.push({ tipo: 'grupo', label: g.nombre });
        for (const c of cuentasDeGrupo(g.codigo)) {
          const hojasC = hojasG.filter((cl) => codigoHoja(cl) === c.codigo);
          if (!hojasC.length) continue;
          const s = c.naturaleza === g.naturaleza ? 1 : -1;
          const vals = cols.map((col) => r2(s * hojasC.reduce((a, cl) => a + valor(ej, cl, col), 0)));
          if (vals.every((x) => x === 0)) continue;
          rows.push({ tipo: 'cuenta', label: descripcionClave(empresa, clave16(c.codigo)), valores: vals });
          if (detalle === 'SUBCUENTA') {
            for (const cl of hojasC.filter((x) => nivelClave(x) === 4)) {
              rows.push({ tipo: 'subcuenta', label: descripcionClave(empresa, cl), valores: cols.map((col) => r2(s * valor(ej, cl, col))) });
            }
          }
        }
        if (esCapGanado) rows.push({ tipo: 'cuenta', label: 'RESULTADO DEL EJERCICIO', valores: resCols });
        rows.push({ tipo: 'total', label: `TOTAL ${g.nombre}`, valores: tot });
      }
      total = sumar(total, tot);
    }
    rows.push({ tipo: 'gran-total', label: `TOTAL ${titulo}`, valores: total });
    rows.push({ tipo: 'espacio' });
    return total;
  };

  const activo = seccion('1', 'ACTIVO');
  const pasivo = seccion('2', 'PASIVO');
  const capital = seccion('3', 'CAPITAL CONTABLE');
  const pc = sumar(pasivo, capital);
  rows.push({ tipo: 'gran-total', label: 'TOTAL PASIVO + CAPITAL CONTABLE', valores: pc });
  return { rows, totales: { activo, pasivo, capital, resultado: resCols, cuadra: activo.every((a, i) => Math.abs(a - pc[i]) < 0.01) } };
}

export function estadoResultados(empresa, cols, detalle = 'CUENTA') {
  const ej = ejercicio(empresa);
  const s = (codigos) => cols.map((c) => sumaCodigos(ej, c, codigos));
  const grupo = (g) => cuentasDeGrupo(g).map((c) => c.codigo);
  const rows = [];
  const lineasGrupo = (g) => {
    if (detalle === 'GRUPO') return;
    for (const c of cuentasDeGrupo(g)) {
      const v = s([c.codigo]);
      if (v.some((x) => x !== 0)) rows.push({ tipo: 'subcuenta', label: c.nombre, valores: v });
    }
  };

  const ventas = s(['4101']);
  const devV = s(['5102', '5103']);
  const ventasNetas = restar(ventas, devV);
  const invIni = cols.map((c) => r2(ej.meses[c.desde][K.INV]?.si ?? 0));
  const invFin = cols.map((c) => r2(ej.meses[c.hasta][K.INV]?.sf ?? 0));
  const compras = s(['5101']);
  const gCompra = s(['5104']);
  const devC = s(['4102', '4103']);
  const cdv = restar(restar(sumar(sumar(invIni, compras), gCompra), devC), invFin);
  const ub = restar(ventasNetas, cdv);
  const gv = s(grupo('6100'));
  const ga = s(grupo('6200'));
  const uo = restar(restar(ub, gv), ga);
  const gf = s(grupo('6300'));
  const pf = s(grupo('6400'));
  const rif = restar(gf, pf);
  const og = s(grupo('6500'));
  const op = s(grupo('6600'));
  const otros = restar(op, og);
  const uai = sumar(restar(uo, rif), otros);

  rows.push({ tipo: 'cuenta', label: 'VENTAS', valores: ventas });
  rows.push({ tipo: 'cuenta', label: '(-) DEVOLUCIONES Y REBAJAS SOBRE VENTAS', valores: neg(devV) });
  rows.push({ tipo: 'total', label: 'VENTAS NETAS', valores: ventasNetas });
  rows.push({ tipo: 'grupo', label: 'COSTO DE LO VENDIDO' });
  if (detalle !== 'GRUPO') {
    rows.push({ tipo: 'subcuenta', label: 'INVENTARIO INICIAL', valores: invIni });
    rows.push({ tipo: 'subcuenta', label: '(+) COMPRAS', valores: compras });
    rows.push({ tipo: 'subcuenta', label: '(+) GASTOS DE COMPRA', valores: gCompra });
    rows.push({ tipo: 'subcuenta', label: '(-) DEVOLUCIONES Y REBAJAS SOBRE COMPRAS', valores: neg(devC) });
    rows.push({ tipo: 'subcuenta', label: '(-) INVENTARIO FINAL', valores: neg(invFin) });
  }
  rows.push({ tipo: 'cuenta', label: 'COSTO DE LO VENDIDO', valores: neg(cdv) });
  rows.push({ tipo: 'total', label: 'UTILIDAD BRUTA', valores: ub });
  rows.push({ tipo: 'grupo', label: 'GASTOS GENERALES' });
  rows.push({ tipo: 'cuenta', label: 'GASTOS DE VENTA', valores: neg(gv) });
  lineasGrupo('6100');
  rows.push({ tipo: 'cuenta', label: 'GASTOS DE ADMINISTRACIÓN', valores: neg(ga) });
  lineasGrupo('6200');
  rows.push({ tipo: 'total', label: 'UTILIDAD DE OPERACIÓN', valores: uo });
  rows.push({ tipo: 'grupo', label: 'RESULTADO INTEGRAL DE FINANCIAMIENTO' });
  rows.push({ tipo: 'cuenta', label: 'GASTOS FINANCIEROS', valores: neg(gf) });
  lineasGrupo('6300');
  rows.push({ tipo: 'cuenta', label: 'PRODUCTOS FINANCIEROS', valores: pf });
  lineasGrupo('6400');
  rows.push({ tipo: 'cuenta', label: 'OTROS INGRESOS Y (GASTOS), NETO', valores: otros });
  rows.push({ tipo: 'gran-total', label: 'UTILIDAD (PÉRDIDA) ANTES DE IMPUESTOS A LA UTILIDAD', valores: uai });

  return { rows, totales: { ventasNetas, cdv, utilidadBruta: ub, utilidadOperacion: uo, utilidad: uai } };
}

export function variacionesCapital(empresa, desde, hasta) {
  const ej = ejercicio(empresa);
  const si = (cl) => ej.meses[desde][cl]?.si ?? 0;
  const sf = (cl) => ej.meses[hasta][cl]?.sf ?? 0;
  const csI = si(K.CAPITAL);
  const csF = sf(K.CAPITAL);
  const uaI = r2(si(K.UTIL) - si(K.PERD));
  const uaF = r2(sf(K.UTIL) - sf(K.PERD));
  const reI = resultadoInicio(ej, desde);
  const reF = resultado(ej, { tipo: 'punto', mes: hasta });
  const fila = (label, a, b, c, tipo = 'cuenta') => ({ tipo, label, valores: [r2(a), r2(b), r2(c), r2(a + b + c)] });
  const rows = [
    fila('SALDO AL INICIO DEL PERIODO', csI, uaI, reI, 'total'),
    fila('APORTACIONES (REEMBOLSOS) DE CAPITAL', csF - csI, 0, 0),
    fila('TRASPASO / MOVIMIENTOS DE UTILIDADES ACUMULADAS', 0, uaF - uaI, 0),
    fila('RESULTADO DEL PERIODO', 0, 0, reF - reI),
    fila('SALDO AL CIERRE DEL PERIODO', csF, uaF, reF, 'gran-total'),
  ];
  return { rows, columnas: ['CAPITAL SOCIAL', 'UTILIDADES ACUMULADAS', 'RESULTADO DEL EJERCICIO', 'TOTAL CAPITAL CONTABLE'] };
}

export function flujoEfectivo(empresa, cols) {
  const ej = ejercicio(empresa);
  const d = (codigos) => cols.map((c) => sumaCodigos(ej, c, codigos));
  const ni = cols.map((c) => resultado(ej, c));
  const op = [
    ['(AUMENTO) DISMINUCIÓN EN CLIENTES Y DOCUMENTOS POR COBRAR', neg(d(['1103', '1105']))],
    ['(AUMENTO) DISMINUCIÓN EN INVENTARIOS', neg(d(['1104']))],
    ['(AUMENTO) DISMINUCIÓN EN DEUDORES DIVERSOS', neg(d(['1106']))],
    ['(AUMENTO) DISMINUCIÓN EN IVA ACREDITABLE Y A FAVOR', neg(d(['1107', '1108', '1109']))],
    ['(AUMENTO) DISMINUCIÓN EN PAGOS ANTICIPADOS', neg(d(['1301', '1302', '1303', '1304']))],
    ['AUMENTO (DISMINUCIÓN) EN PROVEEDORES', d(['2102'])],
    ['AUMENTO (DISMINUCIÓN) EN ACREEDORES Y SUELDOS POR PAGAR', d(['2103', '2104'])],
    ['AUMENTO (DISMINUCIÓN) EN IMPUESTOS E IVA POR PAGAR', d(['2105', '2106', '2107', '2108'])],
    ['AUMENTO (DISMINUCIÓN) EN COBROS ANTICIPADOS', d(['2301', '2302'])],
  ];
  const inv = [['ADQUISICIÓN DE ACTIVO FIJO', neg(d(['1201', '1202', '1203', '1204', '1205', '1206']))]];
  const fin = [
    ['DOCUMENTOS POR PAGAR', d(['2101'])],
    ['HIPOTECAS POR PAGAR', d(['2201'])],
    ['APORTACIONES DE CAPITAL SOCIAL', d(['3101'])],
    ['OTROS MOVIMIENTOS DE CAPITAL', restar(d(['3201']), d(['3202']))],
  ];
  const total = (lst) => lst.reduce((a, [, v]) => sumar(a, v), cols.map(() => 0));
  const tOp = sumar(ni, total(op));
  const tInv = total(inv);
  const tFin = total(fin);
  const neto = sumar(sumar(tOp, tInv), tFin);
  const efIni = cols.map((c) => r2([K.CAJA, ...ej.hojas.filter((cl) => codigoHoja(cl) === '1102')].reduce((a, cl) => a + (ej.meses[c.desde][cl]?.si ?? 0), 0)));
  const efFin = cols.map((c) => r2([K.CAJA, ...ej.hojas.filter((cl) => codigoHoja(cl) === '1102')].reduce((a, cl) => a + (ej.meses[c.hasta][cl]?.sf ?? 0), 0)));
  const filas = (lst) => lst.filter(([, v]) => v.some((x) => x !== 0)).map(([label, v]) => ({ tipo: 'subcuenta', label, valores: v }));
  const rows = [
    { tipo: 'grupo', label: 'ACTIVIDADES DE OPERACIÓN' },
    { tipo: 'cuenta', label: 'UTILIDAD (PÉRDIDA) DEL PERIODO', valores: ni },
    ...filas(op),
    { tipo: 'total', label: 'FLUJO NETO DE ACTIVIDADES DE OPERACIÓN', valores: tOp },
    { tipo: 'grupo', label: 'ACTIVIDADES DE INVERSIÓN' },
    ...filas(inv),
    { tipo: 'total', label: 'FLUJO NETO DE ACTIVIDADES DE INVERSIÓN', valores: tInv },
    { tipo: 'grupo', label: 'ACTIVIDADES DE FINANCIAMIENTO' },
    ...filas(fin),
    { tipo: 'total', label: 'FLUJO NETO DE ACTIVIDADES DE FINANCIAMIENTO', valores: tFin },
    { tipo: 'espacio' },
    { tipo: 'gran-total', label: 'INCREMENTO (DISMINUCIÓN) NETO DE EFECTIVO', valores: neto },
    { tipo: 'cuenta', label: 'EFECTIVO AL INICIO DEL PERIODO', valores: efIni },
    { tipo: 'gran-total', label: 'EFECTIVO AL FINAL DEL PERIODO', valores: efFin },
  ];
  const cuadra = efIni.every((x, i) => Math.abs(r2(x + neto[i]) - efFin[i]) < 0.02);
  return { rows, cuadra };
}

// ---------------------------------------------------------------------------
// Módulo 2: papeles de trabajo
// ---------------------------------------------------------------------------

const r4 = (n) => Math.round(n * 10000) / 10000;

function sueldosMes(ej, m) {
  return r2((ej.meses[m][K.SUEL_V]?.car ?? 0) + (ej.meses[m][K.SUEL_A]?.car ?? 0));
}

export function seguridadSocialMes(ej, m) {
  const sueldos = sueldosMes(ej, m);
  const imss = r2(sueldos * 0.2045);
  const bimestral = m % 2 === 1 ? r2((sueldos + sueldosMes(ej, m - 1)) * 0.1015) : 0;
  return { sueldos, imss, bimestral, total: r2(imss + bimestral) };
}

/** Importe que debería traer el SUA del mes (se usa como "valor de ejemplo"). */
export function suaEjemplo(empresa, mes) {
  return r2(seguridadSocialMes(ejercicio(empresa), mes).total + 1.8);
}

/** Solo se solicita la información adicional que realmente falta (diagrama: INPC, SUA, tasas). */
export function camposRequeridos(empresa, mes) {
  const req = [];
  if (!empresa.inpc) req.push({ key: 'inpc', tipo: 'INPC', label: 'INPC DEL MES DE CÁLCULO', ejemplo: '140.4050', ayuda: 'ACTUALIZACIÓN DE PÉRDIDAS, CUFIN, CUCA Y DEPRECIACIONES.' });
  if (!empresa.coeficienteUtilidad)
    req.push({ key: 'coeficiente', tipo: 'TASAS', label: 'COEFICIENTE DE UTILIDAD (ISR)', ejemplo: '0.1850', ayuda: 'SE APLICA A LOS INGRESOS NOMINALES PARA EL PAGO PROVISIONAL.' });
  if (empresa.tieneTrabajadores)
    req.push({ key: 'sua', tipo: 'SUA', label: 'IMPORTE TOTAL DE CUOTAS SEGÚN SUA', ejemplo: String(suaEjemplo(empresa, mes)), ayuda: 'SE CONCILIA CONTRA EL CÁLCULO DE CUOTAS IMSS / INFONAVIT.' });
  return req;
}

export function datosCompletos(empresa, proceso) {
  return camposRequeridos(empresa, proceso.mes).every((c) => String(proceso.m2?.datos?.[c.key] ?? '').trim() !== '');
}

export function parametrosCalculo(empresa, proceso) {
  const d = proceso.m2?.datos ?? {};
  return {
    inpc: Number(d.inpc || empresa.inpc || 140.405),
    cu: Number(d.coeficiente || empresa.coeficienteUtilidad || 0.185),
    sua: d.sua === undefined || d.sua === '' ? null : Number(d.sua),
  };
}

export function papelesTrabajo(empresa, proceso) {
  const ej = ejercicio(empresa);
  const mes = proceso.mes;
  const P = parametrosCalculo(empresa, proceso);
  const g = (m, cl, f = 'sf') => ej.meses[m][cl]?.[f] ?? 0;
  const sumCod = (m, codigos, f = 'sf') => r2(ej.hojas.filter((cl) => codigos.includes(codigoHoja(cl))).reduce((a, cl) => a + g(m, cl, f), 0));

  // 1. ISR — pagos provisionales mensuales y acumulados ENE-DIC
  const pfOriginal = r2(Number(empresa.perdidaFiscal) || 0);
  const factorPF = r4(P.inpc / (Number(empresa.inpcPerdida) || P.inpc));
  const pfAct = r2(pfOriginal * factorPF);
  const isr = [];
  let previos = 0;
  for (let m = 0; m <= mes; m++) {
    const ing = r2(sumCod(m, ['4101', '6401', '6402', '6601']) - sumCod(m, ['5102', '5103']));
    const uf = r2(ing * P.cu);
    const pf = r2(Math.min(uf, pfAct));
    const base = r2(uf - pf);
    const causado = r2(base * 0.3);
    isr.push({ mes: m, ing, uf, pf, base, causado, previos, aPagar: r2(causado - previos) });
    previos = causado;
  }

  // 2. IVA — pagos definitivos mensuales
  const iva = [];
  for (let m = 0; m <= mes; m++) {
    const tras = r2(g(m, K.IVA_TRAS, 'abo') - g(m, K.IVA_TRAS, 'car'));
    const acr = r2(g(m, K.IVA_ACR, 'car') - g(m, K.IVA_ACR, 'abo'));
    iva.push({ mes: m, tras, acr, saldo: r2(tras - acr) });
  }

  // 3. Seguridad social — mensual IMSS y bimestral RCV/INFONAVIT
  let imss = null;
  if (empresa.tieneTrabajadores) {
    const filas = [];
    for (let m = 0; m <= mes; m++) filas.push({ mes: m, ...seguridadSocialMes(ej, m) });
    const esperado = filas[mes].total;
    imss = { filas, esperado, declarado: P.sua, dif: P.sua === null ? null : r2(P.sua - esperado) };
  }

  // 6. Cierre fiscal (se calcula antes porque Fiscal usa el resultado fiscal)
  const resultadoReal = resultado(ej, { tipo: 'punto', mes });
  const desfase = r2(2 + (proceso.m2?.discrepancia ? 1250 : 0));
  const resultadoContable = r2(resultadoReal + desfase);
  const prom = (fn) => r2(Array.from({ length: mes + 1 }, (_, m) => fn(m)).reduce((a, b) => a + b, 0) / (mes + 1));
  const deudas = prom((m) => g(m, K.PROV) + g(m, K.ACRE) + g(m, K.IMP) + g(m, K.HIPO));
  const creditos = prom((m) => g(m, K.CLI1) + g(m, K.CLI2) + g(m, K.DEUD));
  const factorInfl = r4(P.inpc / (Number(empresa.inpcDiciembre) || P.inpc) - 1);
  const ajusteInfl = r2((deudas - creditos) * factorInfl);
  const factorAct = r4(P.inpc / (Number(empresa.inpcAdquisicion) || P.inpc));
  const depreciacion = [
    ['MOBILIARIO Y EQUIPO', K.MOB, 0.1],
    ['EQUIPO DE TRANSPORTE', K.TRANSP, 0.25],
    ['EQUIPO DE CÓMPUTO', K.COMPUTO, 0.3],
  ].map(([nombre, cl, tasa]) => {
    const moi = g(mes, cl);
    const contable = r2((moi * tasa * (mes + 1)) / 12);
    return { nombre, moi, tasa, contable, fiscal: r2(contable * factorAct) };
  });
  const depCont = r2(depreciacion.reduce((a, x) => a + x.contable, 0));
  const depFisc = r2(depreciacion.reduce((a, x) => a + x.fiscal, 0));
  const noDeducibles = r2(sumCod(mes, ['6201', '6202', '6203', '6204']) * 0.015);
  const resultadoFiscal = r2(resultadoContable + noDeducibles + ajusteInfl - depFisc);
  const ptu = r2(Math.max(0, resultadoFiscal) * 0.1);
  const cdv = {
    invIni: r2(ej.meses[0][K.INV]?.si ?? 0),
    compras: sumCod(mes, ['5101']),
    gastos: sumCod(mes, ['5104']),
    dev: sumCod(mes, ['4102', '4103']),
    invFin: g(mes, K.INV),
  };
  cdv.total = r2(cdv.invIni + cdv.compras + cdv.gastos - cdv.dev - cdv.invFin);

  // 4. Fiscal — pérdidas, CUFIN, CUCA
  const amortizada = isr[mes].pf;
  const factorCufin = r4(P.inpc / (Number(empresa.inpcDiciembre) || P.inpc));
  const cufinIni = r2(Number(empresa.cufinInicial) || 0);
  const ufin = r2(resultadoFiscal - isr[mes].causado - noDeducibles);
  const factorCuca = r4(P.inpc / (Number(empresa.inpcAportacion) || P.inpc));
  const fiscal = {
    perdidas: [{ ejercicio: 2023, original: pfOriginal, factor: factorPF, actualizada: pfAct, amortizada, remanente: r2(pfAct - amortizada) }],
    cufin: { inicial: cufinIni, factor: factorCufin, actualizada: r2(cufinIni * factorCufin), ufin, final: r2(cufinIni * factorCufin + ufin) },
    cuca: { capital: g(mes, K.CAPITAL), factor: factorCuca, saldo: r2(g(mes, K.CAPITAL) * factorCuca) },
  };

  // 5. Informativas — DIOT y pruebas globales de retención
  const baseIva = r2(g(mes, K.IVA_ACR, 'car') / 0.16);
  const diot = [
    ['PROVEEDORA INDUSTRIAL DEL NORTE', 'PIN0101011A1', 0.5],
    ['SERVICIOS LOGÍSTICOS DEL CENTRO', 'SLC0202022B2', 0.3],
    ['COMERCIAL DE INSUMOS MX', 'CIM0303033C3', 0.2],
  ].map(([nombre, rfc, p]) => ({ nombre, rfc, base: r2(baseIva * p), iva: r2(baseIva * p * 0.16) }));
  let sueldosAcum = 0;
  let retenidoAcum = 0;
  for (let m = 0; m <= mes; m++) {
    sueldosAcum += sueldosMes(ej, m);
    retenidoAcum += g(m, K.IMP, 'abo');
  }
  sueldosAcum = r2(sueldosAcum);
  retenidoAcum = r2(retenidoAcum);
  const tasaEfectiva = sueldosAcum ? retenidoAcum / sueldosAcum : 0;
  const informativas = {
    diot,
    retencion: { sueldos: sueldosAcum, retenido: retenidoAcum, tasa: tasaEfectiva, razonable: tasaEfectiva >= 0.08 && tasaEfectiva <= 0.2 },
  };

  const cierre = { resultadoReal, resultadoContable, desfase, noDeducibles, ajusteInfl, deudas, creditos, factorInfl, depreciacion, depCont, depFisc, resultadoFiscal, ptu, cdv, factorAct };

  return {
    parametros: P,
    isr,
    iva,
    imss,
    fiscal,
    informativas,
    cierre,
    resumen: {
      resultadoContable,
      cdv: cdv.total,
      ingresosAcum: isr[mes].ing,
      ivaTrasAcum: r2(iva.reduce((a, x) => a + x.tras, 0)),
      sueldosAcum,
    },
  };
}

// ---------------------------------------------------------------------------
// Módulo 4: checklist final y cruces automáticos
// ---------------------------------------------------------------------------

export function crucesM4(empresa, proceso, tol) {
  const ej = ejercicio(empresa);
  const mes = proceso.mes;
  const pt = papelesTrabajo(empresa, proceso);
  const er = estadoResultados(empresa, [{ tipo: 'rango', desde: 0, hasta: mes }]).totales;
  const bgRes = resultado(ej, { tipo: 'punto', mes });

  const c1 = { er: er.utilidad[0], m2: pt.resumen.resultadoContable, bg: bgRes };
  c1.dif = r2(Math.max(Math.abs(c1.m2 - c1.er), Math.abs(c1.bg - c1.er)));
  const c2 = { m2: pt.resumen.cdv, er: er.cdv[0] };
  c2.dif = r2(Math.abs(c2.m2 - c2.er));
  const balIng = r2(sumaCodigos(ej, { tipo: 'punto', mes }, ['4101', '6401', '6402', '6601']) - sumaCodigos(ej, { tipo: 'punto', mes }, ['5102', '5103']));
  const balIva = r2((ej.meses[mes][K.IVA_TRAS]?.sf ?? 0) - (ej.meses[0][K.IVA_TRAS]?.si ?? 0));
  const balSue = sumaCodigos(ej, { tipo: 'punto', mes }, ['6101', '6201']);
  const c3 = {
    papeles: r2(pt.resumen.ingresosAcum + pt.resumen.ivaTrasAcum + pt.resumen.sueldosAcum),
    balanza: r2(balIng + balIva + balSue),
    detalle: [
      ['INGRESOS ACUMULABLES', pt.resumen.ingresosAcum, balIng],
      ['IVA TRASLADADO ACUMULADO', pt.resumen.ivaTrasAcum, balIva],
      ['SUELDOS Y SALARIOS ACUMULADOS', pt.resumen.sueldosAcum, balSue],
    ],
  };
  c3.dif = r2(Math.abs(c3.papeles - c3.balanza));
  const maxDif = Math.max(c1.dif, c2.dif, c3.dif);
  return { c1, c2, c3, maxDif, tolerancia: tol, toleranciaOk: maxDif <= tol, ok: maxDif <= tol };
}

/** Proceso "histórico" para reconstruir cédulas de meses ya publicados. */
export function procesoHistorico(empresa, mes) {
  return {
    mes,
    m2: { datos: { coeficiente: empresa.coeficienteUtilidad || '0.1850', sua: empresa.tieneTrabajadores ? String(suaEjemplo(empresa, mes)) : '' }, discrepancia: false },
  };
}

export function resumenEjecutivo(empresa, proceso) {
  const ej = ejercicio(empresa);
  const mes = proceso.mes;
  const er = estadoResultados(empresa, [{ tipo: 'rango', desde: mes, hasta: mes }, { tipo: 'rango', desde: 0, hasta: mes }]).totales;
  const bg = balanceGeneral(empresa, [{ tipo: 'punto', mes }], 'GRUPO').totales;
  const pt = papelesTrabajo(empresa, proceso);
  const circulante = sumaCodigos(ej, { tipo: 'punto', mes }, cuentasDeGrupo('1100').map((c) => c.codigo));
  const pasivoCirc = sumaCodigos(ej, { tipo: 'punto', mes }, cuentasDeGrupo('2100').map((c) => c.codigo));
  return {
    ventasMes: er.ventasNetas[0],
    ventasAcum: er.ventasNetas[1],
    utilidadMes: er.utilidad[0],
    utilidadAcum: er.utilidad[1],
    margen: er.ventasNetas[1] ? er.utilidad[1] / er.ventasNetas[1] : 0,
    activo: bg.activo[0],
    pasivo: bg.pasivo[0],
    capital: bg.capital[0],
    liquidez: pasivoCirc ? circulante / pasivoCirc : 0,
    isrPagar: pt.isr[mes].aPagar,
    ivaSaldo: pt.iva[mes].saldo,
    imss: pt.imss ? pt.imss.esperado : null,
    ptu: pt.cierre.ptu,
    cruces: crucesM4(empresa, proceso, 5),
  };
}
