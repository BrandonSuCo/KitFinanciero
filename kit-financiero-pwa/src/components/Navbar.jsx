import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { Building2, ChevronDown, LogOut, RotateCcw, Settings } from 'lucide-react';
import { useAuth } from '../auth';
import { api } from '../api/cliente';
import { useVersion } from '../api/hooks';
import { useToast } from '../toast';
import { Notificaciones } from './Notificaciones';
import { Confirmar, RolBadge, cx } from './ui';

export const iniciales = (nombre = '') =>
  nombre
    .replace(/^(ING|C\.P\.C|C\.P|L\.C|LIC)\.?\s*/i, '')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('');

/** Menú del usuario: Configuración (solo SA), Reiniciar demostración (solo con DEMO=true) y Cerrar sesión. */
export function MenuUsuario() {
  const { usuario, logout } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const demo = useVersion().data?.demo;
  const [abierto, setAbierto] = useState(false);
  const [confirmarReinicio, setConfirmarReinicio] = useState(false);
  const [reiniciando, setReiniciando] = useState(false);
  const ref = useRef(null);
  const esSA = usuario?.rol === 'SA';
  const puedeReiniciar = demo && usuario?.tipo === 'INTERNO';

  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => ref.current && !ref.current.contains(e.target) && setAbierto(false);
    const tecla = (e) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', tecla);
    };
  }, [abierto]);

  const handleConfiguracion = () => {
    setAbierto(false);
    navigate('/configuracion');
  };
  const handleCerrarSesion = async () => {
    setAbierto(false);
    await logout();
    navigate('/login', { replace: true });
  };
  const handleAbrirReinicio = () => {
    setAbierto(false);
    setConfirmarReinicio(true);
  };
  /** Restaura los datos de demostración; las sesiones se borran, así que se vuelve al login. */
  const handleReiniciar = async () => {
    setReiniciando(true);
    try {
      const r = await api('/demo/reiniciar', { method: 'POST' });
      setConfirmarReinicio(false);
      await logout();
      qc.clear();
      navigate('/login', { replace: true });
      toast(`${r.mensaje} (${r.segundos} S). INICIE SESIÓN CON EL ROL QUE VA A PRESENTAR.`);
    } catch (e) {
      toast(e.mensaje || 'NO SE PUDO REINICIAR LA DEMOSTRACIÓN', 'error');
    } finally {
      setReiniciando(false);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setAbierto((x) => !x)}
        aria-haspopup="menu"
        aria-expanded={abierto}
        title={usuario.nombre}
        className="flex items-center gap-3 rounded-xl pl-1.5 pr-2.5 py-1.5 hover:bg-white/10 transition"
      >
        <span className="h-10 w-10 rounded-full bg-blue-600 ring-2 ring-white/15 flex items-center justify-center font-bold text-xs leading-none shrink-0">{iniciales(usuario.nombre)}</span>
        <span className="hidden 2xl:block text-left max-w-[360px]">
          <span className="block text-xs leading-tight font-semibold truncate">{usuario.nombre}</span>
          <span className="block text-xs leading-tight font-normal text-slate-400 truncate">{usuario.puesto}</span>
        </span>
        <ChevronDown size={16} className={cx('text-slate-400 transition', abierto && 'rotate-180')} />
      </button>
      {abierto && (
        <div role="menu" className="absolute right-0 mt-2 w-[min(92vw,360px)] bg-white text-slate-800 rounded-xl shadow-2xl border border-slate-200 z-50 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-100">
            <p className="text-xs font-bold leading-snug">{usuario.nombre}</p>
            <p className={cx('text-xs font-normal text-slate-500 mt-0.5', usuario.tipo === 'CLIENTE' && 'normal-case')}>{usuario.tipo === 'CLIENTE' ? usuario.correo : usuario.puesto}</p>
            <div className="mt-2">
              <RolBadge rol={usuario.rol} />
            </div>
          </div>
          {esSA && (
            <button role="menuitem" onClick={handleConfiguracion} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold hover:bg-slate-50 text-left">
              <Settings size={16} className="text-slate-500" /> CONFIGURACIÓN
            </button>
          )}
          {puedeReiniciar && (
            <button role="menuitem" onClick={handleAbrirReinicio} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold hover:bg-amber-50 text-amber-800 text-left border-t border-slate-100">
              <RotateCcw size={16} /> REINICIAR DEMOSTRACIÓN
            </button>
          )}
          <button role="menuitem" onClick={handleCerrarSesion} className="w-full flex items-center gap-2.5 px-4 py-2.5 text-xs font-bold hover:bg-red-50 text-red-700 text-left border-t border-slate-100">
            <LogOut size={16} /> CERRAR SESIÓN
          </button>
        </div>
      )}
      <Confirmar
        open={confirmarReinicio}
        titulo="REINICIAR DEMOSTRACIÓN"
        icon={RotateCcw}
        variant="danger"
        textoConfirmar="REINICIAR"
        cargando={reiniciando}
        onCancelar={() => setConfirmarReinicio(false)}
        onConfirmar={handleReiniciar}
      >
        <p>SE BORRARÁN TODOS LOS CAMBIOS HECHOS DURANTE LA PRESENTACIÓN (BALANZAS, PAPELES, ESTADOS, CÉDULAS, USUARIOS Y CONFIGURACIÓN).</p>
        <p className="mt-2">SE RESTAURAN LAS 4 EMPRESAS DE DEMOSTRACIÓN, UNA EN CADA ETAPA: CAPTURA, EN REVISIÓN, APROBADO Y PUBLICADO.</p>
        <p className="mt-2">AL TERMINAR SE CERRARÁ LA SESIÓN.</p>
      </Confirmar>
    </div>
  );
}

/**
 * Barra superior única de la aplicación.
 * - `centro`: contenido opcional junto a la marca (p. ej. empresa activa).
 * - `children`: segunda fila (navegación de módulos).
 */
export function Navbar({ centro, derecha, children, subtitulo }) {
  return (
    <header className="sticky top-0 z-40 print:hidden shadow-sm">
      <div className="bg-slate-900 text-white">
        <div className="px-4 lg:px-8 min-h-[72px] py-2 flex items-center gap-4">
          <Link to="/" className="flex items-center gap-3 shrink-0" aria-label="Ir al inicio">
            <span className="bg-blue-600 rounded-xl p-2 shadow-sm">
              <Building2 size={22} />
            </span>
            <span className="hidden sm:block">
              <span className="block text-sm leading-tight font-bold">KIT FINANCIERO</span>
              <span className="block text-xs leading-tight font-normal text-slate-400">{subtitulo ?? 'GRUPO MENDEZ'}</span>
            </span>
          </Link>
          {centro && <div className="min-w-0 flex-1 flex items-center">{centro}</div>}
          <div className={cx('flex items-center gap-2 sm:gap-3', !centro && 'ml-auto')}>
            {derecha}
            <Notificaciones oscuro />
            <MenuUsuario />
          </div>
        </div>
      </div>
      {children}
    </header>
  );
}
