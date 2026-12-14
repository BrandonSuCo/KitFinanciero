import { SUBCUENTAS_DEFAULT } from './catalogo';
import { suaEjemplo } from '../lib/contabilidad';

// ---------------------------------------------------------------------------
// Roles y permisos (solo existen estos 5 roles, un perfil por rol)
// ---------------------------------------------------------------------------

export const ROLES = {
  SA: { nombre: 'SUPERADMINISTRADOR', corto: 'SA', color: 'bg-violet-100 text-violet-800 border-violet-300', desc: 'CONTROL TOTAL: ALTA DE EMPRESAS, PARÁMETROS, CAPTURA, REVISIÓN Y PUBLICACIÓN.' },
  SOCIO: { nombre: 'SOCIO', corto: 'SOCIO', color: 'bg-amber-100 text-amber-800 border-amber-300', desc: 'APRUEBA LA REVISIÓN Y AUTORIZA LA EMISIÓN Y PUBLICACIÓN DE CÉDULAS AL CLIENTE.' },
  ASESOR: { nombre: 'ASESOR', corto: 'ASESOR', color: 'bg-sky-100 text-sky-800 border-sky-300', desc: 'SUPERVISA: REVISA LA CAPTURA, APRUEBA O DEVUELVE CON OBSERVACIONES Y DEFINE FORMATOS.' },
  CONTADOR: { nombre: 'CONTADOR', corto: 'CONTADOR', color: 'bg-emerald-100 text-emerald-800 border-emerald-300', desc: 'OPERATIVO: CARGA BALANZA (M1), PAPELES DE TRABAJO (M2), GENERA ESTADOS (M3) Y CHECKLIST (M4).' },
  CLIENTE: { nombre: 'CLIENTE', corto: 'CLIENTE', color: 'bg-slate-100 text-slate-700 border-slate-300', desc: 'CONSULTA EL CATÁLOGO DE CÉDULAS Y DESCARGA LAS CÉDULAS AUTORIZADAS.' },
};

export const PERMISOS = [
  { key: 'gestionarEmpresas', label: 'ALTA / EDICIÓN DE EMPRESAS Y ACCESO DEL CLIENTE', roles: ['SA'] },
  { key: 'parametros', label: 'PARÁMETROS DEL SISTEMA (TOLERANCIA, PLANTILLAS)', roles: ['SA'] },
  { key: 'verCatalogo', label: 'CONSULTAR CATÁLOGO PRECARGADO', roles: ['SA', 'SOCIO', 'ASESOR', 'CONTADOR'] },
  { key: 'capturar', label: 'M1 CARGAR / VALIDAR BALANZA · M2 GENERAR PAPELES', roles: ['SA', 'CONTADOR'] },
  { key: 'enviarRevision', label: 'ENVIAR A REVISIÓN (ROL SUPERIOR)', roles: ['SA', 'CONTADOR'] },
  { key: 'aprobar', label: 'APROBAR O DEVOLVER EL PROCESO', roles: ['SA', 'SOCIO', 'ASESOR'] },
  { key: 'generarEF', label: 'M3 GENERAR ESTADOS FINANCIEROS', roles: ['SA', 'SOCIO', 'ASESOR', 'CONTADOR'] },
  { key: 'formatoSupervisor', label: 'M3 CREAR FORMATO DE SUPERVISOR / GERENTE', roles: ['SA', 'SOCIO', 'ASESOR'] },
  { key: 'checklist', label: 'M4 EJECUTAR CRUCES Y CHECKLIST FINAL', roles: ['SA', 'SOCIO', 'ASESOR', 'CONTADOR'] },
  { key: 'publicar', label: 'AUTORIZAR Y PUBLICAR EN CATÁLOGO DE CÉDULAS', roles: ['SA', 'SOCIO'] },
  { key: 'nuevoPeriodo', label: 'INICIAR SIGUIENTE PERIODO', roles: ['SA', 'CONTADOR'] },
  { key: 'cedulas', label: 'CONSULTAR / DESCARGAR CÉDULAS AUTORIZADAS', roles: ['SA', 'SOCIO', 'ASESOR', 'CONTADOR', 'CLIENTE'] },
];

const MAPA_PERMISOS = Object.fromEntries(PERMISOS.map((p) => [p.key, p.roles]));
export const puede = (rol, accion) => !!MAPA_PERMISOS[accion]?.includes(rol);

// "Base de datos" de usuarios: un perfil por rol. Contraseña de demostración para todos: KIT2026
export const USUARIOS = [
  { id: 'u-sa', usuario: 'SUPERADMIN', password: 'KIT2026', rol: 'SA', nombre: 'ING. FERNANDO ÁVILA CASTRO', puesto: 'ADMINISTRADOR DEL SISTEMA' },
  { id: 'u-socio', usuario: 'SOCIO', password: 'KIT2026', rol: 'SOCIO', nombre: 'C.P.C. ALEJANDRA MORALES RÍOS', puesto: 'SOCIA DIRECTORA' },
  { id: 'u-asesor', usuario: 'ASESOR', password: 'KIT2026', rol: 'ASESOR', nombre: 'L.C. RICARDO VEGA SOLÍS', puesto: 'ASESOR SENIOR' },
  { id: 'u-contador', usuario: 'CONTADOR', password: 'KIT2026', rol: 'CONTADOR', nombre: 'C.P. DANIELA RUIZ OCHOA', puesto: 'CONTADORA OPERATIVA' },
  { id: 'u-cliente', usuario: 'CLIENTE', password: 'KIT2026', rol: 'CLIENTE', nombre: 'LIC. MARCO ANTONIO LEAL', puesto: 'DIRECTOR DE FINANZAS (CLIENTE)' },
];

export const usuarioPorId = (id) => USUARIOS.find((u) => u.id === id);
export const usuarioPorRol = (rol) => USUARIOS.find((u) => u.rol === rol);

/** Firmas que "se jalan de la BD de usuarios" (corrección: ya no se capturan en el formulario). */
export const firmas = () => ({
  elaboro: usuarioPorRol('CONTADOR'),
  reviso: usuarioPorRol('ASESOR'),
  autorizo: usuarioPorRol('SOCIO'),
});

export const TIPOS_SOCIEDAD = ['S.A. DE C.V.', 'S. DE R.L. DE C.V.', 'S.A.P.I. DE C.V.', 'S.A.S.', 'S.C.', 'PERSONA FÍSICA'];

export const PLANTILLAS = {
  'S.A. DE C.V.': 'PLANTILLA PM · RÉGIMEN GENERAL DE LEY (S.A.)',
  'S. DE R.L. DE C.V.': 'PLANTILLA PM · RÉGIMEN GENERAL DE LEY (S. DE R.L.)',
  'S.A.P.I. DE C.V.': 'PLANTILLA PM · RÉGIMEN GENERAL (S.A.P.I.)',
  'S.A.S.': 'PLANTILLA PM · S.A.S. RÉGIMEN GENERAL',
  'S.C.': 'PLANTILLA PM · SOCIEDAD CIVIL (PERSONAS MORALES CON FINES NO LUCRATIVOS)',
  'PERSONA FÍSICA': 'PLANTILLA PF · ACTIVIDAD EMPRESARIAL Y PROFESIONAL',
};

export const TIPOS_CEDULA = {
  RESUMEN: 'RESUMEN EJECUTIVO MENSUAL',
  EF: 'ESTADOS FINANCIEROS',
  ISR: 'CÉDULA DE PAGO PROVISIONAL ISR',
  IVA: 'CÉDULA DE PAGO DEFINITIVO IVA',
  IMSS: 'CÉDULA DE CUOTAS IMSS / INFONAVIT',
  CHECKLIST: 'CHECKLIST FINAL DE CONTROL DE CALIDAD',
};

export const tiposCedulaEmpresa = (empresa) => Object.keys(TIPOS_CEDULA).filter((t) => t !== 'IMSS' || empresa.tieneTrabajadores);

export const COLORES_FORMATO = {
  AZUL: { primario: '#1e3a8a', suave: '#eff6ff', nombre: 'AZUL INSTITUCIONAL' },
  VERDE: { primario: '#166534', suave: '#f0fdf4', nombre: 'VERDE' },
  GRIS: { primario: '#334155', suave: '#f8fafc', nombre: 'GRIS GRAFITO' },
  VINO: { primario: '#7f1d1d', suave: '#fef2f2', nombre: 'VINO' },
};

export const DETALLES_FORMATO = {
  GRUPO: 'RESUMIDO (POR GRUPO)',
  CUENTA: 'POR CUENTA',
  SUBCUENTA: 'ANALÍTICO (CUENTAS Y SUBCUENTAS)',
};

export const ANIO = 2026;

// ---------------------------------------------------------------------------
// Estado inicial de demostración
// ---------------------------------------------------------------------------

export function procesoVacio(mes, escenario = 'LIMPIO') {
  return {
    mes,
    estado: 'CAPTURA',
    escenario,
    m1: { archivo: null, version: null, fechaCarga: null, guardada: false },
    m2: { plantilla: false, datos: {}, generados: false, discrepancia: false, requiereRecalculo: false },
    m3: { origen: null, formato: null, alcance: 'MENSUAL', desde: 0, hasta: mes, generados: false },
    m4: { ejecutado: false, ok: null, fecha: null },
    observaciones: [],
  };
}

const iso = (y, m, d, h = 10) => new Date(y, m, d, h, 0, 0).toISOString();

function cedulasHasta(empresa, ultimoMes) {
  const lista = [];
  for (let mes = 0; mes <= ultimoMes; mes++) {
    for (const tipo of tiposCedulaEmpresa(empresa)) {
      lista.push({ id: `${empresa.id}-${mes}-${tipo}`, mes, anio: ANIO, tipo, publicada: iso(ANIO, mes + 1, 12), autorizo: 'u-socio' });
    }
  }
  return lista;
}

function empresa(base) {
  const e = {
    regimen: 'RÉGIMEN GENERAL DE LEY PERSONAS MORALES',
    inpc: '140.4050',
    inpcDiciembre: '136.1580',
    inpcAdquisicion: '128.3630',
    inpcAportacion: '98.2730',
    inpcPerdida: '128.3630',
    coeficienteUtilidad: '',
    perdidaFiscal: 0,
    cufinInicial: 0,
    movSantander: false,
    subcuentas: SUBCUENTAS_DEFAULT,
    conceptos: {},
    formatoEF: null,
    cedulas: [],
    creada: iso(2025, 11, 15),
    ...base,
  };
  return e;
}

/** Alta de empresa desde el CRUD del SA (los datos contables se simulan de forma determinista). */
export function nuevaEmpresa(datos) {
  const id = `emp-${Date.now().toString(36)}`;
  let h = 0;
  for (const ch of datos.rfc) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const e = empresa({ ...datos, id, escala: Math.round((0.5 + (h % 130) / 100) * 100) / 100, creada: new Date().toISOString() });
  e.proceso = procesoVacio(Number(datos.mes ?? 9), 'LIMPIO');
  delete e.mes;
  return e;
}

export const FORMATOS_SUPERVISOR = [
  { id: 'fs-1', nombre: 'FORMATO EJECUTIVO DEL DESPACHO', color: 'AZUL', detalle: 'GRUPO', firmas: true, leyenda: 'CIFRAS EXPRESADAS EN PESOS MEXICANOS', creadoPor: 'u-socio' },
  { id: 'fs-2', nombre: 'FORMATO NIF ANALÍTICO', color: 'GRIS', detalle: 'SUBCUENTA', firmas: true, leyenda: 'CIFRAS EXPRESADAS EN PESOS MEXICANOS · NIF SERIE B', creadoPor: 'u-asesor' },
];

export function crearEstadoInicial() {
  const mes = 9; // OCTUBRE 2026 (cierre en noviembre)

  // 1) TECH SOLUTIONS: inicia en CAPTURA con balanza con incidencias → flujo completo desde cero
  const e1 = empresa({
    id: 'emp1',
    nombre: 'TECH SOLUTIONS S.A. DE C.V.',
    rfc: 'TSO120304AB1',
    tipoSociedad: 'S.A. DE C.V.',
    tieneTrabajadores: true,
    clienteAcceso: true,
    escala: 1,
    movSantander: true,
    perdidaFiscal: 350000,
    cufinInicial: 1850000,
  });
  e1.proceso = procesoVacio(mes, 'INCIDENCIAS');
  e1.cedulas = cedulasHasta(e1, mes - 1);

  // 2) INDUSTRIAS ALFA: APROBADO → generar estados, checklist y publicar (SOCIO)
  const e2 = empresa({
    id: 'emp2',
    nombre: 'INDUSTRIAS ALFA S. DE R.L. DE C.V.',
    rfc: 'IAL980102CD2',
    tipoSociedad: 'S. DE R.L. DE C.V.',
    tieneTrabajadores: true,
    clienteAcceso: true,
    escala: 1.6,
    perdidaFiscal: 0,
    cufinInicial: 3200000,
    formatoEF: { nombre: 'FORMATO INDUSTRIAS ALFA', color: 'VERDE', detalle: 'CUENTA', firmas: true, leyenda: 'CIFRAS EXPRESADAS EN PESOS MEXICANOS' },
  });
  e2.proceso = {
    ...procesoVacio(mes),
    estado: 'APROBADO',
    m1: { archivo: 'BALANZA_OCTUBRE_2026_IALFA.XLSX', version: 'LIMPIO', fechaCarga: iso(2026, 10, 4), guardada: true },
    m2: { plantilla: true, datos: { coeficiente: '0.2150', sua: String(suaEjemplo(e2, mes)) }, generados: true, discrepancia: false, requiereRecalculo: false },
  };
  e2.cedulas = cedulasHasta(e2, mes - 1);

  // 3) SERVICIOS GENERALES DEL NORTE: EN REVISIÓN, con discrepancia oculta que detecta el M4
  const e3 = empresa({
    id: 'emp3',
    nombre: 'SERVICIOS GENERALES DEL NORTE S.A.P.I. DE C.V.',
    rfc: 'SGN050607EF3',
    tipoSociedad: 'S.A.P.I. DE C.V.',
    tieneTrabajadores: false,
    clienteAcceso: false,
    escala: 0.7,
    perdidaFiscal: 120000,
    cufinInicial: 950000,
  });
  e3.proceso = {
    ...procesoVacio(mes),
    estado: 'EN_REVISION',
    m1: { archivo: 'BALANZA_OCT26_SGN.XLSX', version: 'LIMPIO', fechaCarga: iso(2026, 10, 5), guardada: true },
    m2: { plantilla: true, datos: { coeficiente: '0.1720' }, generados: true, discrepancia: true, requiereRecalculo: false },
  };
  e3.cedulas = cedulasHasta(e3, mes - 1);

  // 4) COMERCIALIZADORA DEL BAJÍO: PUBLICADO → flujo terminado, listo para iniciar NOVIEMBRE
  const e4 = empresa({
    id: 'emp4',
    nombre: 'COMERCIALIZADORA DEL BAJÍO S.A.S.',
    rfc: 'CBA150910GH4',
    tipoSociedad: 'S.A.S.',
    tieneTrabajadores: true,
    clienteAcceso: false,
    escala: 0.45,
    coeficienteUtilidad: '0.1430',
    perdidaFiscal: 0,
    cufinInicial: 410000,
    formatoEF: { nombre: 'FORMATO BAJÍO', color: 'VINO', detalle: 'CUENTA', firmas: true, leyenda: 'CIFRAS EXPRESADAS EN PESOS MEXICANOS' },
  });
  e4.proceso = {
    ...procesoVacio(mes),
    estado: 'PUBLICADO',
    m1: { archivo: 'BALANZA_OCTUBRE_2026_CBA.XLSX', version: 'LIMPIO', fechaCarga: iso(2026, 10, 3), guardada: true },
    m2: { plantilla: true, datos: { sua: String(suaEjemplo(e4, mes)) }, generados: true, discrepancia: false, requiereRecalculo: false },
    m3: { origen: 'CLIENTE', formato: e4.formatoEF, alcance: 'MENSUAL', desde: 0, hasta: mes, generados: true },
    m4: { ejecutado: true, ok: true, fecha: iso(2026, 10, 9) },
  };
  e4.cedulas = cedulasHasta(e4, mes);

  const bitacora = [
    { id: 'b1', fecha: iso(2026, 10, 3, 9), usuarioId: 'u-contador', empresaId: 'emp4', accion: 'BALANZA VALIDADA Y GUARDADA', detalle: 'OCTUBRE 2026' },
    { id: 'b2', fecha: iso(2026, 10, 3, 13), usuarioId: 'u-contador', empresaId: 'emp4', accion: 'ENVIADO A REVISIÓN', detalle: '' },
    { id: 'b3', fecha: iso(2026, 10, 4, 11), usuarioId: 'u-contador', empresaId: 'emp2', accion: 'BALANZA VALIDADA Y GUARDADA', detalle: 'OCTUBRE 2026' },
    { id: 'b4', fecha: iso(2026, 10, 4, 17), usuarioId: 'u-contador', empresaId: 'emp2', accion: 'PAPELES DE TRABAJO GENERADOS', detalle: '6 PESTAÑAS' },
    { id: 'b5', fecha: iso(2026, 10, 5, 10), usuarioId: 'u-asesor', empresaId: 'emp4', accion: 'PROCESO APROBADO', detalle: '' },
    { id: 'b6', fecha: iso(2026, 10, 5, 12), usuarioId: 'u-contador', empresaId: 'emp2', accion: 'ENVIADO A REVISIÓN', detalle: '' },
    { id: 'b7', fecha: iso(2026, 10, 6, 9), usuarioId: 'u-contador', empresaId: 'emp3', accion: 'BALANZA VALIDADA Y GUARDADA', detalle: 'OCTUBRE 2026' },
    { id: 'b8', fecha: iso(2026, 10, 6, 16), usuarioId: 'u-contador', empresaId: 'emp3', accion: 'ENVIADO A REVISIÓN', detalle: '' },
    { id: 'b9', fecha: iso(2026, 10, 8, 10), usuarioId: 'u-asesor', empresaId: 'emp2', accion: 'PROCESO APROBADO', detalle: 'MÓDULOS 3 Y 4 DESBLOQUEADOS' },
    { id: 'b10', fecha: iso(2026, 10, 9, 18), usuarioId: 'u-socio', empresaId: 'emp4', accion: 'RESUMEN EJECUTIVO PUBLICADO', detalle: 'OCTUBRE 2026 · 6 CÉDULAS' },
  ];

  return {
    version: 3,
    parametros: { tolerancia: 5, anio: ANIO },
    empresas: [e1, e2, e3, e4],
    formatosSupervisor: FORMATOS_SUPERVISOR,
    bitacora,
  };
}
