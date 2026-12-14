import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, onSesionExpirada, refrescarSesion, setToken } from './api/cliente';

const Ctx = createContext(null);

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null);
  const [cargando, setCargando] = useState(true);
  const qc = useQueryClient();

  const limpiar = useCallback(() => {
    setToken(null);
    setUsuario(null);
    qc.clear();
  }, [qc]);

  useEffect(() => {
    onSesionExpirada(limpiar);
    // Restaura la sesión con la cookie de refresco (si existe)
    refrescarSesion()
      .then((d) => d && setUsuario(d.usuario))
      .finally(() => setCargando(false));
  }, [limpiar]);

  const login = useCallback(async (usuarioTxt, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { usuario: usuarioTxt, password } });
    setToken(d.accessToken);
    setUsuario(d.usuario);
    return d.usuario;
  }, []);

  const logout = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    limpiar();
  }, [limpiar]);

  const value = useMemo(
    () => ({ usuario, cargando, login, logout, puede: (p) => !!usuario?.permisos?.includes(p) }),
    [usuario, cargando, login, logout],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
