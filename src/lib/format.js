export const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];
export const MESES_CORTOS = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];

const nf = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Redondeo a centavos. */
export const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/** $ 1,234.56  /  -$ 1,234.56 */
export const money = (n) => {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const v = r2(n);
  return (v < 0 ? '-$ ' : '$ ') + nf.format(Math.abs(v));
};

/** Formato contable para estados financieros: negativos entre paréntesis. */
export const contable = (n) => {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  const v = r2(n);
  if (v === 0) return '-';
  return v < 0 ? `(${nf.format(Math.abs(v))})` : nf.format(v);
};

export const num = (n) => (n === null || n === undefined || Number.isNaN(n) ? '' : nf.format(r2(n)));

export const pct = (n, d = 2) => `${(Number(n) * 100).toFixed(d)} %`;

export const up = (s) => (s ?? '').toString().toUpperCase();

export const periodoLabel = (mes, anio) => `${MESES[mes]} ${anio}`;

export const fechaHora = (iso) => {
  const d = new Date(iso);
  return d
    .toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    .toUpperCase()
    .replace(/\./g, '');
};

export const fecha = (iso) =>
  new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase().replace(/\./g, '');

export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/** Descarga real de un archivo CSV (abre en Excel). */
export function descargarCSV(nombre, filas) {
  const csv = filas
    .map((f) => f.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre.toUpperCase().replace(/\s+/g, '_');
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
