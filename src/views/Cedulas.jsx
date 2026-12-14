import { useMemo, useState } from 'react';
import { Building2, CalendarRange, CircleCheck, Download, Eye, FileCheck, FileText, FolderOpen, LogOut, Package, Printer } from 'lucide-react';
import { useStore } from '../store';
import { Badge, Button, Modal, PageHeader, Select, Tabs, Vacio, cx } from '../components/ui';
import { DocumentoCedula, filasCSV } from '../components/Documentos';
import { iniciales } from '../components/EmpresaLayout';
import { ANIO, TIPOS_CEDULA, usuarioPorId } from '../data/seed';
import { MESES, descargarCSV, fecha } from '../lib/format';

/** Catálogo de cédulas autorizadas de una empresa (consulta y descarga). */
export function CatalogoCedulas({ empresa, modoCliente }) {
  const [tipo, setTipo] = useState('TODAS');
  const [ver, setVer] = useState(null);
  const grupos = useMemo(() => {
    const lista = empresa.cedulas.filter((c) => tipo === 'TODAS' || c.tipo === tipo);
    const porMes = {};
    for (const c of lista) (porMes[c.mes] ??= []).push(c);
    return Object.entries(porMes)
      .map(([mes, cs]) => ({ mes: Number(mes), cedulas: cs.sort((a, b) => Object.keys(TIPOS_CEDULA).indexOf(a.tipo) - Object.keys(TIPOS_CEDULA).indexOf(b.tipo)) }))
      .sort((a, b) => b.mes - a.mes);
  }, [empresa.cedulas, tipo]);

  const descargar = (c) => descargarCSV(`${c.tipo}_${empresa.rfc}_${MESES[c.mes]}_${c.anio}.csv`, filasCSV(empresa, c));
  const descargarPaquete = (g) =>
    descargarCSV(
      `CEDULAS_${empresa.rfc}_${MESES[g.mes]}_${ANIO}.csv`,
      g.cedulas.flatMap((c) => [...filasCSV(empresa, c), [], ['------------------------------------------------'], []]),
    );
  const enProceso = empresa.proceso.estado !== 'PUBLICADO';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
            {empresa.cedulas.length} CÉDULAS AUTORIZADAS
          </Badge>
          {enProceso && (
            <Badge className="bg-amber-50 text-amber-700 border-amber-200" icon={CalendarRange}>
              {MESES[empresa.proceso.mes]} {ANIO}: EN ELABORACIÓN
            </Badge>
          )}
        </div>
        <div className="w-72">
          <Select value={tipo} onChange={setTipo} className="py-1.5 text-xs">
            <option value="TODAS">TODOS LOS TIPOS DE CÉDULA</option>
            {Object.entries(TIPOS_CEDULA).map(([k, v]) => (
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
          <div key={g.mes} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className={cx('px-5 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100', gi === 0 ? 'bg-blue-50' : 'bg-slate-50')}>
              <div className="flex items-center gap-2">
                <CalendarRange size={16} className="text-blue-900" />
                <span className="text-sm font-black text-slate-800">
                  {MESES[g.mes]} {ANIO}
                </span>
                {gi === 0 && <Badge className="bg-blue-900 text-white border-blue-900">MÁS RECIENTE</Badge>}
                <span className="text-[10px] font-bold text-slate-500">{g.cedulas.length} CÉDULA(S)</span>
              </div>
              <Button size="sm" variant="secondary" icon={Package} onClick={() => descargarPaquete(g)}>
                DESCARGAR PAQUETE
              </Button>
            </div>
            <ul className="divide-y divide-slate-50">
              {g.cedulas.map((c) => (
                <li key={c.id} className="px-5 py-2.5 flex flex-wrap items-center gap-3">
                  <div className={cx('p-2 rounded-lg', c.tipo === 'RESUMEN' ? 'bg-blue-900 text-white' : 'bg-slate-100 text-slate-600')}>
                    {c.tipo === 'RESUMEN' ? <FileCheck size={16} /> : <FileText size={16} />}
                  </div>
                  <div className="flex-1 min-w-[200px]">
                    <p className="text-xs font-black text-slate-800">{TIPOS_CEDULA[c.tipo]}</p>
                    <p className="text-[10px] font-semibold text-slate-500">
                      AUTORIZADA · {fecha(c.publicada)} · {usuarioPorId(c.autorizo)?.nombre}
                    </p>
                  </div>
                  <Button size="sm" variant="ghost" icon={Eye} onClick={() => setVer(c)}>
                    VER
                  </Button>
                  <Button size="sm" variant={modoCliente ? 'primary' : 'secondary'} icon={Download} onClick={() => descargar(c)}>
                    DESCARGAR
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      <Modal
        open={!!ver}
        onClose={() => setVer(null)}
        title={ver ? `${TIPOS_CEDULA[ver.tipo]} · ${MESES[ver.mes]} ${ver.anio}` : ''}
        icon={FileCheck}
        size="lg"
        footer={
          ver && (
            <>
              <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
                IMPRIMIR / PDF
              </Button>
              <Button icon={Download} onClick={() => descargar(ver)}>
                DESCARGAR CSV
              </Button>
            </>
          )
        }
      >
        {ver && <DocumentoCedula empresa={empresa} cedula={ver} />}
      </Modal>
    </div>
  );
}

export function CedulasEmpresa({ empresa }) {
  return (
    <div className="space-y-6">
      <PageHeader titulo="CATÁLOGO DE CÉDULAS" subtitulo="CÉDULAS AUTORIZADAS Y PUBLICADAS PARA EL CLIENTE · DESCARGA" icon={FolderOpen} />
      {!empresa.clienteAcceso && (
        <p className="text-[11px] font-black text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2">
          ESTA EMPRESA NO TIENE ACCESO DE CLIENTE ACTIVO (EL SA PUEDE HABILITARLO EN LA EDICIÓN DE LA EMPRESA).
        </p>
      )}
      <CatalogoCedulas empresa={empresa} />
    </div>
  );
}

/** Vista del ROL CLIENTE: solo catálogo de cédulas y descarga de cédulas autorizadas. */
export function PortalCliente() {
  const { state, usuario, setUsuario } = useStore();
  const empresas = state.empresas.filter((e) => e.clienteAcceso);
  const [activa, setActiva] = useState(empresas[0]?.id);
  const empresa = empresas.find((e) => e.id === activa) ?? empresas[0];

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-blue-950 text-white">
        <div className="max-w-6xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 rounded-lg p-1.5">
              <Building2 size={18} />
            </div>
            <div>
              <p className="font-black tracking-widest text-sm leading-none">KIT FINANCIERO 2026</p>
              <p className="text-[9px] font-bold text-blue-300 tracking-[0.3em] mt-1">PORTAL DEL CLIENTE</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-blue-700 flex items-center justify-center font-black text-xs">{iniciales(usuario.nombre)}</div>
              <div>
                <p className="text-[11px] font-black leading-tight">{usuario.nombre}</p>
                <p className="text-[9px] font-bold text-blue-300">ROL: CLIENTE</p>
              </div>
            </div>
            <button onClick={() => setUsuario(null)} className="text-blue-200 hover:text-white flex items-center gap-1 text-[10px] font-black">
              <LogOut size={16} /> SALIR
            </button>
          </div>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-4 lg:px-8 py-8 space-y-6">
        <PageHeader titulo="CATÁLOGO DE CÉDULAS" subtitulo="CONSULTA Y DESCARGA DE CÉDULAS AUTORIZADAS POR EL DESPACHO" icon={FolderOpen} />
        {empresas.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200">
            <Vacio icon={Building2} titulo="NO HAY EMPRESAS ASIGNADAS">
              CONTACTE AL DESPACHO PARA QUE HABILITE EL ACCESO A SUS EMPRESAS.
            </Vacio>
          </div>
        ) : (
          <>
            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
              <Tabs tabs={empresas.map((e) => ({ id: e.id, label: e.nombre, icon: Building2 }))} activo={empresa.id} onChange={setActiva} />
              <div className="px-5 py-3 text-[11px] font-bold text-slate-500 flex flex-wrap gap-4">
                <span>RFC: {empresa.rfc}</span>
                <span>SOCIEDAD: {empresa.tipoSociedad}</span>
              </div>
            </div>
            <CatalogoCedulas empresa={empresa} modoCliente key={empresa.id} />
          </>
        )}
      </main>
    </div>
  );
}
