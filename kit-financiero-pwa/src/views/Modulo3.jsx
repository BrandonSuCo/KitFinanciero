import { useMemo, useRef, useState } from 'react';
import { ArrowRight, CalendarRange, CircleCheck, FileSpreadsheet, Landmark, Palette, Pencil, Plus, Save, Search, Sparkles } from 'lucide-react';
import { useAuth } from '../auth';
import { api } from '../api/cliente';
import { useAccion, useEmpresas, useEstado, useFormatos } from '../api/hooks';
import { Button, Card, Cargando, Field, Modal, PageHeader, Select, TextInput, Vacio, cx } from '../components/ui';
import { Bloqueado } from '../components/Proceso';
import { EstadoFinanciero } from '../components/Documentos';
import { BotonesExportar } from '../components/Exportar';
import { COLORES_FORMATO, DETALLES_FORMATO } from '../lib/catalogo';
import { MESES } from '../lib/format';

const FORMATO_DEFAULT = { nombre: 'FORMATO ESTÁNDAR', color: 'AZUL', detalle: 'CUENTA', firmas: true, leyenda: 'CIFRAS EXPRESADAS EN PESOS MEXICANOS' };

const DOCUMENTOS = {
  BG: 'BALANCE GENERAL',
  ER: 'ESTADO DE RESULTADOS',
  ECC: 'MOVIMIENTOS EN CAPITAL CONTABLE',
  EFE: 'ESTADO DE FLUJOS DE EFECTIVO',
};

const ORIGENES = [
  { id: 'TODOS', label: 'TODOS' },
  { id: 'CLIENTE', label: 'DE ESTA EMPRESA' },
  { id: 'SUPERVISOR', label: 'DEL DESPACHO' },
  { id: 'COPIA', label: 'DE OTROS CLIENTES' },
];
const ORIGEN_ESTILO = {
  CLIENTE: 'bg-violet-50 text-violet-700 border-violet-200',
  SUPERVISOR: 'bg-blue-50 text-blue-800 border-blue-200',
  COPIA: 'bg-amber-50 text-amber-800 border-amber-200',
};

/** Origen con el que la API debe resolver un formato para esta empresa. */
const origenDe = (f, empresaId) => (f.origen === 'SUPERVISOR' ? 'SUPERVISOR' : f.empresaId === empresaId ? 'CLIENTE' : 'COPIA');

const MUESTRA_DOCUMENTO = [
  { n: 1, t: 'ACTIVO' },
  { n: 2, t: 'ACTIVO CIRCULANTE' },
  { n: 3, t: 'BANCOS' },
  { n: 4, t: 'BANCO CTA. PRINCIPAL' },
  { n: 3, t: 'CLIENTES' },
  { n: 2, t: 'ACTIVO NO CIRCULANTE' },
  { n: 3, t: 'EQUIPO DE TRANSPORTE' },
  { n: 1, t: 'PASIVO' },
  { n: 2, t: 'PASIVO A CORTO PLAZO' },
  { n: 3, t: 'PROVEEDORES' },
  { n: 4, t: 'PROVEEDOR NACIONAL' },
  { n: 1, t: 'CAPITAL CONTABLE' },
  { n: 3, t: 'CAPITAL SOCIAL' },
];
const NIVEL_MAX = { GRUPO: 2, CUENTA: 3, SUBCUENTA: 4 };

// ------------------------------------------------------------------ formatos

function FormatoForm({ titulo, inicial, onGuardar, onClose, cargando }) {
  const [f, setF] = useState(inicial);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const handleSubmit = (e) => {
    e.preventDefault();
    if (f.nombre.trim().length >= 3) onGuardar(f);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={titulo}
      icon={Palette}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button icon={Save} type="submit" form="form-formato" disabled={f.nombre.trim().length < 3} loading={cargando}>
            GUARDAR FORMATO
          </Button>
        </>
      }
    >
      <form id="form-formato" onSubmit={handleSubmit} className="grid md:grid-cols-2 gap-4">
        <Field label="NOMBRE DEL FORMATO" className="md:col-span-2">
          <TextInput value={f.nombre} onChange={set('nombre')} />
        </Field>
        <Field label="COLOR INSTITUCIONAL">
          <div className="flex gap-2">
            {Object.entries(COLORES_FORMATO).map(([k, c]) => (
              <button key={k} type="button" onClick={() => set('color')(k)} aria-pressed={f.color === k} className={cx('h-9 flex-1 rounded-lg border-2 text-xs font-bold text-white', f.color === k ? 'border-slate-900 ring-2 ring-offset-1 ring-slate-400' : 'border-transparent')} style={{ background: c.primario }}>
                {k}
              </button>
            ))}
          </div>
        </Field>
        <Field label="NIVEL DE DETALLE">
          <Select value={f.detalle} onChange={set('detalle')}>
            {Object.entries(DETALLES_FORMATO).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="LEYENDA" className="md:col-span-2">
          <TextInput value={f.leyenda} onChange={set('leyenda')} />
        </Field>
        <label className="flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
          <input type="checkbox" checked={f.firmas} onChange={(e) => set('firmas')(e.target.checked)} className="h-4 w-4 accent-blue-900" />
          INCLUIR FIRMAS (ELABORÓ / REVISÓ / AUTORIZÓ)
        </label>
      </form>
    </Modal>
  );
}

function TarjetaFormato({ formato, origen, etiquetaOrigen, activo, onSeleccionar }) {
  const color = COLORES_FORMATO[formato.color] ?? COLORES_FORMATO.AZUL;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={activo}
      onClick={() => onSeleccionar(formato.id)}
      className={cx('flex flex-col text-left rounded-xl border-2 overflow-hidden bg-white transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400', activo ? 'border-blue-900 shadow-sm' : 'border-slate-200 hover:border-slate-300')}
    >
      <span className="block h-1.5" style={{ background: color.primario }} />
      <span className="flex flex-1 flex-col px-4 py-3">
        <span className="flex items-start justify-between gap-2">
          <span className="text-xs font-bold text-slate-900 leading-snug">{formato.nombre}</span>
          {activo && <CircleCheck size={20} className="text-blue-900 shrink-0" />}
        </span>
        <span className="mt-auto pt-2.5 flex flex-wrap gap-1.5">
          <span className={cx('rounded-md border px-2 py-0.5 text-xs font-semibold', ORIGEN_ESTILO[origen])}>{etiquetaOrigen}</span>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-normal text-slate-600">{formato.detalle}</span>
          {formato.firmas && <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-normal text-slate-600">FIRMAS</span>}
        </span>
      </span>
    </button>
  );
}

/** Selector escalable: búsqueda + filtro por origen + rejilla con scroll (soporta decenas de formatos). */
function SelectorFormatos({ opciones, seleccionado, onSeleccionar }) {
  const [origen, setOrigen] = useState('TODOS');
  const [buscar, setBuscar] = useState('');
  const conteo = useMemo(() => opciones.reduce((a, o) => ({ ...a, [o.origen]: (a[o.origen] ?? 0) + 1 }), {}), [opciones]);
  const visibles = useMemo(() => {
    const t = buscar.trim();
    return opciones.filter((o) => (origen === 'TODOS' || o.origen === origen) && (!t || o.formato.nombre.includes(t) || o.etiqueta.includes(t)));
  }, [opciones, origen, buscar]);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[min(100%,320px)]">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <TextInput value={buscar} onChange={setBuscar} placeholder="BUSCAR FORMATO" className="pl-10 py-2 text-xs font-normal" aria-label="Buscar formato" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por origen">
          {ORIGENES.map((o) => {
            const n = o.id === 'TODOS' ? opciones.length : conteo[o.id] ?? 0;
            return (
              <button
                key={o.id}
                onClick={() => setOrigen(o.id)}
                aria-pressed={origen === o.id}
                disabled={n === 0 && o.id !== 'TODOS'}
                className={cx('text-xs px-3 py-1 rounded-full border disabled:opacity-40', origen === o.id ? 'bg-blue-900 text-white border-blue-900 font-semibold' : 'bg-white text-slate-600 border-slate-300 font-normal hover:border-slate-400')}
              >
                {o.label} · {n}
              </button>
            );
          })}
        </div>
      </div>
      {visibles.length === 0 ? (
        <p className="py-6 text-center text-xs font-semibold text-slate-400">SIN FORMATOS PARA EL FILTRO SELECCIONADO</p>
      ) : (
        <div role="radiogroup" aria-label="Formatos disponibles" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3 max-h-[min(60vh,560px)] overflow-y-auto scroll-fino pr-1">
          {visibles.map((o) => (
            <TarjetaFormato key={o.formato.id} formato={o.formato} origen={o.origen} etiquetaOrigen={o.etiqueta} activo={o.formato.id === seleccionado} onSeleccionar={onSeleccionar} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Miniatura del documento con el formato elegido (color, nivel de detalle, leyenda y firmas). */
function VistaPreviaFormato({ formato, empresa, periodo }) {
  if (!formato) return <Vacio icon={Palette} titulo="SELECCIONE UN FORMATO" />;
  const color = COLORES_FORMATO[formato.color] ?? COLORES_FORMATO.AZUL;
  const filas = MUESTRA_DOCUMENTO.filter((f) => f.n <= (NIVEL_MAX[formato.detalle] ?? 3));
  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm overflow-hidden text-xs">
      <div className="px-3 py-2 text-white" style={{ background: color.primario }}>
        <p className="font-bold text-xs truncate">{empresa.nombre}</p>
        <p className="font-normal opacity-80">BALANCE GENERAL · {periodo.texto}</p>
      </div>
      <ul className="px-3 py-2 space-y-1">
        {filas.map((f, i) => (
          <li key={i} className="flex items-center justify-between gap-2" style={{ paddingLeft: (f.n - 1) * 8 }}>
            <span className={cx('truncate', f.n <= 2 ? 'font-bold' : 'font-normal text-slate-600')} style={f.n === 1 ? { color: color.primario } : undefined}>
              {f.t}
            </span>
            <span className={cx('h-1.5 rounded shrink-0', f.n === 1 ? 'w-12' : 'w-9')} style={{ background: f.n === 1 ? color.primario : '#e2e8f0' }} />
          </li>
        ))}
      </ul>
      <p className="px-3 pb-2 text-xs font-normal text-slate-400 italic">{formato.leyenda}</p>
      {formato.firmas && (
        <div className="grid grid-cols-3 gap-2 px-3 pb-3">
          {['ELABORÓ', 'REVISÓ', 'AUTORIZÓ'].map((x) => (
            <span key={x} className="border-t border-slate-300 pt-0.5 text-center text-xs font-semibold text-slate-400">
              {x}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ documentos

function Documento({ id, empresa }) {
  const q = useEstado(id);
  if (q.isLoading) return <Cargando />;
  if (!q.data) return null;
  return <EstadoFinanciero empresa={empresa} contenido={q.data.contenido} firmas={q.data.firmas} />;
}

function EstadoCuadre({ id, tipo, cfg }) {
  const c = useEstado(id).data?.contenido;
  if (!c) return <span />;
  const texto =
    tipo === 'BG'
      ? c.cuadra
        ? Number(c.diferenciaCuadre)
          ? `✓ ACTIVO = PASIVO + CAPITAL (DIF. TOLERADA $${Number(c.diferenciaCuadre).toFixed(2)})`
          : '✓ ACTIVO = PASIVO + CAPITAL'
        : '✗ NO CUADRA'
      : tipo === 'EFE'
        ? c.cuadra
          ? '✓ CONCILIA CON SALDO DE EFECTIVO'
          : '✗ NO CONCILIA'
        : '';
  return (
    <p className="text-xs font-semibold text-slate-500">
      {c.formato?.nombre} · {cfg?.alcance === 'PERIODO' ? 'PERIODO ESPECÍFICO' : 'COMPARATIVO MENSUAL'} {texto && `· ${texto}`}
    </p>
  );
}

/** Selector de documento: pastillas con scroll horizontal y select en pantallas chicas (crece con el número de documentos). */
function SelectorDocumento({ ids, activo, onChange }) {
  const tipos = Object.keys(ids);
  return (
    <>
      <div className="sm:hidden w-full">
        <Select value={activo} onChange={onChange} className="py-1.5 text-xs" aria-label="Documento">
          {tipos.map((t) => (
            <option key={t} value={t}>
              {DOCUMENTOS[t] ?? t}
            </option>
          ))}
        </Select>
      </div>
      <div className="hidden sm:flex gap-1 overflow-x-auto scroll-fino" role="tablist" aria-label="Documentos generados">
        {tipos.map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={activo === t}
            onClick={() => onChange(t)}
            className={cx('whitespace-nowrap rounded-full px-4 py-1.5 text-xs border transition', activo === t ? 'bg-blue-900 text-white border-blue-900 font-semibold' : 'bg-white text-slate-600 border-slate-200 font-normal hover:border-slate-300')}
          >
            {DOCUMENTOS[t] ?? t}
          </button>
        ))}
      </div>
    </>
  );
}

// ------------------------------------------------------------------ página

export default function Modulo3({ empresa, periodo: p, ir }) {
  const { puede } = useAuth();
  const { ejecutar, ocupado } = useAccion();
  const formatosQ = useFormatos();
  const empresas = useEmpresas().data ?? [];
  const cfg = p?.m3?.config;
  const [formatoId, setFormatoId] = useState(cfg?.formato?.id ?? null);
  const [alcance, setAlcance] = useState(cfg?.alcance ?? 'MENSUAL');
  const [desde, setDesde] = useState(cfg?.desde ?? 1);
  const [hasta, setHasta] = useState(cfg?.hasta ?? p?.mes ?? 1);
  const [doc, setDoc] = useState('BG');
  const [modal, setModal] = useState(null);
  const resultadosRef = useRef(null);

  const opciones = useMemo(() => {
    const nombres = Object.fromEntries(empresas.map((e) => [e.id, e.nombre]));
    return (formatosQ.data ?? [])
      .map((f) => {
        const origen = origenDe(f, empresa.id);
        const etiqueta = origen === 'CLIENTE' ? 'ESTA EMPRESA' : origen === 'SUPERVISOR' ? 'DESPACHO' : `COPIA · ${nombres[f.empresaId] ?? 'OTRO CLIENTE'}`;
        return { formato: f, origen, etiqueta };
      })
      .sort((a, b) => ['CLIENTE', 'SUPERVISOR', 'COPIA'].indexOf(a.origen) - ['CLIENTE', 'SUPERVISOR', 'COPIA'].indexOf(b.origen));
  }, [formatosQ.data, empresas, empresa.id]);

  if (!p) return null;
  if (!['APROBADO', 'PUBLICADO'].includes(p.estado)) {
    return (
      <div className="space-y-6">
        <PageHeader titulo="MÓDULO 3: ESTADOS FINANCIEROS" subtitulo="SE GENERAN CON LA BALANZA (M1) Y LOS PAPELES DE TRABAJO (M2) APROBADOS" icon={Landmark} />
        <Bloqueado periodo={p} modulo="ESTADOS FINANCIEROS" ir={ir} />
      </div>
    );
  }

  const elegida = opciones.find((o) => o.formato.id === formatoId) ?? opciones.find((o) => o.origen === 'CLIENTE') ?? opciones[0];
  const puedeGenerar = puede('generarEF') && p.estado === 'APROBADO';
  const ids = p.m3.estados ?? {};
  const generados = p.m3.generados;
  const docActivo = ids[doc] ? doc : Object.keys(ids)[0];
  const formatoCliente = opciones.find((o) => o.origen === 'CLIENTE')?.formato;

  // ------------------------------------------------------------ handlers

  const handleGenerar = async () => {
    if (!elegida) return;
    try {
      await ejecutar(
        () =>
          api(`/periodos/${p.id}/estados-financieros`, {
            method: 'POST',
            body: {
              origen: elegida.origen,
              formatoId: elegida.origen === 'CLIENTE' ? null : elegida.formato.id,
              alcance,
              desde: alcance === 'PERIODO' ? Number(desde) : null,
              hasta: alcance === 'PERIODO' ? Number(hasta) : null,
            },
          }),
        { exito: 'ESTADOS FINANCIEROS GENERADOS.', clave: 'generar' },
      );
      setTimeout(() => resultadosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
    } catch {
      /* el aviso de error ya se mostró */
    }
  };

  const handleDesde = (v) => {
    const n = Number(v);
    setDesde(n);
    if (n > hasta) setHasta(n);
  };

  const handleGuardarFormatoCliente = async (f) => {
    try {
      const nuevo = await ejecutar(() => api('/formatos-ef', { method: 'POST', body: { ...f, origen: 'CLIENTE', empresaId: empresa.id } }), { exito: 'FORMATO DEL CLIENTE GUARDADO.', clave: 'formato' });
      if (nuevo?.id) setFormatoId(nuevo.id);
      setModal(null);
    } catch {
      /* aviso mostrado */
    }
  };

  const handleGuardarFormatoSupervisor = async (f) => {
    try {
      const nuevo = await ejecutar(() => api('/formatos-ef', { method: 'POST', body: { ...f, origen: 'SUPERVISOR' } }), { exito: 'FORMATO DEL DESPACHO DISPONIBLE PARA TODAS LAS EMPRESAS.', clave: 'formato' });
      if (nuevo?.id) setFormatoId(nuevo.id);
      setModal(null);
    } catch {
      /* aviso mostrado */
    }
  };

  const textoAlcance = alcance === 'MENSUAL' ? `COMPARATIVO ${p.mes > 1 ? `${MESES[p.mes - 2]} VS ` : ''}${MESES[p.mes - 1]}` : `${MESES[desde - 1]} A ${MESES[hasta - 1]}`;

  // ------------------------------------------------------------ vista

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="MÓDULO 3: ESTADOS FINANCIEROS"
        subtitulo="BALANCE GENERAL, RESULTADOS, CAPITAL Y FLUJO DE EFECTIVO"
        icon={Landmark}
        acciones={
          generados && (
            <Button onClick={() => ir('modulo4')}>
              CONTINUAR A MÓDULO 4 <ArrowRight size={14} />
            </Button>
          )
        }
      />

      <div className="print:hidden flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-xs font-normal text-slate-600">
        <FileSpreadsheet size={20} className="text-emerald-700" />
        <span className="font-bold text-slate-800 mr-1">BASE DE CÁLCULO</span>
        <span className="min-w-0 break-all rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700">BALANZA {p.m1.archivo ?? '—'}</span>
        <span className="min-w-0 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-emerald-700">
          PLANTILLA M2: {p.m2.plantilla ? `${p.m2.plantilla.nombre} · V${p.m2.plantilla.version}` : '—'}
        </span>
        {p.m2.version && <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-slate-700">PAPELES V{p.m2.version}</span>}
      </div>

      <div className="print:hidden grid lg:grid-cols-3 gap-5 items-start">
        <div className="lg:col-span-2 space-y-5 min-w-0">
          <Card
          title="FORMATO DE PRESENTACIÓN"
          icon={Palette}
          subtitle={`${opciones.length} FORMATOS DISPONIBLES`}
          actions={
            <div className="flex flex-wrap gap-1.5">
              {puede('generarEF') && (
                <Button size="sm" variant="secondary" icon={formatoCliente ? Pencil : Plus} onClick={() => setModal('cliente')}>
                  {formatoCliente ? 'EDITAR FORMATO DEL CLIENTE' : 'FORMATO DEL CLIENTE'}
                </Button>
              )}
              {puede('formatoSupervisor') && (
                <Button size="sm" variant="secondary" icon={Plus} onClick={() => setModal('supervisor')}>
                  FORMATO DEL DESPACHO
                </Button>
              )}
            </div>
          }
        >
          {formatosQ.isLoading ? <Cargando /> : <SelectorFormatos opciones={opciones} seleccionado={elegida?.formato.id} onSeleccionar={setFormatoId} />}
        </Card>
          <Card title="ALCANCE TEMPORAL" icon={CalendarRange}>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <div className="grid grid-cols-2 rounded-lg border border-slate-200 p-0.5 bg-slate-50 w-full sm:w-auto sm:min-w-[520px]" role="radiogroup" aria-label="Alcance">
              {[
                ['MENSUAL', 'COMPARATIVO MENSUAL'],
                ['PERIODO', 'PERIODO ESPECÍFICO'],
              ].map(([k, l]) => (
                <button key={k} role="radio" aria-checked={alcance === k} onClick={() => setAlcance(k)} className={cx('rounded-md py-2 text-xs transition', alcance === k ? 'bg-white text-blue-900 shadow-sm font-bold' : 'text-slate-500 font-normal hover:text-slate-700')}>
                  {l}
                </button>
              ))}
            </div>
            {alcance === 'PERIODO' ? (
              <div className="grid grid-cols-2 gap-3 flex-1 min-w-[min(100%,420px)]">
                <Field label="DESDE">
                  <Select value={desde} onChange={handleDesde} className="py-1.5 text-xs">
                    {MESES.slice(0, p.mes).map((m, i) => (
                      <option key={m} value={i + 1}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="HASTA">
                  <Select value={hasta} onChange={(v) => setHasta(Number(v))} className="py-1.5 text-xs">
                    {MESES.slice(0, p.mes).map((m, i) => (
                      <option key={m} value={i + 1} disabled={i + 1 < desde}>
                        {m}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            ) : (
              <p className="text-xs font-normal text-slate-500">
                <span className="font-semibold text-slate-800">
                  {textoAlcance} {p.anio}
                </span>
                , CON VARIACIÓN Y ACUMULADO.
              </p>
            )}
            </div>
          </Card>
        </div>

        <div className="space-y-5 min-w-0 lg:sticky lg:top-40">
          <Card title="VISTA PREVIA" icon={Sparkles} subtitle={elegida ? `${elegida.formato.nombre} · ${DETALLES_FORMATO[elegida.formato.detalle] ?? ''}` : ''}>
            <VistaPreviaFormato formato={elegida?.formato} empresa={empresa} periodo={p} />
          </Card>
        </div>
      </div>

      {/* Barra de acción principal */}
      <div className="print:hidden sticky bottom-3 z-20 bg-white/95 backdrop-blur rounded-xl border border-slate-200 shadow-lg px-4 py-3 flex flex-wrap items-center gap-3">
        <p className="text-xs font-normal text-slate-500 flex-1 min-w-[260px]">
          {elegida ? (
            <>
              FORMATO: <span className="font-bold text-slate-900">{elegida.formato.nombre}</span> <span className="mx-1.5 text-slate-300">|</span> ALCANCE: <span className="font-bold text-slate-900">{textoAlcance}</span>
            </>
          ) : (
            'SELECCIONE UN FORMATO'
          )}
        </p>
        {puedeGenerar ? (
          <Button icon={Sparkles} onClick={handleGenerar} disabled={!elegida} loading={ocupado === 'generar'} className="w-full sm:w-auto max-sm:whitespace-normal">
            {generados ? 'REGENERAR ESTADOS FINANCIEROS' : 'GENERAR ESTADOS FINANCIEROS'}
          </Button>
        ) : (
          <span className="text-xs font-semibold text-slate-400">{p.estado === 'PUBLICADO' ? 'PERIODO PUBLICADO: SOLO CONSULTA' : 'SU ROL SOLO CONSULTA LOS ESTADOS FINANCIEROS'}</span>
        )}
      </div>

      {generados ? (
        <section ref={resultadosRef} className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm scroll-mt-32 print:border-0 print:shadow-none">
          <header className="px-4 py-3 border-b border-slate-100 bg-slate-50 space-y-2 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <SelectorDocumento ids={ids} activo={docActivo} onChange={setDoc} />
              <div className="sm:ml-auto">
                <BotonesExportar ruta={`/estados-financieros/${ids[docActivo]}/descarga`} formatos={['xlsx', 'csv', 'pdf']} imprimir={() => window.print()} />
              </div>
            </div>
            <EstadoCuadre id={ids[docActivo]} tipo={docActivo} cfg={cfg} />
          </header>
          <div className="p-3 sm:p-5 bg-slate-50 overflow-x-auto print:p-0 print:bg-white">
            <Documento id={ids[docActivo]} empresa={empresa} />
          </div>
        </section>
      ) : (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center print:hidden">
          <Landmark className="mx-auto text-slate-300 mb-3" size={44} />
          <p className="font-bold text-slate-700">ESTADOS FINANCIEROS PENDIENTES DE GENERAR</p>
          <p className="text-xs font-normal text-slate-500 mt-1">{Object.values(DOCUMENTOS).join(' · ')}</p>
        </div>
      )}

      {modal === 'cliente' && (
        <FormatoForm
          titulo="FORMATO PERSONALIZADO DEL CLIENTE"
          inicial={formatoCliente ?? { ...FORMATO_DEFAULT, nombre: `FORMATO ${empresa.nombre.split(' ').slice(0, 2).join(' ')}` }}
          cargando={ocupado === 'formato'}
          onClose={() => setModal(null)}
          onGuardar={handleGuardarFormatoCliente}
        />
      )}
      {modal === 'supervisor' && (
        <FormatoForm
          titulo="NUEVO FORMATO DEL DESPACHO (SUPERVISOR / GERENTE)"
          inicial={{ ...FORMATO_DEFAULT, nombre: 'NUEVO FORMATO DEL DESPACHO', color: 'GRIS' }}
          cargando={ocupado === 'formato'}
          onClose={() => setModal(null)}
          onGuardar={handleGuardarFormatoSupervisor}
        />
      )}
    </div>
  );
}
