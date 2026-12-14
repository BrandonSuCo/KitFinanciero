import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FileDown, ListTree, Pencil, Search } from 'lucide-react';
import { useAuth } from '../auth';
import { api, descargar } from '../api/cliente';
import { useAccion, useCatalogoEmpresa, useCatalogoGeneral } from '../api/hooks';
import { Button, Cargando, ClaveDigital, Modal, Tabs, TextInput, cx } from '../components/ui';
import { NIVELES, RUBRO_ESTILO, fmtClave, nivelClave } from '../lib/catalogo';

const EJEMPLOS_CLAVE = [
  ['N1 RUBRO', '1000000000000000'],
  ['N2 GRUPO', '1000110000000000'],
  ['N3 CUENTA', '1000110011020000'],
  ['N4 SUBCUENTA', '1000110011020001'],
];

function EstructuraClave() {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 rounded-xl bg-slate-900 text-white px-4 py-3">
      {EJEMPLOS_CLAVE.map(([n, c]) => (
        <div key={n} className="flex items-center gap-2">
          <span className="text-xs font-semibold text-blue-200">{n}</span>
          <ClaveDigital clave={c} compacta />
        </div>
      ))}
    </div>
  );
}

/** Concepto editable en línea: se guarda al salir del campo o con Enter (solo la descripción). */
function ConceptoEditable({ clave, nombre, onGuardar }) {
  const [v, setV] = useState(nombre);
  const handleCommit = () => {
    const nuevo = v.trim();
    if (nuevo.length >= 2 && nuevo !== nombre) onGuardar(nuevo).catch(() => setV(nombre));
    else setV(nombre);
  };
  return (
    <div className="flex items-center gap-1.5">
      <input
        value={v}
        onChange={(e) => setV(e.target.value.toUpperCase())}
        onBlur={handleCommit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-full bg-transparent border-b border-dashed border-current/30 focus:border-blue-900 outline-none py-0.5 font-[inherit] text-inherit"
        aria-label={`Concepto de ${fmtClave(clave)}`}
        title="EDITAR CONCEPTO (SOLO DESCRIPCIÓN)"
      />
      <Pencil size={14} className="opacity-50 shrink-0" />
    </div>
  );
}

/** Catálogo precargado (general y de la empresa) en modal, con conceptos editables y exportación a XLSX/CSV. */
export default function CatalogoModal({ empresa, onClose }) {
  const { puede } = useAuth();
  const qc = useQueryClient();
  const { ejecutar } = useAccion();
  const [tab, setTab] = useState('general');
  const [q, setQ] = useState('');
  const general = useCatalogoGeneral();
  const propio = useCatalogoEmpresa(empresa.id);
  const fuente = tab === 'general' ? general : propio;

  // Todos los conceptos son editables; solo depende del rol (y, en el catálogo de la empresa, de que el periodo esté en captura).
  const estado = empresa.periodoActual?.estado;
  const editable = tab === 'general' ? puede('parametros') || puede('capturar') : puede('capturar') && (!estado || estado === 'CAPTURA');

  const filas = useMemo(() => {
    const base = fuente.data ?? [];
    const t = q.trim();
    const sinGuiones = t.replace(/-/g, '');
    return t ? base.filter((f) => f.nombre.includes(t) || f.clave.includes(sinGuiones) || f.codigo.includes(sinGuiones)) : base;
  }, [fuente.data, q]);

  const handleExportar = (formato) => {
    const ruta = tab === 'general' ? `/catalogos/cuentas/exportar?formato=${formato}` : `/empresas/${empresa.id}/catalogo/exportar?formato=${formato}`;
    descargar(ruta, `CATALOGO.${formato}`);
  };

  const handleConcepto = async (clave, descripcion) => {
    const ruta = tab === 'general' ? `/catalogos/cuentas/${clave}` : `/empresas/${empresa.id}/catalogo/cuentas/${clave}`;
    await ejecutar(() => api(ruta, { method: 'PATCH', body: { descripcion } }), { exito: 'CONCEPTO ACTUALIZADO (SOLO DESCRIPCIÓN).' });
    if (tab === 'general') await qc.invalidateQueries({ queryKey: ['catalogo-general'] });
  };

  const n4 = (propio.data ?? []).filter((c) => c.nivel === 4).length;

  return (
    <Modal
      open
      onClose={onClose}
      title="CATÁLOGO PRECARGADO"
      icon={ListTree}
      size="xl"
      footer={
        <>
          <span className="mr-auto text-xs font-semibold text-slate-400 self-center">{filas.length} REGISTROS</span>
          <Button variant="secondary" icon={FileDown} onClick={() => handleExportar('csv')}>
            EXPORTAR CSV
          </Button>
          <Button icon={FileDown} onClick={() => handleExportar('xlsx')}>
            EXPORTAR EXCEL
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <EstructuraClave />
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <Tabs
            tabs={[
              { id: 'general', label: 'CATÁLOGO GENERAL' },
              { id: 'empresa', label: `CATÁLOGO DE LA EMPRESA · ${n4} SUBCUENTAS N4` },
            ]}
            activo={tab}
            onChange={setTab}
          />
          <div className="p-3 border-b border-slate-100 flex flex-wrap items-center gap-3">
            <div className="relative max-w-md flex-1 min-w-[260px]">
              <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <TextInput value={q} onChange={setQ} placeholder="BUSCAR POR CÓDIGO, CLAVE O NOMBRE" className="pl-9 py-1.5" aria-label="Buscar cuenta" />
            </div>
            {editable && (
              <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                <Pencil size={14} className="text-emerald-600" /> TODOS LOS CONCEPTOS SON EDITABLES
              </span>
            )}
          </div>
          {fuente.isLoading ? (
            <Cargando />
          ) : (
            <div className="overflow-auto max-h-[55vh] scroll-fino">
              <table className="w-full text-xs">
                <thead className="text-xs font-bold text-slate-700 bg-slate-100 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2.5 text-left w-24">CÓDIGO</th>
                    <th className="px-3 py-2.5 text-left">CLAVE DIGITAL</th>
                    <th className="px-3 py-2.5 text-left min-w-[320px]">NOMBRE DE LA CUENTA</th>
                    <th className="px-3 py-2.5 text-center hidden md:table-cell">NIVEL</th>
                    <th className="px-3 py-2.5 text-center hidden md:table-cell">NATURALEZA</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => {
                    const nivel = nivelClave(f.clave);
                    const est = RUBRO_ESTILO[f.clave[0]];
                    const destacado = nivel <= 2;
                    return (
                      <tr key={f.clave} style={destacado ? { background: est.bg, color: est.text } : undefined} className="border-b border-slate-100">
                        <td className={cx('px-3 py-1.5 font-mono', destacado ? 'font-bold' : 'text-slate-600')}>{f.codigo}</td>
                        <td className="px-3 py-1.5">
                          <ClaveDigital clave={f.clave} compacta />
                        </td>
                        <td className={cx('px-3 py-1.5', nivel === 1 ? 'font-bold' : nivel === 2 ? 'font-bold pl-5' : nivel === 4 ? 'pl-10 font-medium text-violet-800' : 'pl-7 font-medium')}>
                          {editable ? <ConceptoEditable key={`${tab}-${f.clave}-${f.nombre}`} clave={f.clave} nombre={f.nombre} onGuardar={(d) => handleConcepto(f.clave, d)} /> : f.nombre}
                        </td>
                        <td className="px-3 py-1.5 text-center text-xs font-bold hidden md:table-cell whitespace-nowrap">
                          {NIVELES[nivel].corto} · {NIVELES[nivel].nombre}
                        </td>
                        <td className="px-3 py-1.5 text-center text-xs font-bold hidden md:table-cell">{f.naturaleza === 'D' ? 'DEUDORA' : 'ACREEDORA'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
