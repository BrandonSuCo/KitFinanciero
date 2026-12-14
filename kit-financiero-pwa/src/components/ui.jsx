import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CircleCheck, CircleX, Info, LoaderCircle, TriangleAlert, X } from 'lucide-react';
import { ESTADOS, ROLES, bloques } from '../lib/catalogo';

export const cx = (...c) => c.filter(Boolean).join(' ');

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

export function Button({ variant = 'primary', size = 'md', icon: Icon, children, className, loading, disabled, ...rest }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center rounded-lg font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap',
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
            <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
              {Icon && <Icon size={18} className="text-blue-900" />}
              {title}
            </h3>
            {subtitle && <p className="text-xs text-slate-500 font-normal mt-0.5">{subtitle}</p>}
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
    <span className={cx('inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', className)}>
      {Icon && <Icon size={12} />}
      {children}
    </span>
  );
}

export function EstadoBadge({ estado, grande }) {
  const e = ESTADOS[estado] ?? ESTADOS.CAPTURA;
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full border font-semibold whitespace-nowrap', e.clase, grande ? 'px-3.5 py-1.5 text-xs' : 'px-2.5 py-0.5 text-xs')}>
      <span className={cx('h-1.5 w-1.5 rounded-full', e.dot)} />
      {e.label}
    </span>
  );
}

export function RolBadge({ rol }) {
  const r = ROLES[rol] ?? ROLES.CLIENTE;
  return <Badge className={r.color}>{r.nombre}</Badge>;
}

export function PageHeader({ titulo, subtitulo, acciones, icon: Icon }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-4">
      <div>
        <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2.5 tracking-tight">
          {Icon && <Icon className="text-blue-900" size={26} />}
          {titulo}
        </h2>
        {subtitulo && <p className="text-xs text-slate-500 font-normal mt-1">{subtitulo}</p>}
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
        {titulo && <h4 className="font-bold text-sm tracking-wide">{titulo}</h4>}
        {children && <div className="text-xs font-normal mt-1 leading-relaxed">{children}</div>}
      </div>
      {acciones && <div className="flex flex-wrap gap-2 items-center">{acciones}</div>}
    </div>
  );
}

export function Modal({ open, onClose, title, icon: Icon, children, footer, size = 'md' }) {
  const raiz = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    // Escape cierra solo el modal que está hasta arriba (permite modales anidados)
    const h = (e) => {
      const abiertos = document.querySelectorAll('.modal-root');
      if (e.key === 'Escape' && abiertos[abiertos.length - 1] === raiz.current) onClose?.();
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-2xl', lg: 'max-w-4xl', xl: 'max-w-6xl', full: 'max-w-[96rem]' }[size];
  return createPortal(
    <div ref={raiz} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} className="modal-root fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 print:static print:bg-white print:p-0" onMouseDown={onClose}>
      <div className={cx('bg-white rounded-2xl shadow-2xl w-full max-h-[92vh] flex flex-col overflow-hidden animate-entrada print:shadow-none print:max-h-none', w)} onMouseDown={(e) => e.stopPropagation()}>
        <div className="bg-blue-900 px-5 py-3.5 flex items-center justify-between text-white print:hidden">
          <h2 className="font-bold text-sm flex items-center gap-2">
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

/**
 * Notificación de validación en modal que se cierra sola.
 * aviso = { items: string[], titulo?: string }: sin items muestra "CARGADA CORRECTAMENTE"; con items, la lista de discrepancias.
 */
export function NotificacionValidacion({ aviso, onClose }) {
  const ok = !!aviso && !aviso.items?.length;
  const segundos = ok ? 3 : 4; // con discrepancias: 4 s máximo
  const [restante, setRestante] = useState(segundos);
  useEffect(() => {
    if (!aviso) return undefined;
    setRestante(segundos);
    const inicio = Date.now();
    const t = setInterval(() => {
      const r = segundos - Math.floor((Date.now() - inicio) / 1000);
      if (r <= 0) {
        clearInterval(t);
        onClose();
      } else setRestante(r);
    }, 250);
    return () => clearInterval(t);
  }, [aviso, segundos, onClose]);
  if (!aviso) return null;
  const Icono = ok ? CircleCheck : CircleX;
  return createPortal(
    <div role="alertdialog" aria-modal="true" aria-label={ok ? 'CARGADA CORRECTAMENTE' : 'DISCREPANCIAS'} className="modal-root fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-3" onMouseDown={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden animate-entrada" onMouseDown={(e) => e.stopPropagation()}>
        <div className={cx('px-6 py-4 flex items-center gap-3 text-white', ok ? 'bg-emerald-600' : 'bg-red-600')}>
          <Icono size={30} className="shrink-0" />
          <h2 className="font-bold text-xl flex-1">{ok ? 'CARGADA CORRECTAMENTE' : aviso.titulo || `SE ENCONTRARON ${aviso.items.length} DISCREPANCIA(S)`}</h2>
          <button onClick={onClose} className="text-white/80 hover:text-white" aria-label="Cerrar">
            <X size={24} />
          </button>
        </div>
        {!ok && (
          <ul className="px-6 py-4 overflow-y-auto scroll-fino flex-1 list-disc pl-10 space-y-1.5 text-base font-medium text-slate-800">
            {aviso.items.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        )}
        <div className="px-6 py-2.5 bg-slate-50 border-t border-slate-200">
          <p className="text-xs font-semibold text-slate-500">SE CERRARÁ AUTOMÁTICAMENTE EN {restante} S</p>
          <div className="mt-1.5 h-1.5 rounded-full bg-slate-200 overflow-hidden">
            <div className={cx('h-full', ok ? 'bg-emerald-500' : 'bg-red-500')} style={{ width: '100%', animation: `cuenta-regresiva ${segundos}s linear forwards` }} />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export function Field({ label, children, hint, error, className }) {
  return (
    <label className={cx('block', className)}>
      <span className="block text-xs font-semibold text-slate-600 mb-1">{label}</span>
      {children}
      {error ? (
        <span role="alert" className="block text-xs text-red-600 font-semibold mt-1">
          {error}
        </span>
      ) : (
        hint && <span className="block text-xs text-slate-400 font-normal mt-1">{hint}</span>
      )}
    </label>
  );
}

const inputCls =
  'rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal text-slate-800 outline-none focus:border-blue-900 focus:ring-2 focus:ring-blue-900/15 disabled:bg-slate-100 disabled:text-slate-500';

/** Ocupa todo el ancho salvo que el llamador indique un ancho propio (w-60, sm:w-72...). */
const anchoCompleto = (className) => (/(^|\s)(\w+:)?w-/.test(className ?? '') ? '' : 'w-full');

/** Input que fuerza mayúsculas en el valor capturado (excepto contraseñas y correos). */
export function TextInput({ value, onChange, className, mono, sinMayusculas, ...rest }) {
  const crudo = rest.type === 'password' || rest.type === 'email' || sinMayusculas;
  return (
    <input
      {...rest}
      value={value ?? ''}
      onChange={(e) => onChange(crudo ? e.target.value : e.target.value.toUpperCase())}
      className={cx(anchoCompleto(className), inputCls, mono && 'font-mono', crudo && 'normal-case', className)}
    />
  );
}

export function Select({ value, onChange, children, className, ...rest }) {
  return (
    <select {...rest} value={value ?? ''} onChange={(e) => onChange(e.target.value)} className={cx(anchoCompleto(className), inputCls, 'cursor-pointer', className)}>
      {children}
    </select>
  );
}

export function Stat({ label, value, sub, icon: Icon, tono = 'slate' }) {
  const tonos = {
    slate: 'text-slate-700 bg-slate-100',
    blue: 'text-blue-900 bg-blue-50',
    green: 'text-emerald-700 bg-emerald-50',
    amber: 'text-amber-700 bg-amber-50',
    red: 'text-red-700 bg-red-50',
  };
  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 flex items-center gap-3 shadow-sm">
      {Icon && (
        <div className={cx('p-2.5 rounded-lg', tonos[tono])}>
          <Icon size={20} />
        </div>
      )}
      <div className="min-w-0">
        <p className="text-xs font-normal text-slate-500">{label}</p>
        <p className="text-lg font-bold text-slate-900 tabular truncate">{value}</p>
        {sub && <p className="text-xs font-normal text-slate-500 truncate">{sub}</p>}
      </div>
    </div>
  );
}

const COLORES_BLOQUE = ['bg-blue-900 text-white', 'bg-emerald-700 text-white', 'bg-amber-500 text-white', 'bg-violet-600 text-white'];

export function ClaveDigital({ clave, compacta }) {
  return (
    <span className="inline-flex gap-0.5 font-mono tabular">
      {bloques(clave).map((b, i) => (
        <span key={i} className={cx('rounded px-1 leading-5', compacta ? 'text-xs' : 'text-xs', b === '0000' ? 'bg-slate-100 text-slate-300' : COLORES_BLOQUE[i])}>
          {b}
        </span>
      ))}
    </span>
  );
}

export function Tabs({ tabs, activo, onChange }) {
  return (
    <div className="flex overflow-x-auto border-b border-slate-200 bg-slate-50 scroll-fino print:hidden" role="tablist">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={activo === t.id}
          onClick={() => onChange(t.id)}
          className={cx(
            'px-4 py-3 text-xs border-b-2 whitespace-nowrap flex items-center gap-2 transition-colors',
            activo === t.id ? 'border-blue-900 text-blue-900 bg-white font-bold' : 'border-transparent text-slate-500 font-medium hover:text-slate-700 hover:bg-slate-100',
          )}
        >
          {t.icon && <t.icon size={15} />}
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Vacio({ icon: Icon, titulo, children }) {
  return (
    <div className="text-center py-12 px-6">
      {Icon && <Icon className="mx-auto text-slate-300 mb-3" size={48} />}
      <h3 className="font-bold text-slate-700">{titulo}</h3>
      {children && <div className="text-xs font-normal text-slate-500 mt-2 max-w-lg mx-auto">{children}</div>}
    </div>
  );
}

export function Cargando({ texto = 'CARGANDO...' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-slate-500">
      <LoaderCircle className="animate-spin text-blue-900" size={26} />
      <span className="text-xs font-medium">{texto}</span>
    </div>
  );
}

export function ErrorCarga({ error, reintentar }) {
  return (
    <Alerta tipo="error" titulo={error?.titulo || 'NO SE PUDO CARGAR LA INFORMACIÓN'} acciones={reintentar && <Button size="sm" variant="secondary" onClick={reintentar}>REINTENTAR</Button>}>
      {error?.detalle}
    </Alerta>
  );
}

/** Diálogo de confirmación para acciones que cambian el flujo (guardar, generar, publicar). */
export function Confirmar({ open, titulo, children, onConfirmar, onCancelar, textoConfirmar = 'CONFIRMAR', variant = 'primary', icon, cargando }) {
  return (
    <Modal
      open={open}
      onClose={onCancelar}
      title={titulo}
      icon={icon}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onCancelar} disabled={cargando}>
            CANCELAR
          </Button>
          <Button variant={variant} icon={icon} onClick={onConfirmar} loading={cargando}>
            {textoConfirmar}
          </Button>
        </>
      }
    >
      <div className="text-sm font-normal text-slate-600 space-y-3">{children}</div>
    </Modal>
  );
}

const fmtMxn = new Intl.NumberFormat('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Valida un importe en pesos: número ≥ 0, máximo 2 decimales y hasta 100,000. Regresa el mensaje de error o null. */
export function validarMxn(texto, { maximo = 100000 } = {}) {
  const limpio = String(texto ?? '').replace(/[$,\sMXN]/gi, '');
  if (limpio === '') return 'CAPTURE UN IMPORTE';
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return 'IMPORTE INVÁLIDO: SOLO NÚMEROS POSITIVOS CON MÁXIMO 2 DECIMALES';
  if (Number(limpio) > maximo) return `EL IMPORTE NO PUEDE SER MAYOR A $ ${fmtMxn.format(maximo)} MXN`;
  return null;
}

export const formatoMxn = (n) => `$ ${fmtMxn.format(Number(n) || 0)} MXN`;

/** Campo de importe en pesos mexicanos: muestra "$ 0.00 MXN" al salir del campo y valida al escribir. */
export function MoneyInput({ value, onChange, error, id, ...rest }) {
  const [enfocado, setEnfocado] = useState(false);
  const limpio = String(value ?? '').replace(/[$,\sMXN]/gi, '');
  const mostrado = enfocado || limpio === '' || Number.isNaN(Number(limpio)) ? limpio : fmtMxn.format(Number(limpio));
  return (
    <div className={cx('flex items-stretch rounded-lg border bg-white overflow-hidden focus-within:ring-2', error ? 'border-red-400 focus-within:ring-red-200' : 'border-slate-300 focus-within:border-blue-900 focus-within:ring-blue-900/15')}>
      <span className="px-3 flex items-center bg-slate-50 border-r border-slate-200 text-sm font-semibold text-slate-500">$</span>
      <input
        {...rest}
        id={id}
        inputMode="decimal"
        value={mostrado}
        onFocus={() => setEnfocado(true)}
        onBlur={() => setEnfocado(false)}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
        aria-invalid={!!error}
        className="flex-1 min-w-0 px-3 py-2 text-sm font-bold text-slate-800 tabular outline-none text-right"
      />
      <span className="px-3 flex items-center bg-slate-50 border-l border-slate-200 text-xs font-semibold text-slate-500">MXN</span>
    </div>
  );
}
