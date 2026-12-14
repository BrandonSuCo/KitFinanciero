import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState } from 'react';
import { crearEstadoInicial } from './data/seed';
import { uid } from './lib/format';

// Sin base de datos: el estado vive en memoria y se respalda en localStorage del navegador,
// para poder cerrar sesión y entrar con otro rol sin perder el avance del flujo.
const KEY = 'kit-financiero-2026';
const VERSION = 3;

function cargar() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (s?.version === VERSION) return s;
    }
  } catch {
    /* almacenamiento no disponible */
  }
  return crearEstadoInicial();
}

function reducer(state, a) {
  switch (a.type) {
    case 'RESET':
      return crearEstadoInicial();
    case 'APLICAR': {
      const next = a.fn(state);
      if (!a.log) return next;
      return { ...next, bitacora: [{ id: a.logId, fecha: a.fecha, ...a.log }, ...next.bitacora].slice(0, 400) };
    }
    default:
      return state;
  }
}

const Ctx = createContext(null);

export function StoreProvider({ children }) {
  const [state, dispatch] = useReducer(reducer, undefined, cargar);
  const [usuario, setUsuario] = useState(null);
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* sin persistencia */
    }
  }, [state]);

  const toast = useCallback((msg, tipo = 'ok') => {
    const id = uid('t');
    setToasts((t) => [...t, { id, msg, tipo }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const ejecutar = useCallback(
    (fn, log) =>
      dispatch({
        type: 'APLICAR',
        fn,
        log: log ? { usuarioId: usuario?.id, ...log } : null,
        logId: uid('b'),
        fecha: new Date().toISOString(),
      }),
    [usuario],
  );

  const actualizarEmpresa = useCallback(
    (empresaId, fn, log) =>
      ejecutar((s) => ({ ...s, empresas: s.empresas.map((e) => (e.id === empresaId ? fn(e) : e)) }), log ? { empresaId, ...log } : null),
    [ejecutar],
  );

  const actualizarProceso = useCallback(
    (empresaId, fn, log) => actualizarEmpresa(empresaId, (e) => ({ ...e, proceso: fn(e.proceso, e) }), log),
    [actualizarEmpresa],
  );

  const reiniciar = useCallback(() => dispatch({ type: 'RESET' }), []);

  const value = useMemo(
    () => ({ state, usuario, setUsuario, toast, toasts, ejecutar, actualizarEmpresa, actualizarProceso, reiniciar }),
    [state, usuario, toast, toasts, ejecutar, actualizarEmpresa, actualizarProceso, reiniciar],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useStore = () => useContext(Ctx);
