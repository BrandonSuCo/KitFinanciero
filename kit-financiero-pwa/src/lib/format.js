export const MESES = ['ENERO', 'FEBRERO', 'MARZO', 'ABRIL', 'MAYO', 'JUNIO', 'JULIO', 'AGOSTO', 'SEPTIEMBRE', 'OCTUBRE', 'NOVIEMBRE', 'DICIEMBRE'];

/** Nombre del mes (1-12, como lo maneja la API). */
export const mesNombre = (m) => MESES[m - 1] ?? '';

const nf = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const money = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  const v = r2(n);
  return (v < 0 ? '-$ ' : '$ ') + nf.format(Math.abs(v));
};

/** Formato contable: negativos entre paréntesis, ceros como guion. */
export const contable = (n) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '—';
  const v = r2(n);
  if (v === 0) return '-';
  return v < 0 ? `(${nf.format(Math.abs(v))})` : nf.format(v);
};

export const num = (n) => (n === null || n === undefined || Number.isNaN(Number(n)) ? '' : nf.format(r2(n)));
export const pct = (n, d = 2) => `${(Number(n) * 100).toFixed(d)} %`;

export const fechaHora = (iso) =>
  iso
    ? new Date(iso)
        .toLocaleString('es-MX', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        .toUpperCase()
        .replace(/\./g, '')
    : '—';

export const fecha = (iso) =>
  iso ? new Date(iso).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase().replace(/\./g, '') : '—';
