import { useState } from 'react';
import { ArrowRight, CircleCheck, Lock, RotateCcw, ShieldAlert, Undo2 } from 'lucide-react';
import { useAuth } from '../auth';
import { api } from '../api/cliente';
import { useAccion, usePapel } from '../api/hooks';
import { Button, Field, Modal } from './ui';
import { fechaHora, money } from '../lib/format';

const SUGERENCIAS = [
  'VERIFICAR CONCILIACIÓN BANCARIA DE LA SUBCUENTA SANTANDER.',
  'EL COEFICIENTE DE UTILIDAD NO CORRESPONDE A LA ÚLTIMA DECLARACIÓN ANUAL.',
  'REVISAR IMPORTE DEL SUA CONTRA LA NÓMINA DEL MES.',
];

export function DevolverModal({ open, onClose, onConfirmar, titulo = 'DEVOLVER A CAPTURA', textoInicial = '', cargando }) {
  const [texto, setTexto] = useState(textoInicial);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titulo}
      icon={Undo2}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button variant="warning" icon={Undo2} disabled={texto.trim().length < 3} loading={cargando} onClick={() => onConfirmar(texto.trim())}>
            DEVOLVER CON OBSERVACIONES
          </Button>
        </>
      }
    >
      <Field label="OBSERVACIONES PARA EL CONTADOR">
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value.toUpperCase())}
          rows={4}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium outline-none focus:border-blue-900"
          placeholder="DESCRIBA QUÉ DEBE CORREGIRSE..."
        />
      </Field>
      <div className="mt-3 flex flex-wrap gap-2">
        {SUGERENCIAS.map((s) => (
          <button key={s} onClick={() => setTexto(s)} className="text-xs font-normal rounded-full border border-slate-300 px-2.5 py-1 hover:bg-slate-100 text-slate-600">
            {s}
          </button>
        ))}
      </div>
    </Modal>
  );
}

/** Panel del rol superior (Resumen y módulos 3/4 bloqueados): aprobar o devolver. */
export function PanelRevision({ periodo }) {
  const { puede } = useAuth();
  const { ejecutar, ocupado } = useAccion();
  const [devolver, setDevolver] = useState(false);
  const papel = usePapel(periodo?.estado === 'EN_REVISION' ? periodo.m2.papelId : null).data?.resultado;
  if (!periodo || periodo.estado !== 'EN_REVISION') return null;

  if (!puede('aprobar')) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 flex items-center gap-3">
        <ShieldAlert className="text-amber-600" size={24} />
        <div>
          <h4 className="font-bold text-amber-900 text-sm">EN ESPERA DE REVISIÓN DEL ROL SUPERIOR</h4>
          <p className="text-xs font-medium text-amber-800 mt-0.5">EL ASESOR, SOCIO O SA DEBE APROBAR PARA DESBLOQUEAR LOS MÓDULOS 3 Y 4.</p>
        </div>
      </div>
    );
  }
  const isr = papel?.isr?.at(-1);
  const iva = papel?.iva?.at(-1);
  return (
    <div className="rounded-xl bg-blue-950 text-white shadow-lg overflow-hidden">
      <div className="p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-bold flex items-center gap-2 text-lg">
            <ShieldAlert size={24} className="text-amber-400" /> ACCIÓN REQUERIDA: REVISIÓN
          </h3>
          <p className="text-blue-200 text-xs font-normal mt-1">EL CONTADOR ENVIÓ LA INFORMACIÓN DE LOS MÓDULOS 1 Y 2. APRUEBE PARA DESBLOQUEAR LOS MÓDULOS 3 Y 4 O DEVUELVA CON OBSERVACIONES.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="warning" icon={Undo2} onClick={() => setDevolver(true)}>
            DEVOLVER
          </Button>
          <Button variant="success" icon={CircleCheck} loading={ocupado === 'aprobar'} onClick={() => ejecutar(() => api(`/periodos/${periodo.id}/aprobar`, { method: 'POST' }), { exito: 'PROCESO APROBADO: MÓDULOS 3 Y 4 DESBLOQUEADOS.', clave: 'aprobar' })}>
            APROBAR PROCESO
          </Button>
        </div>
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-blue-900/60 border-t border-blue-900">
        {[
          ['BALANZA (M1)', periodo.m1.archivo ?? '—'],
          ['INGRESOS ACUMULADOS', isr ? money(isr.ing) : '…'],
          ['ISR A PAGAR DEL MES', isr ? money(isr.aPagar) : '…'],
          ['IVA DEL MES', iva ? money(iva.saldo) : '…'],
        ].map(([l, v]) => (
          <div key={l} className="bg-blue-950 px-5 py-3">
            <p className="text-xs font-semibold text-blue-300 tracking-wide">{l}</p>
            <p className="text-sm font-bold tabular truncate">{v}</p>
          </div>
        ))}
      </div>
      {devolver && (
        <DevolverModal
          open
          cargando={ocupado === 'devolver'}
          onClose={() => setDevolver(false)}
          onConfirmar={(texto) =>
            ejecutar(() => api(`/periodos/${periodo.id}/devolver`, { method: 'POST', body: { texto } }), { exito: 'PROCESO DEVUELTO A CAPTURA CON OBSERVACIONES.', clave: 'devolver' }).then(() => setDevolver(false))
          }
        />
      )}
    </div>
  );
}

export function ObservacionAlerta({ periodo, ir }) {
  const obs = periodo?.estado === 'CAPTURA' ? periodo.observaciones.find((o) => !o.atendida) : null;
  if (!obs) return null;
  return (
    <div className="rounded-xl border-2 border-red-200 bg-red-50 p-4 flex flex-wrap items-start gap-3">
      <RotateCcw className="text-red-600 mt-0.5" size={22} />
      <div className="flex-1 min-w-[240px]">
        <h4 className="font-bold text-red-900 text-sm">{obs.tipo === 'DISCREPANCIA' ? 'EMISIÓN DETENIDA POR DISCREPANCIAS (M4)' : 'PROCESO DEVUELTO CON OBSERVACIONES'}</h4>
        <p className="text-xs font-semibold text-red-800 mt-1">“{obs.texto}”</p>
        <p className="text-xs font-normal text-red-700/80 mt-1">
          {obs.usuario} · {fechaHora(obs.fecha)}
        </p>
      </div>
      {ir && (
        <Button size="sm" variant="danger" onClick={() => ir(obs.tipo === 'DISCREPANCIA' ? 'modulo2' : 'modulo1')}>
          ATENDER <ArrowRight size={14} />
        </Button>
      )}
    </div>
  );
}

export function Bloqueado({ periodo, modulo, ir }) {
  const { puede } = useAuth();
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center justify-center min-h-[340px] bg-white rounded-2xl border border-slate-200 shadow-sm text-center p-8">
        <div className="bg-red-50 p-5 rounded-full mb-5 border-4 border-red-100">
          <Lock className="text-red-500" size={52} />
        </div>
        <h3 className="text-2xl font-black text-slate-800 mb-3">MÓDULO BLOQUEADO: {modulo}</h3>
        <p className="text-slate-500 font-normal text-sm max-w-xl leading-relaxed">
          PARA ACCEDER A LOS ESTADOS FINANCIEROS Y AL REPORTE MENSUAL, LA INFORMACIÓN DE LOS MÓDULOS 1 Y 2 DEBE SER OBLIGATORIAMENTE{' '}
          <strong className="text-red-600 font-bold">APROBADA</strong> POR EL ROL SUPERIOR.
        </p>
        {periodo?.estado === 'CAPTURA' && (
          <div className="mt-6 flex flex-col items-center gap-2">
            <p className="text-xs font-semibold text-slate-400">ESTADO ACTUAL: CAPTURA</p>
            {puede('enviarRevision') ? (
              <Button onClick={() => ir(periodo.m1.guardada ? 'modulo2' : 'modulo1')}>
                CONTINUAR CAPTURA ({periodo.m1.guardada ? 'MÓDULO 2' : 'MÓDULO 1'}) <ArrowRight size={14} />
              </Button>
            ) : (
              <p className="text-xs font-normal text-slate-500">EL CONTADOR DEBE TERMINAR LA CAPTURA Y ENVIAR A REVISIÓN.</p>
            )}
          </div>
        )}
      </div>
      <PanelRevision periodo={periodo} />
    </div>
  );
}
