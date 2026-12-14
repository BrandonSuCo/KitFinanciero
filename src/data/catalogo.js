// Catálogo general de cuentas precargado (transcrito de la imagen compartida).
// Estructura digital de 16 dígitos = 4 niveles de 4 dígitos:
//   N1 RUBRO      (4 dígitos + 12 ceros)  ej. 1000-0000-0000-0000
//   N2 GRUPO      (+4 dígitos + 8 ceros)  ej. 1000-1100-0000-0000
//   N3 CUENTA     (+4 dígitos + 4 ceros)  ej. 1000-1100-1102-0000
//   N4 SUBCUENTA  (16 dígitos)            ej. 1000-1100-1102-0001

const BASE = [
  ['1000', 'ACTIVO'],
  ['1100', 'ACTIVO CIRCULANTE'],
  ['1101', 'CAJA'],
  ['1102', 'BANCOS'],
  ['1103', 'CLIENTES'],
  ['1104', 'MERCANCÍAS / INVENTARIOS'],
  ['1105', 'DOCUMENTOS POR COBRAR'],
  ['1106', 'DEUDORES DIVERSOS'],
  ['1107', 'IVA ACREDITABLE PAGADO'],
  ['1108', 'IVA POR ACREDITAR'],
  ['1109', 'IVA A FAVOR'],
  ['1200', 'ACTIVO FIJO'],
  ['1201', 'TERRENO'],
  ['1202', 'MOBILIARIO Y EQUIPO'],
  ['1203', 'EQUIPO DE TRANSPORTE'],
  ['1204', 'EDIFICIO'],
  ['1205', 'DEPÓSITOS EN GARANTÍA'],
  ['1206', 'EQUIPO DE CÓMPUTO'],
  ['1300', 'ACTIVO DIFERIDO'],
  ['1301', 'GASTOS DE INSTALACIÓN'],
  ['1302', 'PAPELERÍA Y ÚTILES DE OFICINA'],
  ['1303', 'RENTAS PAGADAS POR ADELANTADO', 'EN LA IMAGEN ORIGINAL APARECÍA CON LA CLAVE 1302 (DUPLICADA). SE RENUMERÓ A 1303.'],
  ['1304', 'SEGUROS PAGADOS POR ADELANTADO', 'EN LA IMAGEN ORIGINAL APARECÍA CON LA CLAVE 1303. SE RECORRIÓ A 1304.'],
  ['2000', 'PASIVO'],
  ['2100', 'PASIVO CIRCULANTE'],
  ['2101', 'DOCUMENTOS POR PAGAR'],
  ['2102', 'PROVEEDORES'],
  ['2103', 'ACREEDORES DIVERSOS'],
  ['2104', 'SUELDOS POR PAGAR'],
  ['2105', 'IMPUESTOS POR PAGAR'],
  ['2106', 'IVA POR PAGAR'],
  ['2107', 'IVA TRASLADADO COBRADO'],
  ['2108', 'IVA POR TRASLADAR'],
  ['2200', 'PASIVO FIJO'],
  ['2201', 'HIPOTECAS POR PAGAR'],
  ['2300', 'PASIVO DIFERIDO'],
  ['2301', 'RENTAS COBRADAS POR ANTICIPADO'],
  ['2302', 'INTERESES COBRADOS POR ANTICIPADO'],
  ['3000', 'CAPITAL CONTABLE'],
  ['3100', 'CAPITAL CONTRIBUIDO'],
  ['3101', 'CAPITAL SOCIAL'],
  ['3200', 'CAPITAL GANADO'],
  ['3201', 'UTILIDADES DEL EJERCICIO'],
  ['3202', 'PÉRDIDAS DEL EJERCICIO'],
  ['4000', 'CUENTAS DE INGRESO'],
  ['4100', 'CUENTAS DE RESULTADOS ACREEDORAS'],
  ['4101', 'VENTAS'],
  ['4102', 'DEVOLUCIONES SOBRE COMPRAS'],
  ['4103', 'REBAJAS SOBRE COMPRAS'],
  ['5000', 'CUENTAS DE COSTOS'],
  ['5100', 'CUENTAS DE RESULTADOS DEUDORAS'],
  ['5101', 'COMPRAS'],
  ['5102', 'DEVOLUCIONES SOBRE VENTAS'],
  ['5103', 'REBAJAS SOBRE VENTAS'],
  ['5104', 'GASTOS DE COMPRA'],
  ['6000', 'GASTOS DE OPERACIÓN'],
  ['6100', 'GASTOS DE VENTA'],
  ['6101', 'SUELDOS Y SALARIOS'],
  ['6102', 'ENERGÍA ELÉCTRICA'],
  ['6103', 'PAPELERÍA Y ARTÍCULOS DE OFICINA'],
  ['6104', 'SEGUROS Y FIANZAS'],
  ['6200', 'GASTOS DE ADMINISTRACIÓN'],
  ['6201', 'SUELDOS Y SALARIOS'],
  ['6202', 'ENERGÍA ELÉCTRICA'],
  ['6203', 'PAPELERÍA Y ARTÍCULOS DE OFICINA'],
  ['6204', 'SEGUROS Y FIANZAS'],
  ['6300', 'GASTOS FINANCIEROS'],
  ['6301', 'INTERESES A CARGO'],
  ['6302', 'COMISIONES BANCARIAS'],
  ['6400', 'PRODUCTOS FINANCIEROS'],
  ['6401', 'INTERESES A FAVOR'],
  ['6402', 'UTILIDAD CAMBIARIA'],
  ['6500', 'OTROS GASTOS'],
  ['6501', 'PÉRDIDA EN VENTA DE MOBILIARIO'],
  ['6502', 'PÉRDIDA EN VENTA DE ACCIONES'],
  ['6600', 'OTROS PRODUCTOS'],
  ['6601', 'COMISIONES COBRADAS'],
  ['6602', 'GANANCIA EN VENTA Y/O BAJA DE MAQUINARIA Y EQUIPO'],
  ['7000', 'CUENTAS PUENTE'],
  ['7001', 'PÉRDIDAS Y GANANCIAS'],
];

export function nivelCodigo(c) {
  if (c.endsWith('000')) return 1;
  if (c.endsWith('00')) return 2;
  return 3;
}

/** Naturaleza contable por código de 4 dígitos: D = deudora, A = acreedora. */
export function naturaleza(codigo) {
  if (codigo === '3202') return 'D'; // pérdidas: complementaria de capital
  const r = codigo[0];
  if (r === '1' || r === '5' || r === '7') return 'D';
  if (r === '2' || r === '3' || r === '4') return 'A';
  const g = codigo.slice(0, 2);
  if (g === '64' || g === '66') return 'A';
  return 'D';
}

export const CATALOGO_BASE = BASE.map(([codigo, nombre, nota]) => ({
  codigo,
  nombre,
  nota,
  nivel: nivelCodigo(codigo),
  naturaleza: naturaleza(codigo),
}));

export const CATALOGO_MAP = Object.fromEntries(CATALOGO_BASE.map((c) => [c.codigo, c]));

export const NIVELES = {
  1: { nombre: 'RUBRO', corto: 'N1' },
  2: { nombre: 'GRUPO', corto: 'N2' },
  3: { nombre: 'CUENTA', corto: 'N3' },
  4: { nombre: 'SUBCUENTA', corto: 'N4' },
};

/** Forma la clave digital de 16 dígitos a partir del código de 4 dígitos (+ subcuenta opcional). */
export function clave16(codigo, sub = 0) {
  const n1 = codigo[0] + '000';
  const n2 = codigo.slice(0, 2) + '00';
  const niv = nivelCodigo(codigo);
  if (niv === 1) return n1 + '000000000000';
  if (niv === 2) return n1 + n2 + '00000000';
  return n1 + n2 + codigo + String(sub).padStart(4, '0');
}

export const bloques = (clave) => [clave.slice(0, 4), clave.slice(4, 8), clave.slice(8, 12), clave.slice(12, 16)];
export const fmtClave = (clave) => bloques(clave).join('-');

export function nivelClave(clave) {
  const b = bloques(clave);
  if (b[1] === '0000') return 1;
  if (b[2] === '0000') return 2;
  if (b[3] === '0000') return 3;
  return 4;
}

/** Código de 4 dígitos que representa la clave en su nivel (N4 regresa el código de su cuenta N3). */
export function codigoDeClave(clave) {
  const n = nivelClave(clave);
  const b = bloques(clave);
  return n === 1 ? b[0] : n === 2 ? b[1] : b[2];
}

export const naturalezaClave = (clave) => naturaleza(codigoDeClave(clave));
export const rubroDeClave = (clave) => clave[0];

/** Clave del padre inmediato. */
export function padreClave(clave) {
  const n = nivelClave(clave);
  if (n === 4) return clave.slice(0, 12) + '0000';
  if (n === 3) return clave.slice(0, 8) + '00000000';
  if (n === 2) return clave.slice(0, 4) + '000000000000';
  return null;
}

/** Validación de estructura (pre-módulo): 4 niveles de 4 dígitos, rubros 1-9 en orden y claves únicas. */
export function validarEstructuraCatalogo(lista = CATALOGO_BASE) {
  const claves = lista.map((c) => clave16(c.codigo));
  const formato = claves.every((k) => /^\d{16}$/.test(k));
  const rubros = lista.filter((c) => c.nivel === 1).map((c) => Number(c.codigo[0]));
  const orden = rubros.every((r, i) => r >= 1 && r <= 9 && (i === 0 || r > rubros[i - 1]));
  const unicas = new Set(lista.map((c) => c.codigo)).size === lista.length;
  const jerarquia = lista.every((c) => c.nivel === 1 || lista.some((p) => p.codigo === (c.nivel === 2 ? c.codigo[0] + '000' : c.codigo.slice(0, 2) + '00')));
  return { formato, orden, unicas, jerarquia, total: lista.length, correcciones: lista.filter((c) => c.nota) };
}

export const RUBRO_ESTILO = {
  1: { bg: '#f3eadf', border: '#dcc8af', text: '#5b4329', label: 'ACTIVO' },
  2: { bg: '#dce6f3', border: '#b5c8e3', text: '#1e3a5f', label: 'PASIVO' },
  3: { bg: '#f1dde5', border: '#dcb3c5', text: '#6b2140', label: 'CAPITAL' },
  4: { bg: '#e3efd9', border: '#c4dcae', text: '#2f5317', label: 'INGRESOS' },
  5: { bg: '#e3efd9', border: '#c4dcae', text: '#2f5317', label: 'COSTOS' },
  6: { bg: '#e3efd9', border: '#c4dcae', text: '#2f5317', label: 'GASTOS' },
  7: { bg: '#d9ece6', border: '#a9d2c4', text: '#1f4d40', label: 'PUENTE' },
};

/** Subcuentas analíticas (N4) que trae por defecto cada empresa. */
export const SUBCUENTAS_DEFAULT = [
  { codigo: '1102', sub: 1, nombre: 'BBVA MÉXICO CTA. 0123' },
  { codigo: '1102', sub: 2, nombre: 'BANORTE CTA. 4567' },
  { codigo: '1103', sub: 1, nombre: 'GRUPO COMERCIAL OMEGA' },
  { codigo: '1103', sub: 2, nombre: 'DISTRIBUIDORA DEL CENTRO' },
].map((s) => ({ clave: clave16(s.codigo, s.sub), nombre: s.nombre }));

/** Cuentas que vienen en el archivo de balanza pero no existen en el catálogo de la empresa. */
export const DESCRIPCIONES_ARCHIVO = {
  [clave16('1102', 3)]: 'SANTANDER CTA. 8910',
};
