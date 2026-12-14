import { useState } from 'react';
import { ArrowRight, Building2, CalendarRange, FolderOpen, ListTree, PlayCircle } from 'lucide-react';
import { useAuth } from '../auth';
import { api } from '../api/cliente';
import { useAccion, usePeriodos } from '../api/hooks';
import { Alerta, Button, Card, Confirmar, EstadoBadge, cx } from '../components/ui';
import { ObservacionAlerta, PanelRevision } from '../components/Proceso';
import CatalogoModal from './Catalogo';
import { CedulasModal } from './Cedulas';
import { MESES } from '../lib/format';

/** Siguiente paso sugerido según el estado del periodo (un solo aviso para no saturar la vista). */
function SiguientePaso({ periodo: p, ir, onNuevoPeriodo, onCedulas }) {
  const { puede } = useAuth();
  if (!p || p.estado === 'EN_REVISION') return null;
  if (p.estado === 'CAPTURA' && p.observaciones.some((o) => !o.atendida)) return null;
  const siguiente = p.mes < 12 ? `${MESES[p.mes]} ${p.anio}` : `ENERO ${p.anio + 1}`;
  const conf = {
    CAPTURA: {
      tipo: 'info',
      titulo: 'PROCESO EN CAPTURA',
      texto: puede('capturar') ? 'CARGUE Y VALIDE LA BALANZA, GENERE LOS PAPELES DE TRABAJO Y ENVÍE A REVISIÓN.' : 'EL RESPONSABLE ESTÁ CAPTURANDO. LOS MÓDULOS 3 Y 4 SE DESBLOQUEAN AL APROBAR.',
      accion: puede('capturar') && <Button size="sm" onClick={() => ir(p.m1.guardada ? 'modulo2' : 'modulo1')}>{p.m1.guardada ? 'CONTINUAR EN MÓDULO 2' : 'CARGAR BALANZA'} <ArrowRight size={14} /></Button>,
    },
    APROBADO: {
      tipo: 'ok',
      titulo: 'PROCESO APROBADO: MÓDULOS 3 Y 4 DESBLOQUEADOS',
      texto: 'GENERE LOS ESTADOS FINANCIEROS Y EJECUTE EL CHECKLIST FINAL.',
      accion: <Button size="sm" variant="success" onClick={() => ir(p.m3.generados ? 'modulo4' : 'modulo3')}>{p.m3.generados ? 'IR A MÓDULO 4' : 'IR A MÓDULO 3'} <ArrowRight size={14} /></Button>,
    },
    PUBLICADO: {
      tipo: 'info',
      titulo: `${p.texto} PUBLICADO · FIN DE FLUJO OPERATIVO`,
      texto: 'LAS CÉDULAS AUTORIZADAS YA ESTÁN DISPONIBLES PARA EL CLIENTE.',
      accion: (
        <>
          <Button size="sm" variant="secondary" icon={FolderOpen} onClick={onCedulas}>VER CÉDULAS</Button>
          {puede('nuevoPeriodo') && <Button size="sm" icon={PlayCircle} onClick={onNuevoPeriodo}>INICIAR {siguiente}</Button>}
        </>
      ),
    },
  }[p.estado];
  return (
    <Alerta tipo={conf.tipo} titulo={conf.titulo} acciones={conf.accion}>
      {conf.texto}
    </Alerta>
  );
}

export default function Resumen({ empresa, periodo: p, ir, abrir }) {
  const { puede } = useAuth();
  const { ejecutar, ocupado } = useAccion();
  const [modal, setModal] = useState(abrir ?? null);
  const [verTodos, setVerTodos] = useState(false);
  const periodos = usePeriodos(empresa.id).data ?? [];
  const fs = empresa.firmas ?? {};
  const siguiente = p ? (p.mes < 12 ? `${MESES[p.mes]} ${p.anio}` : `ENERO ${p.anio + 1}`) : '';

  const handleCerrarModal = () => {
    setModal(null);
    if (abrir) ir('resumen');
  };
  const handleNuevoPeriodo = async () => {
    try {
      await ejecutar(() => api(`/empresas/${empresa.id}/periodos`, { method: 'POST' }), { exito: `SE INICIÓ ${siguiente} EN ESTADO CAPTURA.`, clave: 'nuevo' });
      setModal(null);
      ir('modulo1');
    } catch {
      /* el aviso de error ya se mostró */
    }
  };

  const datos = [
    ['TIPO DE SOCIEDAD', empresa.tipoSociedad],
    ['¿TIENE TRABAJADORES?', empresa.tieneTrabajadores ? 'SÍ' : 'NO'],
    ['PORTAL DEL CLIENTE', empresa.accesoCliente ? 'HABILITADO' : 'NO HABILITADO'],
    ['RESPONSABLE (ELABORA)', fs.elaboro?.nombre ?? 'SIN ASIGNAR'],
    ['REVISA', fs.reviso?.nombre ?? 'SIN ASIGNAR'],
    ['AUTORIZA', fs.autorizo?.nombre ?? 'SIN ASIGNAR'],
  ];
  const listaPeriodos = verTodos ? periodos : periodos.slice(0, 5);

  return (
    <div className="space-y-5">
      <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-wrap items-center gap-4">
        <div className="bg-blue-50 text-blue-900 p-3 rounded-xl">
          <Building2 size={26} />
        </div>
        <div className="flex-1 min-w-[220px]">
          <h2 className="text-xl font-bold text-slate-800 leading-tight">{empresa.nombre}</h2>
          <p className="text-xs font-normal text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono">{empresa.rfc}</span>
            {p && (
              <span className="flex items-center gap-1">
                <CalendarRange size={13} /> {p.texto}
              </span>
            )}
            {p && <EstadoBadge estado={p.estado} />}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={ListTree} onClick={() => setModal('catalogo')}>
            CATÁLOGO PRECARGADO
          </Button>
          <Button variant="secondary" icon={FolderOpen} onClick={() => setModal('cedulas')}>
            CATÁLOGO DE CÉDULAS
          </Button>
        </div>
      </section>

      {!p && <Alerta tipo="warn" titulo="LA EMPRESA NO TIENE PERIODOS ABIERTOS" />}
      <ObservacionAlerta periodo={p} ir={puede('capturar') ? ir : null} />
      <PanelRevision periodo={p} />
      <SiguientePaso periodo={p} ir={ir} onNuevoPeriodo={() => setModal('nuevo')} onCedulas={() => setModal('cedulas')} />

      <div className="grid md:grid-cols-5 gap-5">
        <Card title="DATOS CLAVE" className="md:col-span-3">
          <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-3">
            {datos.map(([l, v]) => (
              <div key={l}>
                <dt className="text-xs font-semibold text-slate-400 tracking-wide">{l}</dt>
                <dd className="text-xs font-bold text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="PERIODOS" className="md:col-span-2" bodyClass="p-0">
          <ul className="divide-y divide-slate-50">
            {listaPeriodos.map((x) => (
              <li key={x.id} className={cx('px-5 py-2 flex items-center justify-between gap-2', x.id === p?.id && 'bg-blue-50/60')}>
                <span className="text-xs font-bold text-slate-700">{x.texto}</span>
                <EstadoBadge estado={x.estado} />
              </li>
            ))}
          </ul>
          {periodos.length > 5 && (
            <button onClick={() => setVerTodos((v) => !v)} className="w-full py-2 text-xs font-bold text-blue-800 hover:bg-slate-50 border-t border-slate-100">
              {verTodos ? 'VER MENOS' : `VER LOS ${periodos.length} PERIODOS`}
            </button>
          )}
        </Card>
      </div>

      {modal === 'catalogo' && <CatalogoModal empresa={empresa} onClose={handleCerrarModal} />}
      {modal === 'cedulas' && <CedulasModal empresa={empresa} periodo={p} onClose={handleCerrarModal} />}
      <Confirmar open={modal === 'nuevo'} titulo="INICIAR SIGUIENTE PERIODO" icon={PlayCircle} textoConfirmar={`INICIAR ${siguiente}`} cargando={ocupado === 'nuevo'} onCancelar={() => setModal(null)} onConfirmar={handleNuevoPeriodo}>
        <p>
          SE ABRIRÁ {siguiente} EN ESTADO CAPTURA. LAS CÉDULAS DE {p?.texto} PERMANECEN PUBLICADAS.
        </p>
      </Confirmar>
    </div>
  );
}
