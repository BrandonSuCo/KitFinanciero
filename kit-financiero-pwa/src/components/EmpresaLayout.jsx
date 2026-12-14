import { ArrowLeft, Building2, CircleCheck, ClipboardCheck, FileSpreadsheet, Landmark, Lock, Scale } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { EstadoBadge, cx } from './ui';
import { Navbar } from './Navbar';

export { iniciales } from './Navbar';

/** Módulos del flujo en la barra superior (el catálogo precargado y el de cédulas se abren en modal desde Resumen). */
export const MENU = [
  { id: 'resumen', label: 'RESUMEN', icon: Building2 },
  { id: 'modulo1', label: 'M1 · BALANZA', icon: Scale },
  { id: 'modulo2', label: 'M2 · PAPELES', icon: FileSpreadsheet },
  { id: 'modulo3', label: 'M3 · ESTADOS', icon: Landmark },
  { id: 'modulo4', label: 'M4 · REPORTE', icon: ClipboardCheck },
];

function IndicadorPaso({ estado }) {
  if (estado === 'hecho') return <CircleCheck size={14} className="text-emerald-500" aria-label="COMPLETADO" />;
  if (estado === 'bloqueado') return <Lock size={12} className="text-slate-400" aria-label="BLOQUEADO" />;
  if (estado === 'actual') return <span className="h-2 w-2 rounded-full bg-amber-400" aria-label="PENDIENTE" />;
  return null;
}

function NavModulos({ vista, ir, estados }) {
  return (
    <nav className="bg-white border-b border-slate-200" aria-label="Módulos">
      <ul className="px-2 lg:px-6 flex overflow-x-auto scroll-fino">
        {MENU.map((m) => {
          const activo = vista === m.id;
          return (
            <li key={m.id} className="shrink-0">
              <button
                onClick={() => ir(m.id)}
                aria-current={activo ? 'page' : undefined}
                className={cx(
                  'h-14 px-5 flex items-center gap-2.5 text-xs border-b-[3px] transition-colors',
                  activo ? 'border-blue-900 text-blue-900 font-bold bg-blue-50/40' : 'border-transparent text-slate-500 font-medium hover:text-slate-800 hover:bg-slate-50',
                )}
              >
                <m.icon size={18} className={activo ? 'text-blue-900' : 'text-slate-400'} />
                {m.label}
                <IndicadorPaso estado={estados[m.id === 'resumen' ? 'revision' : m.id]} />
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export default function EmpresaLayout({ empresa, vista, ir, children }) {
  const navigate = useNavigate();
  const p = empresa.periodoActual;
  const estados = Object.fromEntries((p?.pasos ?? []).map((x) => [x.id === 'resumen' ? 'revision' : x.id, x.estado]));

  const empresaActiva = (
    <div className="flex items-center gap-3 min-w-0 pl-4 ml-1 border-l border-slate-700">
      <button onClick={() => navigate('/')} className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white shrink-0" title="CAMBIAR EMPRESA" aria-label="Cambiar empresa">
        <ArrowLeft size={18} />
      </button>
      <div className="min-w-0">
        <p className="text-xs leading-tight font-bold truncate" title={empresa.nombre}>
          {empresa.nombre}
        </p>
        <p className="text-xs leading-tight font-mono font-normal text-slate-400 truncate">{empresa.rfc}</p>
      </div>
    </div>
  );
  const contexto = p && (
    <div className="hidden md:flex items-center gap-3 pr-4 mr-1 border-r border-slate-700">
      <div className="text-right">
        <p className="text-xs leading-tight font-normal text-slate-400">MES DE CÁLCULO</p>
        <p className="text-xs leading-tight font-bold">{p.texto}</p>
      </div>
      <EstadoBadge estado={p.estado} />
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <Navbar centro={empresaActiva} derecha={contexto}>
        <NavModulos vista={vista} ir={ir} estados={estados} />
      </Navbar>
      <main className="px-4 py-5 lg:px-8 lg:py-6 print:p-0">
        <div className="max-w-[1920px] mx-auto">{children}</div>
      </main>
    </div>
  );
}
