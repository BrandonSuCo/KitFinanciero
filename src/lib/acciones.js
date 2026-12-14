import { useStore } from '../store';
import { ANIO, procesoVacio, tiposCedulaEmpresa } from '../data/seed';
import { fmtClave } from '../data/catalogo';
import { periodoLabel, uid } from './format';

/** Acciones del flujo operativo sobre una empresa (todas quedan en la bitácora). */
export function useAcciones(empresa) {
  const { actualizarProceso, actualizarEmpresa, toast, usuario } = useStore();
  const id = empresa?.id;
  const per = empresa ? periodoLabel(empresa.proceso.mes, ANIO) : '';
  const ahora = () => new Date().toISOString();

  return {
    cargarBalanza(archivo, version) {
      actualizarProceso(id, (p) => ({ ...p, m1: { archivo, version, fechaCarga: ahora(), guardada: false }, m2: { ...p.m2, generados: false } }), {
        accion: 'BALANZA CARGADA',
        detalle: archivo,
      });
    },
    crearClave(clave, nombre) {
      actualizarEmpresa(id, (e) => ({ ...e, subcuentas: [...e.subcuentas.filter((s) => s.clave !== clave), { clave, nombre }] }), {
        accion: 'CLAVE CONTABLE CREADA',
        detalle: `${fmtClave(clave)} ${nombre}`,
      });
      toast(`CLAVE ${fmtClave(clave)} AGREGADA AL CATÁLOGO DE LA EMPRESA.`);
    },
    editarConcepto(clave, desc, anterior) {
      actualizarEmpresa(id, (e) => ({ ...e, conceptos: { ...e.conceptos, [clave]: desc } }), {
        accion: 'CONCEPTO EDITADO',
        detalle: `${fmtClave(clave)}: ${anterior} → ${desc}`,
      });
      toast('CONCEPTO ACTUALIZADO (SOLO DESCRIPCIÓN).');
    },
    guardarBalanza() {
      actualizarProceso(id, (p) => ({ ...p, m1: { ...p.m1, guardada: true } }), { accion: 'BALANZA VALIDADA Y GUARDADA', detalle: per });
      toast('BALANZA VALIDADA Y GUARDADA. EL MÓDULO 2 QUEDA HABILITADO.');
    },
    cargarPlantilla(nombre) {
      actualizarProceso(id, (p) => ({ ...p, m2: { ...p.m2, plantilla: true } }), { accion: 'PLANTILLA EXCEL CARGADA', detalle: nombre });
    },
    guardarDatos(datos) {
      actualizarProceso(id, (p) => ({ ...p, m2: { ...p.m2, datos } }), { accion: 'INFORMACIÓN ADICIONAL CAPTURADA', detalle: Object.keys(datos).join(', ').toUpperCase() });
      toast('DATOS COMPLETOS: YA PUEDE GENERAR LOS PAPELES DE TRABAJO.');
    },
    generarPapeles() {
      actualizarProceso(
        id,
        (p) => ({ ...p, m2: { ...p.m2, generados: true, discrepancia: p.m2.requiereRecalculo ? false : p.m2.discrepancia, requiereRecalculo: false } }),
        { accion: 'PAPELES DE TRABAJO GENERADOS', detalle: 'ISR · IVA · SEG. SOCIAL · FISCAL · INFORMATIVAS · CIERRE' },
      );
      toast('PAPELES DE TRABAJO GENERADOS AUTOMÁTICAMENTE.');
    },
    enviarRevision() {
      actualizarProceso(id, (p) => ({ ...p, estado: 'EN_REVISION', observaciones: p.observaciones.map((o) => ({ ...o, atendida: true })) }), {
        accion: 'ENVIADO A REVISIÓN',
        detalle: per,
      });
      toast('PROCESO ENVIADO A REVISIÓN DEL ROL SUPERIOR.');
    },
    aprobar() {
      actualizarProceso(id, (p) => ({ ...p, estado: 'APROBADO' }), { accion: 'PROCESO APROBADO', detalle: 'MÓDULOS 3 Y 4 DESBLOQUEADOS' });
      toast('PROCESO APROBADO: MÓDULOS 3 Y 4 DESBLOQUEADOS.');
    },
    devolver(texto) {
      actualizarProceso(
        id,
        (p) => ({ ...p, estado: 'CAPTURA', observaciones: [{ id: uid('o'), tipo: 'DEVOLUCION', texto, usuarioId: usuario.id, fecha: ahora(), atendida: false }, ...p.observaciones] }),
        { accion: 'DEVUELTO A CAPTURA', detalle: texto },
      );
      toast('PROCESO DEVUELTO A CAPTURA CON OBSERVACIONES.', 'warn');
    },
    generarEF(cfg) {
      actualizarProceso(
        id,
        (p) => ({ ...p, m3: { ...p.m3, ...cfg, generados: true }, m4: p.estado === 'APROBADO' ? { ejecutado: false, ok: null, fecha: null } : p.m4 }),
        { accion: 'ESTADOS FINANCIEROS GENERADOS', detalle: `${cfg.formato?.nombre ?? ''} · ${cfg.alcance === 'MENSUAL' ? 'COMPARATIVO MENSUAL' : 'PERIODO ESPECÍFICO'}` },
      );
      toast('ESTADOS FINANCIEROS GENERADOS.');
    },
    guardarFormatoCliente(formato) {
      actualizarEmpresa(id, (e) => ({ ...e, formatoEF: formato }), { accion: 'FORMATO PERSONALIZADO GUARDADO', detalle: formato.nombre });
    },
    ejecutarM4(ok, maxDif) {
      actualizarProceso(id, (p) => ({ ...p, m4: { ejecutado: true, ok, fecha: ahora() } }), {
        accion: 'CHECKLIST FINAL EJECUTADO',
        detalle: ok ? `DENTRO DE TOLERANCIA (DIF. MÁX. $${maxDif.toFixed(2)})` : `DISCREPANCIA DE $${maxDif.toFixed(2)} — BLOQUEO DE AUDITORÍA`,
      });
    },
    detenerEmision(texto) {
      actualizarProceso(
        id,
        (p) => ({
          ...p,
          estado: 'CAPTURA',
          m2: { ...p.m2, requiereRecalculo: true },
          m3: { ...p.m3, generados: false },
          m4: { ejecutado: false, ok: null, fecha: null },
          observaciones: [{ id: uid('o'), tipo: 'DISCREPANCIA', texto, usuarioId: usuario.id, fecha: ahora(), atendida: false }, ...p.observaciones],
        }),
        { accion: 'EMISIÓN DETENIDA POR DISCREPANCIAS', detalle: texto },
      );
      toast('EMISIÓN DETENIDA. SE DEVOLVIÓ A CAPTURA PARA CORRECCIÓN.', 'warn');
    },
    publicar() {
      actualizarEmpresa(
        id,
        (e) => {
          const mes = e.proceso.mes;
          const nuevas = tiposCedulaEmpresa(e).map((tipo) => ({ id: `${e.id}-${mes}-${tipo}`, mes, anio: ANIO, tipo, publicada: ahora(), autorizo: usuario.id }));
          return {
            ...e,
            cedulas: [...e.cedulas.filter((c) => c.mes !== mes || c.anio !== ANIO), ...nuevas],
            proceso: { ...e.proceso, estado: 'PUBLICADO' },
          };
        },
        { accion: 'RESUMEN EJECUTIVO PUBLICADO', detalle: `${per} · CÉDULAS AUTORIZADAS EN CATÁLOGO` },
      );
      toast('RESUMEN EJECUTIVO EMITIDO Y PUBLICADO EN EL CATÁLOGO DE CÉDULAS.');
    },
    nuevoPeriodo() {
      const mes = empresa.proceso.mes + 1;
      actualizarProceso(id, () => procesoVacio(mes, 'LIMPIO'), { accion: 'PERIODO INICIADO', detalle: periodoLabel(mes, ANIO) });
      toast(`SE INICIÓ EL PERIODO ${periodoLabel(mes, ANIO)} EN ESTADO CAPTURA.`);
    },
  };
}
