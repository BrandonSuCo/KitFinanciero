import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  CircleCheck,
  ClipboardList,
  CloudUpload,
  FileDown,
  FileSpreadsheet,
  FileText,
  Landmark,
  LoaderCircle,
  Lock,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  Users,
} from 'lucide-react';
import { useStore } from '../store';
import { Alerta, Badge, Button, Card, Field, PageHeader, Tabs, TextInput, Vacio, cx } from '../components/ui';
import { ObservacionAlerta, PanelRevision } from '../components/Proceso';
import { ANIO, PLANTILLAS, firmas, puede } from '../data/seed';
import { camposRequeridos, datosCompletos, papelesTrabajo } from '../lib/contabilidad';
import { MESES, descargarCSV, esperar, money, num, pct } from '../lib/format';
import { useAcciones } from '../lib/acciones';

export const CALCULOS = [
  { id: 'isr', titulo: '1. ISR', icono: Calculator, items: ['PAGOS PROVISIONALES MENSUALES', 'PAGOS ACUMULADOS ENERO-DICIEMBRE'] },
  { id: 'iva', titulo: '2. IVA', icono: FileText, items: ['CÁLCULO DE PAGOS DEFINITIVOS MENSUALES DE IVA'] },
  { id: 'imss', titulo: '3. SEGURIDAD SOCIAL', icono: Users, items: ['CÁLCULOS MENSUALES', 'CÁLCULOS BIMESTRALES (IMSS / INFONAVIT)'] },
  { id: 'fiscal', titulo: '4. FISCAL', icono: Landmark, items: ['PÉRDIDAS FISCALES', 'CÁLCULO DE CUFIN', 'CÁLCULO DE CUCA'] },
  { id: 'informativas', titulo: '5. INFORMATIVAS', icono: ClipboardList, items: ['GENERACIÓN DE DIOT', 'PRUEBAS GLOBALES DE RETENCIÓN'] },
  { id: 'cierre', titulo: '6. CIERRE FISCAL', icono: FileSpreadsheet, items: ['COMP. INFLACIONARIO', 'DEPREC. CONTABLE Y FISCAL', 'ER CONTABLE, FISCAL Y PTU'] },
];

function Tabla({ cols, rows, foot }) {
  return (
    <div className="overflow-x-auto scroll-fino">
      <table className="w-full text-[11px] tabular">
        <thead className="bg-slate-100 text-[10px] font-black text-slate-700">
          <tr>
            {cols.map((c, i) => (
              <th key={c} className={cx('px-3 py-2', i === 0 ? 'text-left' : 'text-right')}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={cx('border-b border-slate-100', r.destacar && 'bg-blue-50 font-black')}>
              {r.celdas.map((c, j) => (
                <td key={j} className={cx('px-3 py-1.5', j === 0 ? 'text-left font-bold' : 'text-right')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot className="bg-slate-800 text-white font-black">
            <tr>
              {foot.map((c, j) => (
                <td key={j} className={cx('px-3 py-2', j === 0 ? 'text-left' : 'text-right')}>
                  {c}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function Lineas({ filas }) {
  return (
    <dl className="divide-y divide-slate-100 text-[11px]">
      {filas.map(([l, v, fuerte]) => (
        <div key={l} className={cx('flex justify-between gap-4 py-1.5', fuerte && 'font-black text-slate-900')}>
          <dt className="font-bold text-slate-600">{l}</dt>
          <dd className="tabular font-black">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Contenido de cada pestaña de papeles de trabajo (también se usa en solo lectura). */
export function PapelesTrabajo({ empresa, proceso, tol }) {
  const [tab, setTab] = useState('isr');
  const pt = useMemo(() => papelesTrabajo(empresa, proceso), [empresa, proceso]);
  const mes = proceso.mes;
  const fs = firmas();

  const exportar = () => {
    const filas = [
      ['PAPELES DE TRABAJO', empresa.nombre, `${MESES[mes]} ${ANIO}`],
      [],
      ['ISR · MES', 'INGRESOS ACUMULADOS', 'UTILIDAD FISCAL', 'PÉRDIDAS', 'BASE', 'ISR CAUSADO', 'PAGOS PREVIOS', 'A PAGAR'],
      ...pt.isr.map((r) => [MESES[r.mes], r.ing, r.uf, r.pf, r.base, r.causado, r.previos, r.aPagar]),
      [],
      ['IVA · MES', 'TRASLADADO', 'ACREDITABLE', 'A CARGO (FAVOR)'],
      ...pt.iva.map((r) => [MESES[r.mes], r.tras, r.acr, r.saldo]),
      [],
      ['CIERRE FISCAL', 'RESULTADO CONTABLE', pt.cierre.resultadoContable, 'RESULTADO FISCAL', pt.cierre.resultadoFiscal, 'PTU', pt.cierre.ptu],
    ];
    descargarCSV(`PAPELES_TRABAJO_${empresa.rfc}_${MESES[mes]}_${ANIO}.csv`, filas);
  };

  const tabs = CALCULOS.map((c) => ({ id: c.id, label: c.titulo.replace(/^\d\.\s/, ''), icon: c.icono }));

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-black text-sm text-slate-800 flex items-center gap-2">
            <FileSpreadsheet size={18} className="text-emerald-700" /> PAPELES DE TRABAJO GENERADOS AUTOMÁTICAMENTE
          </h3>
          <p className="text-[10px] font-semibold text-slate-500">
            {PLANTILLAS[empresa.tipoSociedad]} · ELABORÓ: {fs.elaboro.nombre} · REVISÓ: {fs.reviso.nombre}
          </p>
        </div>
        <Button variant="secondary" size="sm" icon={FileDown} onClick={exportar}>
          DESCARGAR EXCEL (CSV)
        </Button>
      </div>
      <Tabs tabs={tabs} activo={tab} onChange={setTab} />
      <div className="p-5">
        {tab === 'isr' && (
          <>
            <p className="text-[11px] font-bold text-slate-500 mb-3">
              COEFICIENTE DE UTILIDAD: {pt.parametros.cu.toFixed(4)} · TASA ISR 30 % · PÉRDIDAS FISCALES ACTUALIZADAS: {money(pt.fiscal.perdidas[0].actualizada)}
            </p>
            <Tabla
              cols={['MES', 'INGRESOS NOMINALES ACUM.', 'UTILIDAD FISCAL', '(-) PÉRDIDAS', 'BASE', 'ISR CAUSADO', '(-) PAGOS PREVIOS', 'ISR A PAGAR']}
              rows={pt.isr.map((r) => ({ destacar: r.mes === mes, celdas: [MESES[r.mes], num(r.ing), num(r.uf), num(r.pf), num(r.base), num(r.causado), num(r.previos), num(r.aPagar)] }))}
            />
          </>
        )}
        {tab === 'iva' && (
          <Tabla
            cols={['MES', 'IVA TRASLADADO COBRADO', 'IVA ACREDITABLE PAGADO', 'IVA A CARGO / (A FAVOR)', 'SITUACIÓN']}
            rows={pt.iva.map((r) => ({ destacar: r.mes === mes, celdas: [MESES[r.mes], num(r.tras), num(r.acr), num(r.saldo), r.saldo >= 0 ? 'A CARGO' : 'A FAVOR'] }))}
            foot={['TOTAL', num(pt.iva.reduce((a, r) => a + r.tras, 0)), num(pt.iva.reduce((a, r) => a + r.acr, 0)), num(pt.iva.reduce((a, r) => a + r.saldo, 0)), '']}
          />
        )}
        {tab === 'imss' &&
          (pt.imss ? (
            <div className="space-y-4">
              <Tabla
                cols={['MES', 'SUELDOS Y SALARIOS', 'CUOTAS IMSS (MENSUAL)', 'RCV / INFONAVIT (BIMESTRAL)', 'TOTAL']}
                rows={pt.imss.filas.map((r) => ({ destacar: r.mes === mes, celdas: [MESES[r.mes], num(r.sueldos), num(r.imss), r.bimestral ? num(r.bimestral) : '—', num(r.total)] }))}
              />
              <div className={cx('rounded-lg border p-3 text-[11px] font-black flex flex-wrap gap-4', Math.abs(pt.imss.dif ?? 0) <= tol ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800')}>
                <span>CONCILIACIÓN SUA {MESES[mes]}:</span>
                <span>CÁLCULO {money(pt.imss.esperado)}</span>
                <span>SUA DECLARADO {pt.imss.declarado === null ? '—' : money(pt.imss.declarado)}</span>
                <span>
                  DIFERENCIA {pt.imss.dif === null ? '—' : money(pt.imss.dif)} {pt.imss.dif !== null && (Math.abs(pt.imss.dif) <= tol ? '(TOLERADO)' : '(REVISAR)')}
                </span>
              </div>
            </div>
          ) : (
            <Vacio icon={Users} titulo="NO APLICA">
              LA EMPRESA NO TIENE TRABAJADORES REGISTRADOS; NO SE CALCULAN CUOTAS IMSS / INFONAVIT.
            </Vacio>
          ))}
        {tab === 'fiscal' && (
          <div className="grid lg:grid-cols-3 gap-5">
            <Card title="PÉRDIDAS FISCALES" bodyClass="p-4">
              {pt.fiscal.perdidas.map((x) => (
                <Lineas
                  key={x.ejercicio}
                  filas={[
                    ['EJERCICIO DE ORIGEN', x.ejercicio],
                    ['PÉRDIDA ORIGINAL', money(x.original)],
                    ['FACTOR DE ACTUALIZACIÓN', x.factor.toFixed(4)],
                    ['PÉRDIDA ACTUALIZADA', money(x.actualizada)],
                    ['AMORTIZADA EN PAGOS PROVISIONALES', money(x.amortizada)],
                    ['REMANENTE POR AMORTIZAR', money(x.remanente), true],
                  ]}
                />
              ))}
            </Card>
            <Card title="CUFIN" bodyClass="p-4">
              <Lineas
                filas={[
                  ['SALDO INICIAL', money(pt.fiscal.cufin.inicial)],
                  ['FACTOR DE ACTUALIZACIÓN', pt.fiscal.cufin.factor.toFixed(4)],
                  ['SALDO ACTUALIZADO', money(pt.fiscal.cufin.actualizada)],
                  ['(+) UFIN DEL EJERCICIO (ESTIMADA)', money(pt.fiscal.cufin.ufin)],
                  ['SALDO FINAL CUFIN', money(pt.fiscal.cufin.final), true],
                ]}
              />
            </Card>
            <Card title="CUCA" bodyClass="p-4">
              <Lineas
                filas={[
                  ['CAPITAL SOCIAL APORTADO', money(pt.fiscal.cuca.capital)],
                  ['FACTOR DE ACTUALIZACIÓN', pt.fiscal.cuca.factor.toFixed(4)],
                  ['SALDO CUCA ACTUALIZADO', money(pt.fiscal.cuca.saldo), true],
                ]}
              />
            </Card>
          </div>
        )}
        {tab === 'informativas' && (
          <div className="grid lg:grid-cols-2 gap-5">
            <Card title={`DIOT · ${MESES[mes]} ${ANIO}`} bodyClass="p-0">
              <Tabla
                cols={['PROVEEDOR', 'RFC', 'BASE 16 %', 'IVA PAGADO']}
                rows={pt.informativas.diot.map((d) => ({ celdas: [d.nombre, d.rfc, num(d.base), num(d.iva)] }))}
                foot={['TOTAL', '', num(pt.informativas.diot.reduce((a, d) => a + d.base, 0)), num(pt.informativas.diot.reduce((a, d) => a + d.iva, 0))]}
              />
            </Card>
            <Card title="PRUEBAS GLOBALES DE RETENCIÓN (ISR SALARIOS)" bodyClass="p-4">
              <Lineas
                filas={[
                  ['SUELDOS Y SALARIOS ACUMULADOS', money(pt.informativas.retencion.sueldos)],
                  ['ISR RETENIDO ACUMULADO', money(pt.informativas.retencion.retenido)],
                  ['TASA EFECTIVA DE RETENCIÓN', pct(pt.informativas.retencion.tasa)],
                  ['RANGO RAZONABLE', '8.00 % – 20.00 %'],
                  ['RESULTADO', pt.informativas.retencion.razonable ? 'RAZONABLE ✓' : 'FUERA DE RANGO', true],
                ]}
              />
            </Card>
          </div>
        )}
        {tab === 'cierre' && (
          <div className="grid lg:grid-cols-3 gap-5">
            <Card title="COMPONENTE INFLACIONARIO" bodyClass="p-4">
              <Lineas
                filas={[
                  ['SALDO PROMEDIO DE DEUDAS', money(pt.cierre.deudas)],
                  ['SALDO PROMEDIO DE CRÉDITOS', money(pt.cierre.creditos)],
                  ['FACTOR DE AJUSTE', pt.cierre.factorInfl.toFixed(4)],
                  [pt.cierre.ajusteInfl >= 0 ? 'AJUSTE ANUAL ACUMULABLE' : 'AJUSTE ANUAL DEDUCIBLE', money(Math.abs(pt.cierre.ajusteInfl)), true],
                ]}
              />
            </Card>
            <Card title="DEPRECIACIÓN CONTABLE Y FISCAL" bodyClass="p-0">
              <Tabla
                cols={['ACTIVO', 'TASA', 'CONTABLE', 'FISCAL']}
                rows={pt.cierre.depreciacion.map((d) => ({ celdas: [d.nombre, pct(d.tasa, 0), num(d.contable), num(d.fiscal)] }))}
                foot={['TOTAL', '', num(pt.cierre.depCont), num(pt.cierre.depFisc)]}
              />
            </Card>
            <Card title="ER CONTABLE, FISCAL Y PTU" bodyClass="p-4">
              <Lineas
                filas={[
                  ['RESULTADO CONTABLE (PLANTILLA)', money(pt.cierre.resultadoContable)],
                  ['(+) GASTOS NO DEDUCIBLES', money(pt.cierre.noDeducibles)],
                  ['(±) AJUSTE ANUAL POR INFLACIÓN', money(pt.cierre.ajusteInfl)],
                  ['(-) DEPRECIACIÓN FISCAL', money(pt.cierre.depFisc)],
                  ['RESULTADO FISCAL', money(pt.cierre.resultadoFiscal), true],
                  ['PTU (10 %)', money(pt.cierre.ptu), true],
                  ['COSTO DE LO VENDIDO FISCAL', money(pt.cierre.cdv.total)],
                ]}
              />
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Modulo2({ empresa, ir }) {
  const { state, usuario } = useStore();
  const acc = useAcciones(empresa);
  const tol = state.parametros.tolerancia;
  const p = empresa.proceso;
  const puedeCapturar = p.estado === 'CAPTURA' && puede(usuario.rol, 'capturar');
  const requeridos = camposRequeridos(empresa, p.mes);
  const completos = datosCompletos(empresa, p);
  const [datos, setDatos] = useState(() => ({ ...p.m2.datos }));
  const [cargandoPlantilla, setCargandoPlantilla] = useState(false);
  const [generando, setGenerando] = useState(-1);

  if (!p.m1.guardada) {
    return (
      <div className="space-y-6">
        <PageHeader titulo="MÓDULO 2: ANÁLISIS DE DOCUMENTOS" subtitulo="PAPELES DE TRABAJO EN EXCEL" icon={FileSpreadsheet} />
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Lock className="mx-auto text-slate-300 mb-3" size={48} />
          <h3 className="font-black text-slate-700">REQUIERE BALANZA VALIDADA</h3>
          <p className="text-xs font-semibold text-slate-500 mt-2">EL MÓDULO 2 SE HABILITA CUANDO LA BALANZA DEL MÓDULO 1 ESTÁ VALIDADA Y GUARDADA.</p>
          <Button className="mt-5" onClick={() => ir('modulo1')}>
            IR AL MÓDULO 1 <ArrowRight size={14} />
          </Button>
        </div>
      </div>
    );
  }

  const cargarPlantilla = async () => {
    setCargandoPlantilla(true);
    await esperar(900);
    acc.cargarPlantilla(PLANTILLAS[empresa.tipoSociedad]);
    setCargandoPlantilla(false);
  };

  const generar = async () => {
    for (let i = 0; i < CALCULOS.length; i++) {
      setGenerando(i);
      await esperar(380);
    }
    setGenerando(CALCULOS.length);
    await esperar(200);
    acc.generarPapeles();
    setGenerando(-1);
  };

  const m2ok = p.m2.generados && !p.m2.requiereRecalculo;

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="MÓDULO 2: ANÁLISIS DE DOCUMENTOS"
        subtitulo="PAPELES DE TRABAJO EN EXCEL · CARGA Y VALIDACIÓN TRANSVERSAL"
        icon={FileSpreadsheet}
        acciones={
          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
            BALANZA VALIDADA
          </Badge>
        }
      />

      <ObservacionAlerta empresa={empresa} />
      {p.m2.requiereRecalculo && (
        <Alerta
          tipo="error"
          titulo="SE DETECTARON DISCREPANCIAS EN EL CHECKLIST FINAL (M4)"
          acciones={
            puedeCapturar && (
              <Button variant="danger" size="sm" icon={RefreshCw} onClick={generar} loading={generando >= 0}>
                RECALCULAR PAPELES DE TRABAJO
              </Button>
            )
          }
        >
          EL RESULTADO CONTABLE DE LA PLANTILLA NO COINCIDE CON LOS ESTADOS FINANCIEROS. RECALCULE LOS PAPELES Y VUELVA A ENVIAR A REVISIÓN.
        </Alerta>
      )}

      {/* Paso 1: plantilla */}
      <Card
        title="1. CARGAR PLANTILLA DE EXCEL PREDEFINIDA SEGÚN EL TIPO DE EMPRESA"
        icon={CloudUpload}
        actions={
          p.m2.plantilla ? (
            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
              PLANTILLA CARGADA
            </Badge>
          ) : (
            puedeCapturar && (
              <Button icon={CloudUpload} onClick={cargarPlantilla} loading={cargandoPlantilla}>
                CARGAR PLANTILLA
              </Button>
            )
          )
        }
      >
        <div className="flex flex-wrap items-center gap-4">
          <div className="bg-emerald-50 text-emerald-700 p-3 rounded-xl">
            <FileSpreadsheet size={30} />
          </div>
          <div className="flex-1 min-w-[220px]">
            <p className="text-sm font-black text-slate-800">{PLANTILLAS[empresa.tipoSociedad]}</p>
            <p className="text-[11px] font-semibold text-slate-500">ARCHIVO UNIFICADO CON 6 PESTAÑAS: ISR · IVA · SEGURIDAD SOCIAL · FISCAL · INFORMATIVAS · CIERRE FISCAL</p>
          </div>
        </div>
      </Card>

      {/* Paso 2: información adicional */}
      {p.m2.plantilla && (
        <Card
          title="2. ¿REQUIERE INFORMACIÓN ADICIONAL PARA EL CÁLCULO?"
          icon={ClipboardList}
          subtitle="SE SOLICITA SÓLO LA INFORMACIÓN NECESARIA (INPC, SUA, TASAS)"
          actions={
            completos ? (
              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
                DATOS COMPLETOS
              </Badge>
            ) : (
              <Badge className="bg-amber-50 text-amber-700 border-amber-200">SÍ · FALTAN DATOS</Badge>
            )
          }
        >
          {requeridos.length === 0 ? (
            <p className="text-xs font-semibold text-slate-500">NO SE REQUIERE INFORMACIÓN ADICIONAL: LOS PARÁMETROS YA EXISTEN EN EL REGISTRO DE LA EMPRESA.</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                acc.guardarDatos(datos);
              }}
            >
              <div className="grid md:grid-cols-3 gap-4">
                {requeridos.map((c) => (
                  <Field key={c.key} label={`${c.label}`} hint={c.ayuda}>
                    <div className="flex items-center gap-2">
                      <Badge className="bg-blue-50 text-blue-800 border-blue-200">{c.tipo}</Badge>
                      <TextInput
                        type="number"
                        step="0.0001"
                        required
                        disabled={!puedeCapturar}
                        value={datos[c.key] ?? ''}
                        onChange={(v) => setDatos((d) => ({ ...d, [c.key]: v }))}
                        placeholder={`EJ. ${c.ejemplo}`}
                      />
                    </div>
                  </Field>
                ))}
              </div>
              {puedeCapturar && (
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="secondary" icon={Sparkles} onClick={() => setDatos(Object.fromEntries(requeridos.map((c) => [c.key, c.ejemplo])))}>
                    USAR VALORES DE EJEMPLO
                  </Button>
                  <Button type="submit" icon={Save}>
                    GUARDAR DATOS
                  </Button>
                </div>
              )}
            </form>
          )}
        </Card>
      )}

      {/* Paso 3: cálculos */}
      {p.m2.plantilla && completos && (
        <Card
          title="3. VALIDACIÓN TRANSVERSAL Y CÁLCULOS"
          icon={Calculator}
          actions={
            puedeCapturar &&
            !m2ok && (
              <Button icon={Sparkles} onClick={generar} loading={generando >= 0}>
                GENERAR PAPELES DE TRABAJO
              </Button>
            )
          }
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {CALCULOS.map((c, i) => {
              const hecho = m2ok || generando > i;
              const activo = generando === i;
              const na = c.id === 'imss' && !empresa.tieneTrabajadores;
              return (
                <div key={c.id} className={cx('rounded-xl border p-4 transition', hecho ? 'border-emerald-200 bg-emerald-50/50' : activo ? 'border-blue-400 bg-blue-50' : 'border-slate-200')}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="h-9 w-9 rounded-full bg-blue-50 text-blue-900 flex items-center justify-center">
                        <c.icono size={18} />
                      </div>
                      <h4 className="font-black text-xs text-slate-800">{c.titulo}</h4>
                    </div>
                    {hecho ? <CircleCheck size={18} className="text-emerald-600" /> : activo ? <LoaderCircle size={18} className="animate-spin text-blue-900" /> : null}
                  </div>
                  <ul className="mt-2 space-y-0.5">
                    {c.items.map((it) => (
                      <li key={it} className="text-[10px] font-semibold text-slate-500">
                        • {it}
                      </li>
                    ))}
                  </ul>
                  {na && <p className="text-[10px] font-black text-amber-700 mt-1">NO APLICA: SIN TRABAJADORES</p>}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Paso 4: papeles generados */}
      {p.m2.generados && <PapelesTrabajo empresa={empresa} proceso={p} tol={tol} />}

      {/* Paso 5: envío a revisión */}
      {m2ok && p.estado === 'CAPTURA' && (
        <div className="bg-slate-800 p-8 rounded-xl text-center text-white shadow-lg">
          <h4 className="font-black text-lg mb-2">FINALIZACIÓN DE CAPTURA</h4>
          <p className="text-xs font-semibold text-slate-300 mb-6 max-w-xl mx-auto">
            LA BALANZA (MÓDULO 1) Y LOS PAPELES DE TRABAJO (MÓDULO 2) ESTÁN COMPLETOS. ENVÍE EL PROCESO AL ROL SUPERIOR PARA SU VALIDACIÓN.
          </p>
          {puede(usuario.rol, 'enviarRevision') ? (
            <Button variant="success" size="lg" icon={Send} onClick={acc.enviarRevision}>
              ENVIAR A REVISIÓN (ROL SUPERIOR)
            </Button>
          ) : (
            <p className="text-xs font-black text-amber-300">SOLO EL CONTADOR O SA PUEDEN ENVIAR A REVISIÓN.</p>
          )}
        </div>
      )}
      {p.estado !== 'CAPTURA' && (
        <div className="bg-blue-50 p-5 rounded-xl border-2 border-blue-200 flex flex-wrap items-center justify-center gap-3 text-center">
          <CircleCheck className="text-blue-700" size={22} />
          <span className="font-black text-blue-900 text-sm">
            EL PROCESO SE ENCUENTRA EN ESTADO: {p.estado.replace('_', ' ')} · {MESES[p.mes]} {ANIO}
          </span>
          {p.estado !== 'EN_REVISION' && (
            <Button size="sm" onClick={() => ir('modulo3')}>
              IR A MÓDULO 3 <ArrowRight size={14} />
            </Button>
          )}
        </div>
      )}
      <PanelRevision empresa={empresa} />
    </div>
  );
}
