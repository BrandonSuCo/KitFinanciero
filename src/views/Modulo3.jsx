import { useMemo, useState } from 'react';
import { ArrowRight, CalendarRange, Copy, FileDown, Landmark, Palette, Plus, Printer, Save, Sparkles, UserCog } from 'lucide-react';
import { useStore } from '../store';
import { Badge, Button, Card, Field, Modal, PageHeader, Select, Tabs, TextInput, cx } from '../components/ui';
import { Bloqueado } from '../components/Proceso';
import { EstadoFinanciero, FORMATO_DEFAULT, alCierre, delPeriodo } from '../components/Documentos';
import { ANIO, COLORES_FORMATO, DETALLES_FORMATO, puede, usuarioPorId } from '../data/seed';
import { balanceGeneral, estadoResultados, flujoEfectivo, variacionesCapital } from '../lib/contabilidad';
import { MESES, descargarCSV, uid } from '../lib/format';
import { desbloqueado34 } from '../lib/flujo';
import { useAcciones } from '../lib/acciones';

function FormatoForm({ open, onClose, inicial, titulo, onGuardar }) {
  const [f, setF] = useState(inicial);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={titulo}
      icon={Palette}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button
            icon={Save}
            disabled={!f.nombre.trim()}
            onClick={() => {
              onGuardar(f);
              onClose();
            }}
          >
            GUARDAR FORMATO
          </Button>
        </>
      }
    >
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="NOMBRE DEL FORMATO" className="md:col-span-2">
          <TextInput value={f.nombre} onChange={set('nombre')} />
        </Field>
        <Field label="COLOR INSTITUCIONAL">
          <div className="flex gap-2">
            {Object.entries(COLORES_FORMATO).map(([k, c]) => (
              <button
                key={k}
                type="button"
                onClick={() => set('color')(k)}
                className={cx('h-9 flex-1 rounded-lg border-2 text-[9px] font-black text-white', f.color === k ? 'border-slate-900 ring-2 ring-offset-1 ring-slate-400' : 'border-transparent')}
                style={{ background: c.primario }}
              >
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
        <label className="flex items-center gap-2 text-xs font-black text-slate-700 cursor-pointer">
          <input type="checkbox" checked={f.firmas} onChange={(e) => set('firmas')(e.target.checked)} className="h-4 w-4 accent-blue-900" />
          INCLUIR FIRMAS (ELABORÓ / REVISÓ / AUTORIZÓ)
        </label>
      </div>
    </Modal>
  );
}

function OpcionFormato({ activo, onClick, numero, titulo, desc, icon: Icon, children }) {
  return (
    <div
      onClick={onClick}
      className={cx('rounded-xl border-2 p-4 cursor-pointer transition flex flex-col gap-3', activo ? 'border-blue-900 bg-blue-50/60 shadow-sm' : 'border-slate-200 hover:border-slate-300 bg-white')}
    >
      <div className="flex items-start gap-3">
        <span className={cx('h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5', activo ? 'border-blue-900' : 'border-slate-300')}>
          {activo && <span className="h-2.5 w-2.5 rounded-full bg-blue-900" />}
        </span>
        <div>
          <p className="text-[10px] font-black text-blue-800 tracking-widest">OPCIÓN {numero}</p>
          <p className="text-xs font-black text-slate-800 flex items-center gap-1.5">
            <Icon size={14} /> {titulo}
          </p>
          <p className="text-[10px] font-semibold text-slate-500 mt-0.5">{desc}</p>
        </div>
      </div>
      <div onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

const TABS = [
  { id: 'bg', label: 'BALANCE GENERAL' },
  { id: 'er', label: 'ESTADO DE RESULTADOS' },
  { id: 'capital', label: 'MOVIMIENTOS EN CAPITAL CONTABLE' },
  { id: 'flujo', label: 'ESTADO DE FLUJOS DE EFECTIVO' },
];

export default function Modulo3({ empresa, ir }) {
  const { state, usuario, ejecutar, toast } = useStore();
  const acc = useAcciones(empresa);
  const p = empresa.proceso;
  const otras = state.empresas.filter((e) => e.id !== empresa.id && e.formatoEF);

  const [origen, setOrigen] = useState(p.m3.origen ?? (empresa.formatoEF ? 'CLIENTE' : 'SUPERVISOR'));
  const [copiarDe, setCopiarDe] = useState(otras[0]?.id ?? '');
  const [supId, setSupId] = useState(state.formatosSupervisor[0]?.id);
  const [alcance, setAlcance] = useState(p.m3.alcance ?? 'MENSUAL');
  const [desde, setDesde] = useState(p.m3.desde ?? 0);
  const [hasta, setHasta] = useState(p.m3.hasta ?? p.mes);
  const [tab, setTab] = useState('bg');
  const [modal, setModal] = useState(null);

  const formatoElegido =
    origen === 'CLIENTE'
      ? empresa.formatoEF
      : origen === 'COPIA'
        ? otras.find((e) => e.id === copiarDe)?.formatoEF
        : state.formatosSupervisor.find((f) => f.id === supId);

  const cfg = p.m3.generados ? p.m3 : null;
  const formato = cfg?.formato ?? FORMATO_DEFAULT;

  const doc = useMemo(() => {
    if (!cfg) return null;
    const m = p.mes;
    if (cfg.alcance === 'MENSUAL') {
      const prev = m > 0;
      const bgCols = prev ? [{ tipo: 'punto', mes: m - 1 }, { tipo: 'punto', mes: m }] : [{ tipo: 'punto', mes: m }];
      const erCols = prev
        ? [{ tipo: 'rango', desde: m - 1, hasta: m - 1 }, { tipo: 'rango', desde: m, hasta: m }, { tipo: 'rango', desde: 0, hasta: m }]
        : [{ tipo: 'rango', desde: m, hasta: m }, { tipo: 'rango', desde: 0, hasta: m }];
      const flCols = prev ? [{ tipo: 'rango', desde: m - 1, hasta: m - 1 }, { tipo: 'rango', desde: m, hasta: m }] : [{ tipo: 'rango', desde: m, hasta: m }];
      return {
        bg: { titulo: 'BALANCE GENERAL COMPARATIVO', periodo: alCierre(m), columnas: bgCols.map((c) => `${MESES[c.mes]}`), data: balanceGeneral(empresa, bgCols, formato.detalle), variacion: prev },
        er: {
          titulo: 'ESTADO DE RESULTADOS COMPARATIVO MENSUAL',
          periodo: delPeriodo(0, m),
          columnas: [...(prev ? [MESES[m - 1]] : []), MESES[m], `ACUMULADO ENE-${MESES[m].slice(0, 3)}`],
          data: estadoResultados(empresa, erCols, formato.detalle),
          variacion: prev,
        },
        capital: { titulo: 'ESTADO DE MOVIMIENTOS EN EL CAPITAL CONTABLE', periodo: delPeriodo(m, m), data: variacionesCapital(empresa, m, m) },
        flujo: { titulo: 'ESTADO DE FLUJOS DE EFECTIVO (MÉTODO INDIRECTO)', periodo: delPeriodo(m, m), columnas: flCols.map((c) => MESES[c.hasta]), data: flujoEfectivo(empresa, flCols), variacion: prev },
      };
    }
    const d = cfg.desde;
    const h = cfg.hasta;
    const rango = [{ tipo: 'rango', desde: d, hasta: h }];
    const etiqueta = d === h ? MESES[h] : `${MESES[d].slice(0, 3)}-${MESES[h].slice(0, 3)} ${ANIO}`;
    return {
      bg: { titulo: 'BALANCE GENERAL', periodo: alCierre(h), columnas: [`AL ${ultimo(h)} ${MESES[h].slice(0, 3)}`], data: balanceGeneral(empresa, [{ tipo: 'punto', mes: h }], formato.detalle) },
      er: { titulo: 'ESTADO DE RESULTADOS', periodo: delPeriodo(d, h), columnas: [etiqueta], data: estadoResultados(empresa, rango, formato.detalle) },
      capital: { titulo: 'ESTADO DE MOVIMIENTOS EN EL CAPITAL CONTABLE', periodo: delPeriodo(d, h), data: variacionesCapital(empresa, d, h) },
      flujo: { titulo: 'ESTADO DE FLUJOS DE EFECTIVO (MÉTODO INDIRECTO)', periodo: delPeriodo(d, h), columnas: [etiqueta], data: flujoEfectivo(empresa, rango) },
    };
  }, [cfg, empresa, p.mes, formato.detalle]);

  if (!desbloqueado34(empresa)) {
    return (
      <div className="space-y-6">
        <PageHeader titulo="MÓDULO 3: ESTADOS FINANCIEROS" subtitulo="GENERACIÓN Y PERSONALIZACIÓN DE ESTADOS FINANCIEROS" icon={Landmark} />
        <Bloqueado empresa={empresa} modulo="ESTADOS FINANCIEROS" ir={ir} />
      </div>
    );
  }

  const puedeGenerar = puede(usuario.rol, 'generarEF');
  const generar = () => {
    if (!formatoElegido) {
      toast('SELECCIONE UN FORMATO VÁLIDO.', 'error');
      return;
    }
    if (origen === 'COPIA') acc.guardarFormatoCliente({ ...formatoElegido, nombre: `${formatoElegido.nombre} (COPIA)` });
    acc.generarEF({ origen, formato: formatoElegido, alcance, desde: alcance === 'MENSUAL' ? 0 : desde, hasta: alcance === 'MENSUAL' ? p.mes : hasta });
  };

  const actual = doc?.[tab];
  const exportar = () => {
    const filas =
      tab === 'capital'
        ? [['CONCEPTO', ...actual.data.columnas], ...actual.data.rows.map((r) => [r.label, ...r.valores])]
        : [['CONCEPTO', ...actual.columnas], ...actual.data.rows.filter((r) => r.valores).map((r) => [r.label, ...r.valores])];
    descargarCSV(`${actual.titulo}_${empresa.rfc}_${MESES[p.mes]}_${ANIO}.csv`, [[empresa.nombre], [actual.titulo], [actual.periodo], [], ...filas]);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="MÓDULO 3: ESTADOS FINANCIEROS"
        subtitulo="GENERACIÓN AUTOMÁTICA CON BASE EN LOS MÓDULOS 1 Y 2 · PREESTABLECIDA O PERSONALIZADA POR CLIENTE"
        icon={Landmark}
        acciones={
          cfg && (
            <Button onClick={() => ir('modulo4')}>
              CONTINUAR A MÓDULO 4 <ArrowRight size={14} />
            </Button>
          )
        }
      />

      <div className="print:hidden space-y-6">
        <Card title="PERSONALIZACIÓN DEL FORMATO: ¿QUÉ PLANTILLA APLICAR?" icon={Palette}>
          <div className="grid lg:grid-cols-3 gap-4">
            <OpcionFormato activo={origen === 'CLIENTE'} onClick={() => setOrigen('CLIENTE')} numero={1} titulo="FORMATO PERSONALIZADO POR CLIENTE" desc="CREAR UN FORMATO PROPIO PARA ESTA EMPRESA." icon={Sparkles}>
              {empresa.formatoEF ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-black text-slate-700">
                    <span className="inline-block h-2.5 w-2.5 rounded-full mr-1.5 align-middle" style={{ background: COLORES_FORMATO[empresa.formatoEF.color].primario }} />
                    {empresa.formatoEF.nombre}
                  </span>
                  {puedeGenerar && (
                    <Button size="sm" variant="secondary" onClick={() => setModal('cliente')}>
                      EDITAR
                    </Button>
                  )}
                </div>
              ) : (
                puedeGenerar && (
                  <Button size="sm" variant="secondary" icon={Plus} onClick={() => setModal('cliente')}>
                    CREAR FORMATO
                  </Button>
                )
              )}
            </OpcionFormato>
            <OpcionFormato activo={origen === 'COPIA'} onClick={() => setOrigen('COPIA')} numero={2} titulo="COPIAR FORMATO EXISTENTE ENTRE CLIENTES" desc="REUTILIZAR EL FORMATO DE OTRA EMPRESA." icon={Copy}>
              {otras.length ? (
                <Select value={copiarDe} onChange={(v) => (setCopiarDe(v), setOrigen('COPIA'))} className="py-1.5 text-xs">
                  {otras.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.nombre} · {e.formatoEF.nombre}
                    </option>
                  ))}
                </Select>
              ) : (
                <p className="text-[10px] font-bold text-slate-400">NO HAY OTRAS EMPRESAS CON FORMATO.</p>
              )}
            </OpcionFormato>
            <OpcionFormato
              activo={origen === 'SUPERVISOR'}
              onClick={() => setOrigen('SUPERVISOR')}
              numero={3}
              titulo="FORMATO DEFINIDO POR SUPERVISORES O GERENTES"
              desc="FORMATOS ESTÁNDAR DEL DESPACHO (ASESOR / SOCIO)."
              icon={UserCog}
            >
              <div className="flex gap-2">
                <Select value={supId} onChange={(v) => (setSupId(v), setOrigen('SUPERVISOR'))} className="py-1.5 text-xs">
                  {state.formatosSupervisor.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nombre} ({usuarioPorId(f.creadoPor)?.rol})
                    </option>
                  ))}
                </Select>
                {puede(usuario.rol, 'formatoSupervisor') && <Button size="sm" variant="secondary" icon={Plus} onClick={() => setModal('supervisor')} title="NUEVO FORMATO DE SUPERVISOR" />}
              </div>
            </OpcionFormato>
          </div>
          {formatoElegido && (
            <div className="mt-4 flex flex-wrap gap-2 text-[10px] font-black">
              <Badge className="bg-slate-50 text-slate-700 border-slate-200">FORMATO: {formatoElegido.nombre}</Badge>
              <Badge className="bg-slate-50 text-slate-700 border-slate-200">COLOR: {COLORES_FORMATO[formatoElegido.color].nombre}</Badge>
              <Badge className="bg-slate-50 text-slate-700 border-slate-200">DETALLE: {DETALLES_FORMATO[formatoElegido.detalle]}</Badge>
              <Badge className="bg-slate-50 text-slate-700 border-slate-200">FIRMAS: {formatoElegido.firmas ? 'SÍ' : 'NO'}</Badge>
            </div>
          )}
        </Card>

        <Card
          title="¿ALCANCE TEMPORAL DEL REPORTE?"
          icon={CalendarRange}
          actions={
            puedeGenerar && (
              <Button icon={Sparkles} onClick={generar} disabled={!formatoElegido}>
                {cfg ? 'REGENERAR ESTADOS FINANCIEROS' : 'GENERAR ESTADOS FINANCIEROS'}
              </Button>
            )
          }
        >
          <div className="grid md:grid-cols-2 gap-4">
            {[
              ['MENSUAL', 'GENERAR COMPARATIVO MENSUAL', `${p.mes > 0 ? MESES[p.mes - 1] + ' VS ' : ''}${MESES[p.mes]} ${ANIO}, CON VARIACIÓN Y ACUMULADO.`],
              ['PERIODO', 'GENERAR POR PERIODO ESPECÍFICO', 'ELIJA EL RANGO DE MESES A REPORTAR.'],
            ].map(([k, t, d]) => (
              <div
                key={k}
                onClick={() => setAlcance(k)}
                className={cx('rounded-xl border-2 p-4 cursor-pointer', alcance === k ? 'border-blue-900 bg-blue-50/60' : 'border-slate-200 hover:border-slate-300')}
              >
                <p className="text-xs font-black text-slate-800">{t}</p>
                <p className="text-[10px] font-semibold text-slate-500 mt-0.5">{d}</p>
                {k === 'PERIODO' && alcance === 'PERIODO' && (
                  <div className="grid grid-cols-2 gap-3 mt-3" onClick={(e) => e.stopPropagation()}>
                    <Field label="DESDE">
                      <Select value={desde} onChange={(v) => (setDesde(Number(v)), Number(v) > hasta && setHasta(Number(v)))} className="py-1.5 text-xs">
                        {MESES.slice(0, p.mes + 1).map((m, i) => (
                          <option key={m} value={i}>
                            {m}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="HASTA">
                      <Select value={hasta} onChange={(v) => setHasta(Number(v))} className="py-1.5 text-xs">
                        {MESES.slice(0, p.mes + 1).map((m, i) => (
                          <option key={m} value={i} disabled={i < desde}>
                            {m}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                )}
              </div>
            ))}
          </div>
          {!puedeGenerar && <p className="mt-3 text-[11px] font-black text-slate-500">SU ROL SOLO PUEDE CONSULTAR LOS ESTADOS FINANCIEROS.</p>}
        </Card>
      </div>

      {doc && actual ? (
        <div className="space-y-3">
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm print:border-0 print:shadow-none">
            <Tabs tabs={TABS} activo={tab} onChange={setTab} />
            <div className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-b border-slate-100 print:hidden">
              <p className="text-[10px] font-black text-slate-500">
                FORMATO: {formato.nombre} · {cfg.alcance === 'MENSUAL' ? 'COMPARATIVO MENSUAL' : 'PERIODO ESPECÍFICO'}
                {tab === 'bg' && (doc.bg.data.totales.cuadra ? ' · ✓ ACTIVO = PASIVO + CAPITAL' : ' · ✗ NO CUADRA')}
                {tab === 'flujo' && (doc.flujo.data.cuadra ? ' · ✓ CONCILIA CON SALDO DE EFECTIVO' : ' · ✗ NO CONCILIA')}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" icon={FileDown} onClick={exportar}>
                  CSV
                </Button>
                <Button size="sm" variant="secondary" icon={Printer} onClick={() => window.print()}>
                  IMPRIMIR / PDF
                </Button>
              </div>
            </div>
            <div className="p-4 lg:p-6 bg-slate-50 print:p-0 print:bg-white">
              {tab === 'capital' ? (
                <EstadoFinanciero empresa={empresa} titulo={actual.titulo} periodo={actual.periodo} columnas={actual.data.columnas} rows={actual.data.rows} formato={formato} />
              ) : (
                <EstadoFinanciero
                  empresa={empresa}
                  titulo={actual.titulo}
                  periodo={actual.periodo}
                  columnas={actual.columnas}
                  rows={actual.data.rows}
                  formato={formato}
                  variacion={actual.variacion}
                />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center print:hidden">
          <Landmark className="mx-auto text-slate-300 mb-3" size={44} />
          <p className="font-black text-slate-700">ESTADOS FINANCIEROS PENDIENTES DE GENERAR</p>
          <p className="text-xs font-semibold text-slate-500 mt-1">
            BALANCE GENERAL · ESTADO DE RESULTADOS · MOVIMIENTOS EN CAPITAL CONTABLE · FLUJOS DE EFECTIVO
          </p>
        </div>
      )}

      {modal === 'cliente' && (
        <FormatoForm
          open
          onClose={() => setModal(null)}
          titulo="OPCIÓN 1 · FORMATO PERSONALIZADO POR CLIENTE"
          inicial={empresa.formatoEF ?? { ...FORMATO_DEFAULT, nombre: `FORMATO ${empresa.nombre.split(' ').slice(0, 2).join(' ')}` }}
          onGuardar={(f) => {
            acc.guardarFormatoCliente(f);
            setOrigen('CLIENTE');
            toast('FORMATO DEL CLIENTE GUARDADO.');
          }}
        />
      )}
      {modal === 'supervisor' && (
        <FormatoForm
          open
          onClose={() => setModal(null)}
          titulo="OPCIÓN 3 · NUEVO FORMATO DE SUPERVISOR / GERENTE"
          inicial={{ ...FORMATO_DEFAULT, nombre: 'NUEVO FORMATO DEL DESPACHO', color: 'GRIS' }}
          onGuardar={(f) => {
            const nuevo = { ...f, id: uid('fs'), creadoPor: usuario.id };
            ejecutar((s) => ({ ...s, formatosSupervisor: [...s.formatosSupervisor, nuevo] }), { empresaId: empresa.id, accion: 'FORMATO DE SUPERVISOR CREADO', detalle: f.nombre });
            setSupId(nuevo.id);
            setOrigen('SUPERVISOR');
            toast('FORMATO DE SUPERVISOR DISPONIBLE PARA TODAS LAS EMPRESAS.');
          }}
        />
      )}
    </div>
  );
}

function ultimo(m) {
  return new Date(ANIO, m + 1, 0).getDate();
}
