import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, CircleX, Info, TriangleAlert, X, LoaderCircle } from 'lucide-react';
import { useStore } from '../store';
import { ESTADOS } from '../lib/flujo';
import { ROLES } from '../data/seed';
import { bloques } from '../data/catalogo';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

const VARIANTES = {
  primary: 'bg-blue-900 hover:bg-blue-800 text-white shadow-sm',
  secondary: 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-300',
  success: 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-sm',
  danger: 'bg-red-600 hover:bg-red-500 text-white shadow-sm',
  warning: 'bg-amber-500 hover:bg-amber-400 text-white shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100',
  dark: 'bg-slate-800 hover:bg-slate-700 text-white',
};
const TAMANOS = { sm: 'px-3 py-1.5 text-xs gap-1.5', md: 'px-4 py-2.5 text-xs gap-2', lg: 'px-6 py-3 text-sm gap-2' };

export function Button({ variant = 'primary', size = 'md', icon: Icon, children, className, loading, disabled, title, ...rest }) {
  return (
    <button
      {...rest}
      title={title}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center rounded-lg font-bold tracking-wide transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
        VARIANTES[variant],
        TAMANOS[size],
        className,
      )}
    >
      {loading ? <LoaderCircle size={size === 'sm' ? 14 : 16} className="animate-spin" /> : Icon && <Icon size={size === 'sm' ? 14 : 16} />}
      {children}
    </button>
  );
}

export function Card({ title, icon: Icon, actions, children, className, bodyClass, subtitle }) {
  return (
    <section className={cx('bg-white rounded-xl border border-slate-200 shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-100">
          <div>
            <h3 className="font-black text-slate-800 text-sm tracking-wide flex items-center gap-2">
              {Icon && <Icon size={18} className="text-blue-900" />}
              {title}
            </h3>
            {subtitle && <p className="text-[11px] text-slate-500 font-medium mt-0.5">{subtitle}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cx('p-5', bodyClass)}>{children}</div>
    </section>
  );
}

export function Badge({ children, className, icon: Icon }) {
  return (
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-black tracking-wider', className)}>
      {Icon && <Icon size={12} />}
      {children}
    </span>
  );
}

export function EstadoBadge({ estado, grande }) {
  const e = ESTADOS[estado] ?? ESTADOS.CAPTURA;
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border font-black tracking-wider', e.clase, grande ? 'px-3.5 py-1.5 text-xs' : 'px-2.5 py-0.5 text-[10px]')}>
      <span className={cx('h-1.5 w-1.5 rounded-full', e.dot)} />
      {e.label}
    </span>
  );
}

export function RolBadge({ rol }) {
  const r = ROLES[rol];
  return <Badge className={r.color}>{r.nombre}</Badge>;
}

export function PageHeader({ titulo, subtitulo, acciones, icon: Icon }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
      <div>
        <h2 className="text-2xl font-black text-slate-800 flex items-center gap-2.5">
          {Icon && <Icon className="text-blue-900" size={26} />}
          {titulo}
        </h2>
        {subtitulo && <p className="text-xs text-slate-500 font-semibold mt-1 tracking-wide">{subtitulo}</p>}
      </div>
      {acciones && <div className="flex flex-wrap items-center gap-2">{acciones}</div>}
    </div>
  );
}

const ALERTAS = {
  info: { c: 'bg-blue-50 border-blue-200 text-blue-900', i: Info, ic: 'text-blue-600' },
  ok: { c: 'bg-emerald-50 border-emerald-200 text-emerald-900', i: CircleCheck, ic: 'text-emerald-600' },
  warn: { c: 'bg-amber-50 border-amber-200 text-amber-900', i: TriangleAlert, ic: 'text-amber-600' },
  error: { c: 'bg-red-50 border-red-200 text-red-900', i: CircleX, ic: 'text-red-600' },
};

export function Alerta({ tipo = 'info', titulo, children, acciones, icon }) {
  const a = ALERTAS[tipo];
  const Icon = icon ?? a.i;
  return (
    <div className={cx('rounded-xl border p-4 flex flex-wrap items-start gap-3', a.c)}>
      <Icon size={22} className={cx('mt-0.5 shrink-0', a.ic)} />
      <div className="flex-1 min-w-[220px]">
        {titulo && <h4 className="font-black text-sm tracking-wide">{titulo}</h4>}
        {children && <div className="text-xs font-semibold mt-1 leading-relaxed opacity-90">{children}</div>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2 items-center">{acciones}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, icon: Icon, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl' }[size];
  // Se monta en <body> para que al imprimir desde un modal solo salga su contenido.
  return createPortal(
    <div className="modal-root fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4 print:static print:bg-white print:p-0" onMouseDown={onClose}>
      <div className={cx('bg-white rounded-2xl shadow-2xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-entrada print:shadow-none print:max-h-none', w)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="bg-blue-900 px-5 py-3.5 flex items-center justify-between text-white print:hidden">
          <h2 className="font-black text-sm tracking-wide flex items-center gap-2">
            {Icon && <Icon size={18} />} {title}
          </h2>
          <button onClick={onClose} className="text-blue-200 hover:text-white" aria-label="Cerrar">
            <X size={20} />
          </button>
        </div>
        <div className="p-5 overflow-y-auto scroll-fino flex-1 print:overflow-visible">{children}</div>
        {footer && <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap justify-end gap-2 print:hidden">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Field({ label, children, hint, className }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-[11px] font-black text-slate-600 mb-1 tracking-wider">{label}</span>
      {children}
      {hint && <span className="block text-[10px] text-slate-400 font-semibold mt-1">{hint}</span>}
    </label>
  );
}

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15 disabled:bg-slate-100 disabled:text-slate-500';

/** Input que fuerza mayúsculas en el valor capturado. */
export function TextInput({ value, onChange, className, mono, ...rest }) {
  return (
    <input
      {...rest}
      value={value ?? ''}
      onChange={(e) => onChange(rest.type === 'password' ? e.target.value : e.target.value.toUpperCase())}
      className={cx(inputCls, mono && 'font-mono', className)}
    />
  );
}

export function Select({ value, onChange, children, className, ...rest }) {
  return (
    <select {...rest} value={value} onChange={(e) => onChange(e.target.value)} className={cx(inputCls, 'cursor-pointer', className)}>
      {children}
    </select>
  );
}

export function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="fixed top-4 right-4 z-[60] flex flex-col gap-2 w-[min(92vw,380px)] print:hidden">
      {toasts.map((t) => {
        const a = ALERTAS[t.tipo] ?? ALERTAS.ok;
        const Icon = a.i;
        return (
          <div key={t.id} className={cx('animate-toast rounded-xl border shadow-lg px-4 py-3 flex gap-3 items-start bg-white', a.c)}>
            <Icon size={18} className={cx('mt-0.5 shrink-0', a.ic)} />
            <p className="text-xs font-bold leading-relaxed">{t.msg}</p>
          </div>
        );
      })}
    </div>
  );
}

export function Stat({ label, value, sub, icon: Icon, tono = 'slate' }) {
  const tonos = {
    slate: 'text-slate-700 bg-slate-100',
    blue: 'text-blue-900 bg-blue-50',
    green: 'text-emerald-700 bg-emerald-50',
    amber: 'text-amber-700 bg-amber-50',
    red: 'text-red-700 bg-red-50',
    violet: 'text-violet-700 bg-violet-50',
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-sm">
      {Icon && (
        <div className={cx('p-2.5 rounded-lg', tonos[tono])}>
          <Icon size={20} />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-[10px] font-black text-slate-400 tracking-widest">{label}</p>
        <p className="text-lg font-black text-slate-800 tabular truncate">{value}</p>
        {sub && <p className="text-[10px] font-bold text-slate-500 truncate">{sub}</p>}
      </div>
    </div>
  );
}

const COLORES_BLOQUE = ['bg-blue-900 text-white', 'bg-emerald-700 text-white', 'bg-amber-500 text-white', 'bg-violet-600 text-white'];

/** Clave digital de 16 dígitos en 4 bloques de color (N1-N4). Los bloques en cero se atenúan. */
export function ClaveDigital({ clave, compacta }) {
  return (
    <span className="inline-flex gap-0.5 font-mono tabular">
      {bloques(clave).map((b, i) => (
        <span
          key={i}
          className={cx(
            'rounded px-1 leading-5',
            compacta ? 'text-[10px]' : 'text-[11px]',
            b === '0000' ? 'bg-slate-100 text-slate-300' : COLORES_BLOQUE[i],
          )}
        >
          {b}
        </span>
      ))}
    </span>
  );
}

export function Tabs({ tabs, activo, onChange }) {
  return (
    <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50 scroll-fino print:hidden">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'px-4 py-3 text-xs font-black border-b-2 whitespace-nowrap tracking-wide flex items-center gap-2 transition-colors',
            activo === t.id ? 'border-blue-900 text-blue-900 bg-white' : 'border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-100',
          )}
        >
          {t.icon && <t.icon size={15} />}
          {t.label}
          {t.badge}
        </button>
      ))}
    </div>
  );
}

export function Vacio({ icon: Icon, titulo, children }) {
  return (
    <div className="text-center py-12 px-6">
      {Icon && <Icon className="mx-auto text-slate-300 mb-3" size={48} />}
      <h3 className="font-black text-slate-700">{titulo}</h3>
      {children && <div className="text-xs font-semibold text-slate-500 mt-2 max-w-lg mx-auto">{children}</div>}
    </div>
  );
}
