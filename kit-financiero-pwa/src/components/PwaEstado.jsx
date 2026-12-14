import { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';

/** Aviso de modo sin conexión y botón para instalar la aplicación (PWA). */
export function PwaEstado() {
  const [enLinea, setEnLinea] = useState(navigator.onLine);
  const [instalable, setInstalable] = useState(null);

  useEffect(() => {
    const on = () => setEnLinea(true);
    const off = () => setEnLinea(false);
    const prompt = (e) => {
      e.preventDefault();
      setInstalable(e);
    };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    window.addEventListener('beforeinstallprompt', prompt);
    window.addEventListener('appinstalled', () => setInstalable(null));
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      window.removeEventListener('beforeinstallprompt', prompt);
    };
  }, []);

  return (
    <>
      {!enLinea && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[65] bg-slate-900 text-white rounded-full px-4 py-2 text-xs font-bold flex items-center gap-2 shadow-lg print:hidden">
          <WifiOff size={14} /> SIN CONEXIÓN · SOLO CONSULTA DE INFORMACIÓN YA DESCARGADA
        </div>
      )}
      {instalable && (
        <button
          onClick={async () => {
            instalable.prompt();
            await instalable.userChoice;
            setInstalable(null);
          }}
          className="fixed bottom-4 right-4 z-[65] bg-blue-900 hover:bg-blue-800 text-white rounded-full px-4 py-2.5 text-xs font-bold flex items-center gap-2 shadow-lg print:hidden"
        >
          <Download size={14} /> INSTALAR APLICACIÓN
        </button>
      )}
    </>
  );
}
