import { ArrowLeft, Building2, CalendarRange, ChevronRight, CircleCheck, ClipboardCheck, FileSpreadsheet, FolderOpen, Landmark, LayoutDashboard, ListTree, Lock, LogOut, Scale } from 'lucide-react';
import { useStore } from '../store';
import { cx, EstadoBadge, RolBadge } from './ui';
import { pasos, periodoEmpresa } from '../lib/flujo';

export const MENU = [
  { id: 'resumen', label: 'RESUMEN DE EMPRESA', icon: Building2 },
  { id: 'catalogo', label: 'CATÁLOGO PRECARGADO', icon: ListTree },
  { id: 'modulo1', label: 'MÓDULO 1 · BALANZA', icon: Scale },
  { id: 'modulo2', label: 'MÓDULO 2 · PAPELES DE TRABAJO', icon: FileSpreadsheet },
  { id: 'modulo3', label: 'MÓDULO 3 · ESTADOS FINANCIEROS', icon: Landmark },
  { id: 'modulo4', label: 'MÓDULO 4 · REPORTE MENSUAL', icon: ClipboardCheck },
  { id: 'cedulas', label: 'CATÁLOGO DE CÉDULAS', icon: FolderOpen },
];

export const iniciales = (nombre) =>
  nombre
    .replace(/^(ING|C\.P\.C|C\.P|L\.C|LIC)\.?\s*/i, '')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('');

function Stepper({ empresa, vista, setVista }) {
  const ps = pasos(empresa);
  return (
    <div className="bg-white border-b border-slate-200 px-4 lg:px-8 py-3 overflow-x-auto scroll-fino print:hidden">
      <ol className="flex items-center gap-1 min-w-max">
        {ps.map((p, i) => {
          const activo = vista === p.id;
          const tono =
            p.estado === 'hecho'
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : p.estado === 'actual'
                ? 'bg-blue-900 text-white border-blue-900 shadow'
                : p.estado === 'bloqueado'
                  ? 'bg-slate-50 text-slate-400 border-slate-200'
                  : 'bg-white text-slate-500 border-slate-200';
          return (
            <li key={p.label} className="flex items-center gap-1">
              <button
                onClick={() => setVista(p.id)}
                className={cx('flex items-center gap-1.5 rounded-full border px-3 py-1 text-[10px] font-black tracking-wider transition', tono, activo && 'ring-2 ring-offset-1 ring-blue-400')}
                title={`${p.label}: ${p.estado.toUpperCase()}`}
              >
                {p.estado === 'hecho' ? <CircleCheck size={12} /> : p.estado === 'bloqueado' ? <Lock size={11} /> : <span className="font-mono">{i + 1}</span>}
                {p.label}
              </button>
              {i < ps.length - 1 && <ChevronRight size={14} className="text-slate-300" />}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function EmpresaLayout({ empresa, vista, setVista, onCambiarEmpresa, children }) {
  const { usuario, setUsuario } = useStore();
  const estados = Object.fromEntries(pasos(empresa).map((p) => [p.id, p.estado]));
  const actual = MENU.find((m) => m.id === vista) ?? MENU[0];

  return (
    <div className="flex h-screen bg-slate-100 print:block print:h-auto">
      {/* Sidebar */}
      <aside className="hidden lg:flex w-72 bg-slate-900 text-white flex-col shrink-0 print:hidden">
        <div className="h-16 flex items-center gap-2 px-6 border-b border-slate-800">
          <div className="bg-blue-600 rounded-lg p-1.5">
            <Building2 size={18} />
          </div>
          <div>
            <p className="font-black tracking-widest text-sm leading-none">KIT FINANCIERO</p>
            <p className="text-[9px] font-bold text-slate-400 tracking-[0.3em] mt-1">SISTEMA 2026</p>
          </div>
        </div>

        <div className="p-4">
          <div className="bg-slate-800 rounded-xl p-4 border border-slate-700">
            <p className="text-[9px] text-slate-400 font-black tracking-widest">EMPRESA ACTIVA</p>
            <p className="text-sm font-black leading-tight mt-1" title={empresa.nombre}>
              {empresa.nombre}
            </p>
            <p className="text-[11px] font-mono text-slate-400 mt-1">{empresa.rfc}</p>
            <div className="flex items-center justify-between mt-3">
              <EstadoBadge estado={empresa.proceso.estado} />
              <span className="text-[10px] font-black text-slate-300 flex items-center gap-1">
                <CalendarRange size={12} /> {periodoEmpresa(empresa)}
              </span>
            </div>
            <button
              onClick={onCambiarEmpresa}
              className="w-full mt-3 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 text-[11px] font-black rounded-lg flex justify-center items-center gap-2 tracking-wider"
            >
              <ArrowLeft size={14} /> CAMBIAR EMPRESA
            </button>
          </div>
        </div>

        <nav className="px-4 space-y-1 flex-1 overflow-y-auto scroll-fino">
          <p className="px-3 text-[9px] font-black text-slate-500 tracking-[0.25em] mb-2">NAVEGACIÓN DE MÓDULOS</p>
          {MENU.map((item) => {
            const st = item.id === 'cedulas' ? null : estados[item.id];
            const activo = vista === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setVista(item.id)}
                className={cx(
                  'w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[11px] font-black tracking-wide transition text-left',
                  activo ? 'bg-blue-900 text-white border border-blue-700' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100 border border-transparent',
                )}
              >
                <item.icon size={17} className={activo ? 'text-blue-300' : 'text-slate-500'} />
                <span className="flex-1">{item.label}</span>
                {st === 'hecho' && <CircleCheck size={14} className="text-emerald-400" />}
                {st === 'bloqueado' && <Lock size={13} className="text-slate-600" />}
                {st === 'actual' && <span className="h-2 w-2 rounded-full bg-amber-400" />}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-10 w-10 rounded-full bg-blue-700 flex items-center justify-center font-black text-sm">{iniciales(usuario.nombre)}</div>
            <div className="min-w-0">
              <p className="text-[11px] font-black truncate">{usuario.nombre}</p>
              <RolBadge rol={usuario.rol} />
            </div>
          </div>
          <button
            onClick={() => setUsuario(null)}
            className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-800 hover:bg-red-900/60 hover:text-red-200 border border-slate-700 text-slate-300 text-[11px] font-black rounded-lg tracking-widest"
          >
            <LogOut size={15} /> CERRAR SESIÓN
          </button>
        </div>
      </aside>

      {/* Contenido */}
      <div className="flex-1 flex flex-col min-w-0 print:block">
        <header className="bg-white border-b border-slate-200 h-16 flex items-center px-4 lg:px-8 justify-between gap-4 shrink-0 print:hidden">
          <div className="flex items-center gap-3 min-w-0">
            <LayoutDashboard size={20} className="text-blue-900 shrink-0 hidden sm:block" />
            <span className="font-black text-sm tracking-wide text-slate-700 truncate hidden lg:block">{actual.label}</span>
            <select value={vista} onChange={(e) => setVista(e.target.value)} className="lg:hidden rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-black">
              {MENU.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden md:flex flex-col items-end">
              <span className="text-[9px] font-black text-slate-400 tracking-widest">MES DE CÁLCULO</span>
              <span className="text-xs font-black text-slate-700">{periodoEmpresa(empresa)}</span>
            </div>
            <div className="hidden md:flex flex-col items-end">
              <span className="text-[9px] font-black text-slate-400 tracking-widest">RFC ACTIVO</span>
              <span className="text-xs font-black text-slate-700 font-mono">{empresa.rfc}</span>
            </div>
            <EstadoBadge estado={empresa.proceso.estado} grande />
            <button onClick={onCambiarEmpresa} className="lg:hidden text-xs font-black text-blue-900">
              EMPRESAS
            </button>
            <button onClick={() => setUsuario(null)} className="lg:hidden text-slate-500" title="Cerrar sesión">
              <LogOut size={18} />
            </button>
          </div>
        </header>
        <Stepper empresa={empresa} vista={vista} setVista={setVista} />
        <main id="contenido" className="flex-1 overflow-y-auto scroll-fino p-4 lg:p-8 print:overflow-visible print:p-0">
          <div className="max-w-7xl mx-auto">{children}</div>
        </main>
      </div>
    </div>
  );
}
