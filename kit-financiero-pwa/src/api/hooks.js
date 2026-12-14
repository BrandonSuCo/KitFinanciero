import { useCallback, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, descargar, esperarTrabajo } from './cliente';
import { useToast } from '../toast';

const q = (key, ruta, opciones = {}) => ({ queryKey: key, queryFn: () => api(ruta), ...opciones });

export const useEmpresas = () => useQuery(q(['empresas'], '/empresas'));
export const useEmpresa = (id) => useQuery(q(['empresa', id], `/empresas/${id}`, { enabled: !!id }));
export const usePendientes = () => useQuery(q(['pendientes'], '/pendientes'));
export const usePeriodos = (empresaId) => useQuery(q(['periodos', empresaId], `/empresas/${empresaId}/periodos`, { enabled: !!empresaId }));
export const useHistorial = (pid) => useQuery(q(['historial', pid], `/periodos/${pid}/historial`, { enabled: !!pid }));
export const useBalanza = (id) => useQuery(q(['balanza', id], `/balanzas/${id}`, { enabled: !!id }));
export const usePapel = (id) => useQuery(q(['papel', id], `/papeles/${id}`, { enabled: !!id }));
export const useEstado = (id) => useQuery(q(['estado', id], `/estados-financieros/${id}`, { enabled: !!id }));
export const useChecklist = (pid) => useQuery(q(['checklist', pid], `/periodos/${pid}/checklist`, { enabled: !!pid }));
export const usePrevia = (pid, activo) => useQuery(q(['previa', pid], `/periodos/${pid}/resumen-ejecutivo/previa`, { enabled: !!pid && activo }));
export const useCedulas = (empresaId) => useQuery(q(['cedulas', empresaId], `/cedulas?empresaId=${empresaId}`, { enabled: !!empresaId }));
export const useCedula = (id) => useQuery(q(['cedula', id], `/cedulas/${id}`, { enabled: !!id }));
export const useFormatos = () => useQuery(q(['formatos'], '/formatos-ef'));
export const useCatalogoGeneral = () => useQuery(q(['catalogo-general'], '/catalogos/cuentas', { staleTime: Infinity }));
export const useValidacionCatalogo = () => useQuery(q(['catalogo-validacion'], '/catalogos/cuentas/validar-estructura', { staleTime: Infinity }));
export const useCatalogoEmpresa = (id) => useQuery(q(['catalogo', id], `/empresas/${id}/catalogo`, { enabled: !!id }));
export const useTiposSociedad = () => useQuery(q(['tipos-sociedad'], '/catalogos/tipos-sociedad', { staleTime: Infinity }));
export const useRegimenes = () => useQuery(q(['regimenes'], '/catalogos/regimenes-fiscales', { staleTime: Infinity }));
export const useUsuarios = (filtro = '') => useQuery(q(['usuarios', filtro], `/usuarios${filtro}`));
export const useMatriz = () => useQuery(q(['matriz'], '/roles/matriz'));
export const useParametros = () => useQuery(q(['parametros'], '/parametros'));
export const useBitacora = (filtro = '', activo = true) => useQuery(q(['bitacora', filtro], `/bitacora${filtro}`, { enabled: activo }));
export const useInpc = () => useQuery(q(['inpc'], '/indicadores/INPC'));
export const useInpcEstado = () => useQuery(q(['inpc-estado'], '/indicadores/INPC/estado'));
export const usePlantillas = () => useQuery(q(['plantillas'], '/plantillas'));
export const useAsignaciones = (id) => useQuery(q(['asignaciones', id], `/empresas/${id}/asignaciones`, { enabled: !!id }));
export const useVersion = () => useQuery(q(['version'], '/version', { staleTime: Infinity }));
export const useNotificaciones = (activo) => useQuery(q(['notificaciones'], '/notificaciones', { enabled: activo, refetchInterval: 60_000 }));

/**
 * Ejecuta una acción contra la API mostrando el resultado en un aviso y refrescando los datos.
 * Si la API responde 202 con un trabajo, espera a que termine.
 */
export function useAccion() {
  const qc = useQueryClient();
  const toast = useToast();
  const [ocupado, setOcupado] = useState(null);

  const ejecutar = useCallback(
    async (fn, { exito, clave = 'accion', silencioso = false } = {}) => {
      setOcupado(clave);
      try {
        let res = await fn();
        if (res && res.id && res.estado && ['PENDIENTE', 'PROCESANDO'].includes(res.estado) && 'progreso' in res) {
          res = await esperarTrabajo(res);
        }
        await qc.invalidateQueries({ predicate: (x) => !['catalogo-general', 'tipos-sociedad', 'regimenes', 'version'].includes(x.queryKey[0]) });
        if (exito) toast(exito);
        return res;
      } catch (e) {
        if (!silencioso) toast(e.mensaje || e.message || 'OCURRIÓ UN ERROR', 'error');
        throw e;
      } finally {
        setOcupado(null);
      }
    },
    [qc, toast],
  );
  return { ejecutar, ocupado };
}

/** Descarga un archivo de la API mostrando un aviso si falla (evita promesas sin manejar). */
export function useDescargar() {
  const toast = useToast();
  return useCallback((ruta, nombre) => descargar(ruta, nombre).catch((e) => toast(e.mensaje || e.message || 'NO SE PUDO DESCARGAR EL ARCHIVO', 'error')), [toast]);
}
