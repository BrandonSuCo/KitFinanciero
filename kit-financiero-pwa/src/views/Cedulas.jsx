import { useMemo, useState } from 'react';
import { Building2, CalendarRange, CircleCheck, Download, Eye, FileCheck, FileDown, FileText, FolderOpen, Package, Printer } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api, descargar } from '../api/cliente';
import { useCedula } from '../api/hooks';
import { Badge, Button, Cargando, ErrorCarga, Modal, PageHeader, Select, Tabs, Vacio, cx } from '../components/ui';
import { DocumentoCedula } from '../components/Documentos';
import { Navbar } from '../components/Navbar';
import { fecha } from '../lib/format';

const TIPOS = {
  RESUMEN: 'RESUMEN EJECUTIVO MENSUAL',
  EF: 'ESTADOS FINANCIEROS',
  ISR: 'CÉDULA DE PAGO PROVISIONAL ISR',
  IVA: 'CÉDULA DE PAGO DEFINITIVO IVA',
  IMSS: 'CÉDULA DE CUOTAS IMSS / INFONAVIT',
  CHECKLIST: 'CHECKLIST FINAL DE CONTROL DE CALIDAD',
};

function Visor({ id, onClose }) {
  const q = useCedula(id);
  const c = q.data;
  return (
    <Modal
      open
      onClose={onClose}
      title={c ? `${c.tipoNombre} · ${c.periodoTexto}` : 'CÉDULA'}
      icon={FileCheck}
      size="lg"
      footer={
        c && (
          <>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
              IMPRIMIR
            </Button>
            <Button variant="secondary" icon={Download} onClick={() => descargar(`/cedulas/${id}/descarga?formato=csv`)}>
              CSV
            </Button>
            <Button icon={Download} onClick={() => descargar(`/cedulas/${id}/descarga?formato=pdf`)}>
              DESCARGAR PDF
            </Button>
          </>
        )
      }
    >
      {q.isLoading ? <Cargando /> : c && <DocumentoCedula empresa={{ nombre: c.empresa.nombre, rfc: c.empresa.rfc }} contenido={c.contenido} firmas={c.firmas} color={c.color} autorizadoPor={c.autorizadoPor} autorizadoEn={c.autorizadoEn} />}
    </Modal>
  );
}

/** Listado de cédulas autorizadas de una empresa, agrupado por periodo. */
export function CatalogoCedulas({ empresaId, periodoActual, modoCliente }) {
  const [tipo, setTipo] = useState('TODAS');
  const [ver, setVer] = useState(null);
  const q = useQuery({ queryKey: ['cedulas', empresaId], queryFn: () => api(`/cedulas?empresaId=${empresaId}`), enabled: !!empresaId });
  const grupos = useMemo(() => {
    const porPeriodo = new Map();
    for (const c of q.data ?? []) {
      if (tipo !== 'TODAS' && c.tipo !== tipo) continue;
      const k = `${c.anio}-${String(c.mes).padStart(2, '0')}`;
      if (!porPeriodo.has(k)) porPeriodo.set(k, { clave: k, texto: c.periodoTexto, periodoId: c.periodoId, cedulas: [] });
      porPeriodo.get(k).cedulas.push(c);
    }
    return [...porPeriodo.values()].sort((a, b) => b.clave.localeCompare(a.clave));
  }, [q.data, tipo]);

  if (q.isLoading) return <Cargando />;
  if (q.error) return <ErrorCarga error={q.error} reintentar={q.refetch} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
            {q.data.length} CÉDULAS AUTORIZADAS
          </Badge>
          {periodoActual && periodoActual.estado !== 'PUBLICADO' && (
            <Badge className="bg-amber-50 text-amber-700 border-amber-200" icon={CalendarRange}>
              {periodoActual.texto}: EN ELABORACIÓN
            </Badge>
          )}
        </div>
        <div className="w-full sm:w-72">
          <Select value={tipo} onChange={setTipo} className="py-1.5 text-xs" aria-label="Tipo de cédula">
            <option value="TODAS">TODOS LOS TIPOS DE CÉDULA</option>
            {Object.entries(TIPOS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {grupos.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200">
          <Vacio icon={FolderOpen} titulo="SIN CÉDULAS PUBLICADAS">
            LAS CÉDULAS APARECEN AQUÍ CUANDO EL SOCIO AUTORIZA Y PUBLICA EL RESUMEN EJECUTIVO MENSUAL (MÓDULO 4).
          </Vacio>
        </div>
      ) : (
        grupos.map((g, gi) => (
          <section key={g.clave} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <header className={cx('px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100', gi === 0 ? 'bg-blue-50' : 'bg-slate-50')}>
              <div className="flex items-center gap-2">
                <CalendarRange size={15} className="text-blue-900" />
                <span className="text-xs font-bold text-slate-800">{g.texto}</span>
                {gi === 0 && <Badge className="bg-blue-900 text-white border-blue-900">MÁS RECIENTE</Badge>}
              </div>
              <Button size="sm" variant="secondary" icon={Package} onClick={() => descargar(`/periodos/${g.periodoId}/cedulas/paquete`)}>
                PAQUETE ZIP
              </Button>
            </header>
            <ul className="divide-y divide-slate-50">
              {g.cedulas.map((c) => (
                <li key={c.id} className="px-4 py-2 flex flex-wrap items-center gap-3">
                  <span className={cx('p-1.5 rounded-lg', c.tipo === 'RESUMEN' ? 'bg-blue-900 text-white' : 'bg-slate-100 text-slate-600')}>{c.tipo === 'RESUMEN' ? <FileCheck size={15} /> : <FileText size={15} />}</span>
                  <div className="flex-1 min-w-[180px]">
                    <p className="text-xs font-bold text-slate-800">{c.tipoNombre}</p>
                    <p className="text-xs font-normal text-slate-500">
                      {fecha(c.autorizadoEn)} · {c.autorizadoPor}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" icon={Eye} onClick={() => setVer(c.id)}>
                    VER
                  </Button>
                  <Button size="sm" variant={modoCliente ? 'primary' : 'secondary'} icon={Download} onClick={() => descargar(`/cedulas/${c.id}/descarga?formato=pdf`)}>
                    PDF
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
      {ver && <Visor id={ver} onClose={() => setVer(null)} />}
    </div>
  );
}

/** Catálogo de cédulas de la empresa en modal (desde Resumen), con exportación del listado. */
export function CedulasModal({ empresa, periodo, onClose }) {
  const handleExportar = (formato) => descargar(`/cedulas/exportar?empresaId=${empresa.id}&formato=${formato}`, `CEDULAS.${formato}`);
  return (
    <Modal
      open
      onClose={onClose}
      title="CATÁLOGO DE CÉDULAS"
      icon={FolderOpen}
      size="lg"
      footer={
        <>
          {!empresa.accesoCliente && <span className="mr-auto self-center text-xs font-bold text-amber-700">PORTAL DEL CLIENTE NO HABILITADO PARA ESTA EMPRESA</span>}
          <Button variant="secondary" icon={FileDown} onClick={() => handleExportar('csv')}>
            EXPORTAR CSV
          </Button>
          <Button icon={FileDown} onClick={() => handleExportar('xlsx')}>
            EXPORTAR EXCEL
          </Button>
        </>
      }
    >
      <CatalogoCedulas empresaId={empresa.id} periodoActual={periodo} />
    </Modal>
  );
}

/** Vista del rol CLIENTE: catálogo de cédulas y descarga de cédulas autorizadas. */
export function PortalCliente() {
  const q = useQuery({ queryKey: ['cedulas', 'todas'], queryFn: () => api('/cedulas') });
  const empresas = useMemo(() => {
    const m = new Map();
    for (const c of q.data ?? []) if (!m.has(c.empresaId)) m.set(c.empresaId, { id: c.empresaId, nombre: c.empresa, rfc: c.rfc });
    return [...m.values()];
  }, [q.data]);
  const [activa, setActiva] = useState(null);
  const empresa = empresas.find((e) => e.id === activa) ?? empresas[0];

  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar subtitulo="PORTAL DEL CLIENTE" />
      <main className="max-w-[1920px] mx-auto px-4 lg:px-8 py-6 space-y-5">
        <PageHeader titulo="CATÁLOGO DE CÉDULAS" subtitulo="CONSULTA Y DESCARGA DE CÉDULAS AUTORIZADAS POR EL DESPACHO" icon={FolderOpen} />
        {q.isLoading ? (
          <Cargando />
        ) : empresas.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200">
            <Vacio icon={Building2} titulo="AÚN NO HAY CÉDULAS DISPONIBLES">
              CUANDO EL DESPACHO PUBLIQUE SUS CÉDULAS APARECERÁN AQUÍ.
            </Vacio>
          </div>
        ) : (
          <>
            {empresas.length > 1 && (
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <Tabs tabs={empresas.map((e) => ({ id: e.id, label: e.nombre, icon: Building2 }))} activo={empresa.id} onChange={setActiva} />
              </div>
            )}
            <p className="text-xs font-semibold text-slate-500">
              {empresa.nombre} · RFC {empresa.rfc}
            </p>
            <CatalogoCedulas empresaId={empresa.id} modoCliente key={empresa.id} />
          </>
        )}
      </main>
    </div>
  );
}
