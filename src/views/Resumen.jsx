import { useState } from 'react';
import { ArrowRight, Building2, CalendarRange, CircleCheck, FolderOpen, History, Lock, PlayCircle, Workflow } from 'lucide-react';
import { useStore } from '../store';
import { Alerta, Button, Card, EstadoBadge, Modal, PageHeader, cx } from '../components/ui';
import { ObservacionAlerta, PanelRevision } from '../components/Proceso';
import { ANIO, firmas, puede, usuarioPorId } from '../data/seed';
import { useAcciones } from '../lib/acciones';
import { MESES, fechaHora, periodoLabel } from '../lib/format';
import { pasos, periodoEmpresa } from '../lib/flujo';

const DESCRIPCION_PASO = {
  catalogo: 'CATÁLOGO GENERAL PRECARGADO (16 DÍGITOS, 4 NIVELES).',
  modulo1: 'CARGA DE BALANZA, 5 VALIDACIONES Y EDICIÓN DE CONCEPTOS.',
  modulo2: 'PLANTILLA EXCEL, INFORMACIÓN ADICIONAL Y PAPELES DE TRABAJO.',
  resumen: 'EL ROL SUPERIOR APRUEBA O DEVUELVE CON OBSERVACIONES.',
  modulo3: 'FORMATO, ALCANCE TEMPORAL Y 4 ESTADOS FINANCIEROS.',
  modulo4: 'CRUCES ENTRE M1, M2 Y M3 CON TOLERANCIA Y CHECKLIST.',
  cedulas: 'RESUMEN EJECUTIVO EMITIDO Y PUBLICADO AL CLIENTE.',
};

export default function Resumen({ empresa, ir }) {
  const { state, usuario } = useStore();
  const acc = useAcciones(empresa);
  const [confirmar, setConfirmar] = useState(false);
  const p = empresa.proceso;
  const fs = firmas();
  const bitacora = state.bitacora.filter((b) => b.empresaId === empresa.id).slice(0, 12);
  const datos = [
    ['RAZÓN SOCIAL', empresa.nombre],
    ['RFC', empresa.rfc],
    ['TIPO DE SOCIEDAD', empresa.tipoSociedad],
    ['RÉGIMEN', empresa.regimen],
    ['INPC APLICABLE', empresa.inpc || 'SE SOLICITA EN M2'],
    ['COEFICIENTE DE UTILIDAD', empresa.coeficienteUtilidad || p.m2.datos?.coeficiente || 'SE SOLICITA EN M2'],
    ['¿TIENE TRABAJADORES?', empresa.tieneTrabajadores ? 'SÍ' : 'NO'],
    ['ACCESO DEL CLIENTE', empresa.clienteAcceso ? 'SÍ' : 'NO'],
    ['ELABORÓ (BD)', fs.elaboro.nombre],
    ['REVISÓ (BD)', fs.reviso.nombre],
    ['AUTORIZÓ (BD)', fs.autorizo.nombre],
    ['CÉDULAS PUBLICADAS', `${empresa.cedulas.length}`],
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="RESUMEN DE EMPRESA"
        subtitulo="INFORMACIÓN GENERAL, ESTADO DEL PROCESO Y PARÁMETROS DE CÁLCULO"
        icon={Building2}
        acciones={
          <div className="flex items-center gap-3">
            <EstadoBadge estado={p.estado} grande />
            <div className="bg-white border-2 border-blue-100 rounded-lg px-3 py-1.5 flex items-center gap-2.5">
              <div className="bg-blue-900 text-white p-1.5 rounded-md">
                <CalendarRange size={16} />
              </div>
              <div>
                <p className="text-[9px] font-black text-blue-900 tracking-widest">MES DE CÁLCULO</p>
                <p className="text-sm font-black text-slate-800">{periodoEmpresa(empresa)}</p>
              </div>
            </div>
          </div>
        }
      />

      <ObservacionAlerta empresa={empresa} ir={puede(usuario.rol, 'capturar') ? ir : null} />
      <PanelRevision empresa={empresa} />

      {p.estado === 'APROBADO' && (
        <Alerta
          tipo="ok"
          titulo="PROCESO APROBADO: MÓDULOS 3 Y 4 DESBLOQUEADOS"
          acciones={
            <Button size="sm" variant="success" onClick={() => ir(p.m3.generados ? 'modulo4' : 'modulo3')}>
              {p.m3.generados ? 'IR A MÓDULO 4' : 'GENERAR ESTADOS FINANCIEROS'} <ArrowRight size={14} />
            </Button>
          }
        >
          GENERE LOS ESTADOS FINANCIEROS Y EJECUTE EL CHECKLIST FINAL. LA PUBLICACIÓN LA AUTORIZA EL SOCIO O SA.
        </Alerta>
      )}

      {p.estado === 'PUBLICADO' && (
        <Alerta
          tipo="info"
          titulo={`PERIODO ${periodoEmpresa(empresa)} PUBLICADO · FIN DE FLUJO OPERATIVO`}
          acciones={
            <>
              <Button size="sm" variant="secondary" icon={FolderOpen} onClick={() => ir('cedulas')}>
                VER CÉDULAS
              </Button>
              {puede(usuario.rol, 'nuevoPeriodo') && p.mes < 11 && (
                <Button size="sm" icon={PlayCircle} onClick={() => setConfirmar(true)}>
                  INICIAR {MESES[p.mes + 1]} {ANIO}
                </Button>
              )}
            </>
          }
        >
          EL RESUMEN EJECUTIVO Y LAS CÉDULAS AUTORIZADAS YA ESTÁN DISPONIBLES PARA DESCARGA DEL CLIENTE.
        </Alerta>
      )}

      {p.estado === 'CAPTURA' && !empresa.proceso.observaciones.some((o) => !o.atendida) && (
        <Alerta
          tipo="info"
          titulo="PROCESO EN CAPTURA"
          acciones={
            puede(usuario.rol, 'capturar') && (
              <Button size="sm" onClick={() => ir(p.m1.guardada ? 'modulo2' : 'modulo1')}>
                {p.m1.guardada ? 'CONTINUAR EN MÓDULO 2' : 'CARGAR BALANZA (MÓDULO 1)'} <ArrowRight size={14} />
              </Button>
            )
          }
        >
          {puede(usuario.rol, 'capturar')
            ? 'CARGUE Y VALIDE LA BALANZA, GENERE LOS PAPELES DE TRABAJO Y ENVÍE A REVISIÓN.'
            : 'EL CONTADOR ESTÁ CAPTURANDO LA INFORMACIÓN. LOS MÓDULOS 3 Y 4 PERMANECEN BLOQUEADOS HASTA LA APROBACIÓN.'}
        </Alerta>
      )}

      <div className="grid lg:grid-cols-5 gap-6">
        <Card title="DATOS DE LA ENTIDAD" icon={Building2} className="lg:col-span-3">
          <dl className="grid sm:grid-cols-2 gap-x-8 gap-y-3">
            {datos.map(([l, v]) => (
              <div key={l} className="flex justify-between gap-3 border-b border-slate-50 pb-2">
                <dt className="text-[10px] font-black text-slate-400 tracking-wider">{l}</dt>
                <dd className="text-xs font-black text-slate-800 text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card title="FLUJO DEL PERIODO" icon={Workflow} className="lg:col-span-2" bodyClass="p-0">
          <ol>
            {pasos(empresa).map((s, i) => (
              <li key={s.label} className="flex items-center gap-3 px-5 py-2.5 border-b border-slate-50 last:border-0">
                <span
                  className={cx(
                    'h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-black shrink-0',
                    s.estado === 'hecho' ? 'bg-emerald-100 text-emerald-700' : s.estado === 'actual' ? 'bg-blue-900 text-white' : 'bg-slate-100 text-slate-400',
                  )}
                >
                  {s.estado === 'hecho' ? <CircleCheck size={15} /> : s.estado === 'bloqueado' ? <Lock size={12} /> : i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-black text-slate-800">{s.label}</p>
                  <p className="text-[10px] font-semibold text-slate-400 truncate">{DESCRIPCION_PASO[s.id]}</p>
                </div>
                <button onClick={() => ir(s.id)} className="text-blue-900 hover:bg-blue-50 rounded p-1" title="IR">
                  <ArrowRight size={15} />
                </button>
              </li>
            ))}
          </ol>
        </Card>
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        <Card title="BITÁCORA DE LA EMPRESA" icon={History} className="lg:col-span-3" bodyClass="p-0">
          {bitacora.length === 0 ? (
            <p className="p-5 text-xs font-semibold text-slate-400">SIN MOVIMIENTOS REGISTRADOS.</p>
          ) : (
            <ul className="divide-y divide-slate-50">
              {bitacora.map((b) => {
                const u = usuarioPorId(b.usuarioId);
                return (
                  <li key={b.id} className="px-5 py-2.5 flex gap-3">
                    <span className="mt-1.5 h-2 w-2 rounded-full bg-blue-600 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-black text-slate-800">
                        {b.accion} {b.detalle && <span className="font-semibold text-slate-500">· {b.detalle}</span>}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-400">
                        {u?.nombre} ({u?.rol}) · {fechaHora(b.fecha)}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card title={`HISTORIAL DE PERIODOS ${ANIO}`} icon={CalendarRange} className="lg:col-span-2" bodyClass="p-0">
          <ul className="divide-y divide-slate-50 max-h-[360px] overflow-y-auto scroll-fino">
            {MESES.map((m, i) => {
              const n = empresa.cedulas.filter((c) => c.mes === i).length;
              const actual = i === p.mes;
              return (
                <li key={m} className={cx('px-5 py-2 flex items-center justify-between', actual && 'bg-blue-50/60')}>
                  <span className={cx('text-[11px] font-black', i > p.mes ? 'text-slate-300' : 'text-slate-700')}>{periodoLabel(i, ANIO)}</span>
                  {actual ? (
                    <EstadoBadge estado={p.estado} />
                  ) : n > 0 ? (
                    <button onClick={() => ir('cedulas')} className="text-[10px] font-black text-blue-800 hover:underline">
                      PUBLICADO · {n} CÉDULAS
                    </button>
                  ) : (
                    <span className="text-[10px] font-bold text-slate-300">—</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      </div>

      <Modal
        open={confirmar}
        onClose={() => setConfirmar(false)}
        title="INICIAR SIGUIENTE PERIODO"
        icon={PlayCircle}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmar(false)}>
              CANCELAR
            </Button>
            <Button
              icon={PlayCircle}
              onClick={() => {
                acc.nuevoPeriodo();
                setConfirmar(false);
                ir('modulo1');
              }}
            >
              INICIAR {MESES[p.mes + 1]}
            </Button>
          </>
        }
      >
        <p className="text-sm font-semibold text-slate-600">
          SE ABRIRÁ EL PERIODO {MESES[p.mes + 1]} {ANIO} EN ESTADO CAPTURA. LAS CÉDULAS DE {periodoEmpresa(empresa)} PERMANECEN PUBLICADAS.
        </p>
      </Modal>
    </div>
  );
}
