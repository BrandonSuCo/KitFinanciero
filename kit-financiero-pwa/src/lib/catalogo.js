// Utilidades de presentación de la clave digital (la lógica contable vive en la API).

export const bloques = (clave) => [clave.slice(0, 4), clave.slice(4, 8), clave.slice(8, 12), clave.slice(12, 16)];
export const fmtClave = (clave) => bloques(clave).join('-');

export function nivelClave(clave) {
  const b = bloques(clave);
  if (b[1] === '0000') return 1;
  if (b[2] === '0000') return 2;
  if (b[3] === '0000') return 3;
  return 4;
}

export function padreClave(clave) {
  const n = nivelClave(clave);
  if (n === 4) return clave.slice(0, 12) + '0000';
  if (n === 3) return clave.slice(0, 8) + '00000000';
  if (n === 2) return clave.slice(0, 4) + '000000000000';
  return null;
}

export const NIVELES = {
  1: { nombre: 'RUBRO', corto: 'N1' },
  2: { nombre: 'GRUPO', corto: 'N2' },
  3: { nombre: 'CUENTA', corto: 'N3' },
  4: { nombre: 'SUBCUENTA', corto: 'N4' },
};

export const RUBRO_ESTILO = {
  1: { bg: '#f3eadf', text: '#5b4329' },
  2: { bg: '#dce6f3', text: '#1e3a5f' },
  3: { bg: '#f1dde5', text: '#6b2140' },
  4: { bg: '#e3efd9', text: '#2f5317' },
  5: { bg: '#e3efd9', text: '#2f5317' },
  6: { bg: '#e3efd9', text: '#2f5317' },
  7: { bg: '#d9ece6', text: '#1f4d40' },
};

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

export const ROLES = {
  SA: { nombre: 'SUPERADMINISTRADOR', color: 'bg-violet-100 text-violet-800 border-violet-300' },
  SOCIO: { nombre: 'SOCIO', color: 'bg-amber-100 text-amber-800 border-amber-300' },
  ASESOR: { nombre: 'ASESOR', color: 'bg-sky-100 text-sky-800 border-sky-300' },
  CONTADOR: { nombre: 'CONTADOR', color: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
  CLIENTE: { nombre: 'CLIENTE', color: 'bg-slate-100 text-slate-700 border-slate-300' },
};

export const ESTADOS = {
  CAPTURA: { label: 'CAPTURA', clase: 'bg-slate-100 text-slate-700 border-slate-300', dot: 'bg-slate-400' },
  EN_REVISION: { label: 'EN REVISIÓN', clase: 'bg-amber-100 text-amber-800 border-amber-300', dot: 'bg-amber-500' },
  APROBADO: { label: 'APROBADO', clase: 'bg-emerald-100 text-emerald-800 border-emerald-300', dot: 'bg-emerald-500' },
  PUBLICADO: { label: 'PUBLICADO', clase: 'bg-blue-100 text-blue-800 border-blue-300', dot: 'bg-blue-600' },
};
