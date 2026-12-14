import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellRing, CheckCheck } from 'lucide-react';
import { api } from '../api/cliente';
import { useNotificaciones } from '../api/hooks';
import { useQueryClient } from '@tanstack/react-query';
import { cx } from './ui';
import { fechaHora } from '../lib/format';

function base64ABytes(b64) {
  const relleno = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function activarPush() {
  const { clave } = await api('/push/vapid-public-key');
  if (!clave || !('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  if ((await Notification.requestPermission()) !== 'granted') return false;
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ABytes(clave) });
  const json = sub.toJSON();
  await api('/push/suscripciones', { method: 'POST', body: { endpoint: json.endpoint, keys: json.keys } });
  return true;
}

export function Notificaciones({ oscuro }) {
  const [abierto, setAbierto] = useState(false);
  const [pushDisponible, setPushDisponible] = useState(false);
  const ref = useRef(null);
  const q = useNotificaciones(true);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const datos = q.data ?? { noLeidas: 0, notificaciones: [] };

  useEffect(() => {
    api('/push/vapid-public-key')
      .then((r) => setPushDisponible(!!r.clave && 'PushManager' in window && Notification.permission !== 'granted'))
      .catch(() => {});
    const fuera = (e) => ref.current && !ref.current.contains(e.target) && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, []);

  const abrir = async (n) => {
    if (!n.leida) await api(`/notificaciones/${n.id}/leida`, { method: 'PATCH' }).catch(() => {});
    qc.invalidateQueries({ queryKey: ['notificaciones'] });
    setAbierto(false);
    if (n.url) navigate(n.url);
  };

  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setAbierto((x) => !x)} className={cx('relative p-2 rounded-lg', oscuro ? 'text-slate-300 hover:bg-slate-800' : 'text-slate-500 hover:bg-slate-100')} aria-label="Notificaciones">
        {datos.noLeidas ? <BellRing size={22} /> : <Bell size={22} />}
        {datos.noLeidas > 0 && <span className="absolute -top-1.5 -right-1.5 bg-red-600 text-white rounded-full text-xs leading-none font-bold min-w-6 h-6 px-1.5 flex items-center justify-center ring-2 ring-slate-900">{datos.noLeidas}</span>}
      </button>
      {abierto && (
        <div className="absolute right-0 mt-2 w-[min(92vw,440px)] bg-white rounded-xl shadow-2xl border border-slate-200 z-50 overflow-hidden normal-case">
          <div className="px-4 py-2.5 border-b border-slate-100 flex items-center justify-between">
            <p className="text-xs font-bold text-slate-800 uppercase">NOTIFICACIONES</p>
            {datos.noLeidas > 0 && (
              <button
                className="text-xs font-bold text-blue-800 flex items-center gap-1 uppercase"
                onClick={async () => {
                  await api('/notificaciones/leer-todas', { method: 'POST' });
                  qc.invalidateQueries({ queryKey: ['notificaciones'] });
                }}
              >
                <CheckCheck size={13} /> MARCAR LEÍDAS
              </button>
            )}
          </div>
          <ul className="max-h-80 overflow-y-auto scroll-fino divide-y divide-slate-50">
            {datos.notificaciones.length === 0 && <li className="p-4 text-xs font-normal text-slate-400 uppercase">SIN NOTIFICACIONES</li>}
            {datos.notificaciones.map((n) => (
              <li key={n.id}>
                <button onClick={() => abrir(n)} className={cx('w-full text-left px-4 py-2.5 hover:bg-slate-50 uppercase', !n.leida && 'bg-blue-50/60')}>
                  <p className="text-xs font-bold text-slate-800">{n.titulo}</p>
                  <p className="text-xs font-normal text-slate-500">{n.mensaje}</p>
                  <p className="text-xs font-normal text-slate-400 mt-0.5">{fechaHora(n.creadaEn)}</p>
                </button>
              </li>
            ))}
          </ul>
          {pushDisponible && (
            <button onClick={() => activarPush().then((ok) => ok && setPushDisponible(false))} className="w-full px-4 py-2 text-xs font-bold text-blue-900 bg-blue-50 hover:bg-blue-100 uppercase">
              ACTIVAR AVISOS EN ESTE DISPOSITIVO
            </button>
          )}
        </div>
      )}
    </div>
  );
}
