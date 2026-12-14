import { ANIO, puede } from '../data/seed';
import { periodoLabel } from './format';

export const ESTADOS = {
  CAPTURA: { label: 'CAPTURA', clase: 'bg-slate-100 text-slate-700 border-slate-300', dot: 'bg-slate-400' },
  EN_REVISION: { label: 'EN REVISIÓN', clase: 'bg-amber-100 text-amber-800 border-amber-300', dot: 'bg-amber-500' },
  APROBADO: { label: 'APROBADO', clase: 'bg-emerald-100 text-emerald-800 border-emerald-300', dot: 'bg-emerald-500' },
  PUBLICADO: { label: 'PUBLICADO', clase: 'bg-blue-100 text-blue-800 border-blue-300', dot: 'bg-blue-600' },
};

export const desbloqueado34 = (e) => ['APROBADO', 'PUBLICADO'].includes(e.proceso.estado);
export const enCaptura = (e) => e.proceso.estado === 'CAPTURA';
export const observacionPendiente = (p) => (p.estado === 'CAPTURA' ? p.observaciones.find((o) => !o.atendida) : null);
export const periodoEmpresa = (e) => periodoLabel(e.proceso.mes, ANIO);

/** Pasos del flujo operativo (diagrama) con su estado para el stepper. */
export function pasos(e) {
  const p = e.proceso;
  const ok34 = desbloqueado34(e);
  const m2ok = p.m2.generados && !p.m2.requiereRecalculo;
  return [
    { id: 'catalogo', label: 'CATÁLOGO', estado: 'hecho' },
    { id: 'modulo1', label: 'M1 BALANZA', estado: p.m1.guardada ? 'hecho' : 'actual' },
    { id: 'modulo2', label: 'M2 PAPELES', estado: !p.m1.guardada ? 'bloqueado' : m2ok ? 'hecho' : 'actual' },
    { id: 'resumen', label: 'REVISIÓN', estado: ok34 ? 'hecho' : p.estado === 'EN_REVISION' ? 'actual' : 'pendiente' },
    { id: 'modulo3', label: 'M3 ESTADOS', estado: !ok34 ? 'bloqueado' : p.m3.generados ? 'hecho' : 'actual' },
    { id: 'modulo4', label: 'M4 CHECKLIST', estado: !ok34 ? 'bloqueado' : p.m4.ok ? 'hecho' : p.m3.generados ? 'actual' : 'pendiente' },
    { id: 'cedulas', label: 'PUBLICACIÓN', estado: p.estado === 'PUBLICADO' ? 'hecho' : p.m4.ok ? 'actual' : 'bloqueado' },
  ];
}

export const avance = (e) => {
  const ps = pasos(e);
  return Math.round((ps.filter((x) => x.estado === 'hecho').length / ps.length) * 100);
};

/** Bandeja de pendientes según el rol (vista inicial después de autenticarse). */
export function pendientes(empresas, rol) {
  const out = [];
  for (const e of empresas) {
    const p = e.proceso;
    const per = periodoEmpresa(e);
    const obs = observacionPendiente(p);
    const add = (vista, titulo, tono = 'azul', detalle = per) => out.push({ empresa: e, vista, titulo, tono, detalle });

    if (p.estado === 'CAPTURA' && puede(rol, 'capturar')) {
      const tono = obs ? 'rojo' : 'azul';
      const det = obs ? `DEVUELTO: ${obs.texto}` : per;
      if (!p.m1.guardada) add('modulo1', 'CARGAR Y VALIDAR BALANZA', tono, det);
      else if (p.m2.requiereRecalculo) add('modulo2', 'RECALCULAR PAPELES DE TRABAJO', 'rojo', det);
      else if (!p.m2.generados) add('modulo2', 'GENERAR PAPELES DE TRABAJO', tono, det);
      else add('modulo2', 'ENVIAR A REVISIÓN', tono, det);
    }
    if (p.estado === 'EN_REVISION' && puede(rol, 'aprobar')) add('resumen', 'REVISAR Y APROBAR', 'ambar');
    if (p.estado === 'APROBADO') {
      if (!p.m3.generados && puede(rol, 'generarEF')) add('modulo3', 'GENERAR ESTADOS FINANCIEROS');
      else if (p.m3.generados && p.m4.ok === false && puede(rol, 'checklist')) add('modulo4', 'CHECKLIST BLOQUEADO: REPORTAR DISCREPANCIAS', 'rojo');
      else if (p.m3.generados && !p.m4.ok && puede(rol, 'checklist')) add('modulo4', 'EJECUTAR CHECKLIST FINAL');
      else if (p.m4.ok && puede(rol, 'publicar')) add('modulo4', 'AUTORIZAR Y PUBLICAR CÉDULAS', 'verde');
    }
    if (p.estado === 'PUBLICADO' && puede(rol, 'nuevoPeriodo') && p.mes < 11) add('resumen', 'INICIAR SIGUIENTE PERIODO', 'verde', `SIGUIENTE: ${periodoLabel(p.mes + 1, ANIO)}`);
  }
  const orden = { rojo: 0, ambar: 1, verde: 2, azul: 3 };
  return out.sort((a, b) => orden[a.tono] - orden[b.tono]);
}
