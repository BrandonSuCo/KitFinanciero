import { createContext, useCallback, useContext, useState } from 'react';
import { CircleCheck, CircleX, Info, TriangleAlert } from 'lucide-react';

const Ctx = createContext(() => {});
const ESTILOS = {
  ok: { c: 'bg-emerald-50 border-emerald-200 text-emerald-900', i: CircleCheck, ic: 'text-emerald-600' },
  info: { c: 'bg-blue-50 border-blue-200 text-blue-900', i: Info, ic: 'text-blue-600' },
  warn: { c: 'bg-amber-50 border-amber-200 text-amber-900', i: TriangleAlert, ic: 'text-amber-600' },
  error: { c: 'bg-red-50 border-red-200 text-red-900', i: CircleX, ic: 'text-red-600' },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const toast = useCallback((msg, tipo = 'ok') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((t) => [...t, { id, msg, tipo }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4000); // 4 s máximo, también para errores y discrepancias
  }, []);
  return (
    <Ctx.Provider value={toast}>
      {children}
      <div className="fixed top-4 right-4 z-[70] flex flex-col gap-2 w-[min(92vw,400px)] print:hidden" aria-live="polite">
        {toasts.map((t) => {
          const e = ESTILOS[t.tipo] ?? ESTILOS.ok;
          return (
            <div key={t.id} className={`animate-toast rounded-xl border shadow-lg px-4 py-3 flex gap-3 items-start ${e.c}`}>
              <e.i size={18} className={`mt-0.5 shrink-0 ${e.ic}`} />
              <p className="text-xs font-medium leading-snug">{t.msg}</p>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
