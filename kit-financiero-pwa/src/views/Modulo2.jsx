import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Calculator, CircleCheck, ClipboardList, FileDown, FileSpreadsheet, FileText, Filter, Landmark, LoaderCircle, Lock, RefreshCw, Send, Sparkles, Table2, Users, Wand2 } from 'lucide-react';
import { useAuth } from '../auth';
import { api } from '../api/cliente';
import { useAccion, useDescargar, usePapel, useParametros, usePlantillas, useVersion } from '../api/hooks';
import { Alerta, Badge, Button, Card, Cargando, Confirmar, Field, PageHeader, Tabs, TextInput, Vacio, cx } from '../components/ui';
import { BotonesExportar } from '../components/Exportar';
import { ObservacionAlerta, PanelRevision } from '../components/Proceso';
import { fechaHora, mesNombre, money, num, pct } from '../lib/format';

export const CALCULOS = [
  { id: 'isr', titulo: '1. ISR', icono: Calculator, items: ['PAGOS PROVISIONALES MENSUALES', 'PAGOS ACUMULADOS ENERO-DICIEMBRE'] },
  { id: 'iva', titulo: '2. IVA', icono: FileText, items: ['CÁLCULO DE PAGOS DEFINITIVOS MENSUALES DE IVA'] },
  { id: 'imss', titulo: '3. SEGURIDAD SOCIAL', icono: Users, items: ['CÁLCULOS MENSUALES', 'CÁLCULOS BIMESTRALES (IMSS / INFONAVIT)'] },
  { id: 'fiscal', titulo: '4. FISCAL', icono: Landmark, items: ['PÉRDIDAS FISCALES', 'CÁLCULO DE CUFIN', 'CÁLCULO DE CUCA'] },
  { id: 'informativas', titulo: '5. INFORMATIVAS', icono: ClipboardList, items: ['GENERACIÓN DE DIOT', 'PRUEBAS GLOBALES DE RETENCIÓN'] },
  { id: 'cierre', titulo: '6. CIERRE FISCAL', icono: FileSpreadsheet, items: ['COMP. INFLACIONARIO', 'DEPREC. CONTABLE Y FISCAL', 'ER CONTABLE, FISCAL Y PTU'] },
];

/** Hojas de la plantilla de papeles de trabajo (misma estructura que el XLSX que genera la API). */
export const HOJAS_PLANTILLA = [
  { hoja: 'ISR', tabla: 'tblISR', titulo: 'PAGOS PROVISIONALES DE ISR', cols: ['MES', 'INGRESOS NOMINALES ACUM.', 'UTILIDAD FISCAL', '(-) PÉRDIDAS', 'BASE', 'ISR CAUSADO', '(-) PAGOS PREVIOS', 'ISR A PAGAR'], mensual: true },
  { hoja: 'IVA', tabla: 'tblIVA', titulo: 'PAGOS DEFINITIVOS DE IVA', cols: ['MES', 'IVA TRASLADADO', 'IVA ACREDITABLE', 'A CARGO / (A FAVOR)'], mensual: true },
  { hoja: 'SEGURIDAD SOCIAL', tabla: 'tblIMSS', titulo: 'CUOTAS IMSS / INFONAVIT', cols: ['MES', 'SUELDOS', 'IMSS MENSUAL', 'RCV / INFONAVIT BIMESTRAL', 'TOTAL'], mensual: true, trabajadores: true },
  { hoja: 'FISCAL', tabla: 'tblFiscal', titulo: 'PÉRDIDAS FISCALES, CUFIN Y CUCA', cols: ['CONCEPTO', 'IMPORTE'], conceptos: ['PÉRDIDA ACTUALIZADA', 'CUFIN INICIAL ACTUALIZADA', 'UFIN DEL EJERCICIO', 'CUFIN FINAL', 'CUCA ACTUALIZADA'] },
  { hoja: 'DIOT', tabla: 'tblDIOT', titulo: 'DIOT', cols: ['PROVEEDOR', 'RFC', 'BASE 16 %', 'IVA'] },
  { hoja: 'RETENCIONES', tabla: 'tblRetencion', titulo: 'PRUEBAS GLOBALES DE RETENCIÓN', cols: ['CONCEPTO', 'VALOR'], conceptos: ['SUELDOS ACUMULADOS', 'ISR RETENIDO ACUMULADO', 'TASA EFECTIVA', 'RESULTADO'] },
  { hoja: 'DEPRECIACION', tabla: 'tblDepreciacion', titulo: 'DEPRECIACIÓN CONTABLE Y FISCAL', cols: ['ACTIVO', 'MOI', 'TASA', 'CONTABLE', 'FISCAL'] },
  { hoja: 'CIERRE FISCAL', tabla: 'tblCierre', titulo: 'ER CONTABLE, FISCAL Y PTU', cols: ['CONCEPTO', 'IMPORTE'], conceptos: ['RESULTADO CONTABLE', '(+) NO DEDUCIBLES', '(±) AJUSTE ANUAL POR INFLACIÓN', '(-) DEPRECIACIÓN FISCAL', 'RESULTADO FISCAL', 'PTU (10 %)'] },
  { hoja: 'INFO', titulo: 'NOMBRES DEFINIDOS PARA MACROS', cols: ['NOMBRE', 'VALOR'], info: true },
];

const Barra = ({ w = 'w-16' }) => <span className={cx('inline-block h-2 rounded bg-slate-200 align-middle', w)} />;

/** Filas de muestra de una hoja: estructura real de la plantilla con importes ocultos. */
function filasMuestra(h, periodo, empresa) {
  const resto = h.cols.slice(1).map((_, i) => <Barra key={i} w={i % 2 ? 'w-12' : 'w-16'} />);
  if (h.info) {
    const fs = empresa.firmas ?? {};
    return [
      ['kf_Empresa', empresa.nombre],
      ['kf_RFC', empresa.rfc],
      ['kf_Anio', periodo.anio],
      ['kf_Mes', periodo.mes],
      ['kf_Documento', 'PAPELES DE TRABAJO'],
      ['kf_Elaboro', fs.elaboro?.nombre ?? '—'],
      ['kf_Reviso', fs.reviso?.nombre ?? '—'],
    ].map(([k, v]) => ({ celdas: [<span className="font-mono normal-case">{k}</span>, v] }));
  }
  if (h.mensual) {
    const meses = Array.from({ length: periodo.mes }, (_, i) => i + 1);
    const visibles = meses.length > 5 ? meses.slice(-5) : meses;
    return [...(meses.length > 5 ? [{ celdas: ['…', ...h.cols.slice(1).map(() => '')] }] : []), ...visibles.map((m) => ({ actual: m === periodo.mes, celdas: [mesNombre(m), ...resto] }))];
  }
  if (h.conceptos) return h.conceptos.map((c) => ({ celdas: [c, ...resto] }));
  return [0, 1, 2].map(() => ({ celdas: [<Barra w="w-24" />, ...resto] }));
}

/** Vista previa tipo hoja de cálculo de la plantilla seleccionada para el tipo de sociedad. */
function VistaPreviaPlantilla({ empresa, periodo }) {
  const hojas = useMemo(() => HOJAS_PLANTILLA.filter((h) => !h.trabajadores || empresa.tieneTrabajadores), [empresa.tieneTrabajadores]);
  const [activa, setActiva] = useState(hojas[0].hoja);
  const h = hojas.find((x) => x.hoja === activa) ?? hojas[0];
  const letras = h.cols.map((_, i) => String.fromCharCode(65 + i));
  const filas = filasMuestra(h, periodo, empresa);
  const archivo = `PAPELES_TRABAJO_${empresa.rfc}_${periodo.anio}${String(periodo.mes).padStart(2, '0')}.xlsx`;
  const celdaBase = 'border border-slate-200 px-2 py-1 whitespace-nowrap';

  return (
    <div className="rounded-lg border border-slate-300 overflow-hidden bg-white text-xs shadow-inner">
      <div className="bg-emerald-700 text-white px-3 py-1.5 flex items-center gap-2 font-bold">
        <FileSpreadsheet size={14} className="shrink-0" />
        <span className="truncate">{archivo}</span>
        <span className="ml-auto text-emerald-100 font-normal shrink-0">VISTA PREVIA</span>
      </div>
      <div className="flex items-center gap-2 px-2 py-1 border-b border-slate-200 bg-slate-50 font-mono text-slate-500">
        <span className="font-bold text-slate-700 w-8 text-center border-r border-slate-200 pr-2">A3</span>
        <span className="italic font-semibold">fx</span>
        <span className="truncate normal-case">{h.info ? '=kf_Empresa & " · " & kf_RFC' : `=${h.tabla}[#Encabezados]`}</span>
      </div>
      <div className="overflow-x-auto scroll-fino">
        <table className="min-w-full border-collapse tabular">
          <thead>
            <tr className="bg-slate-100 text-slate-500 font-normal">
              <th className={cx(celdaBase, 'w-8 text-center')} />
              {letras.map((l) => (
                <th key={l} className={cx(celdaBase, 'text-center min-w-[84px]')}>
                  {l}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className={cx(celdaBase, 'bg-slate-100 text-center text-slate-500 font-normal')}>1</td>
              <td colSpan={h.cols.length} className={cx(celdaBase, 'font-bold text-blue-900 text-xs')}>
                {h.titulo}
              </td>
            </tr>
            <tr>
              <td className={cx(celdaBase, 'bg-slate-100 text-center text-slate-500 font-normal')}>2</td>
              <td colSpan={h.cols.length} className={cx(celdaBase, 'font-normal text-slate-500')}>
                {periodo.texto} · {empresa.nombre} · RFC {empresa.rfc}
              </td>
            </tr>
            <tr>
              <td className={cx(celdaBase, 'bg-slate-100 text-center text-slate-500 font-normal')}>3</td>
              {h.cols.map((c) => (
                <td key={c} className={cx(celdaBase, 'bg-blue-900 text-white font-bold')}>
                  <span className="flex items-center justify-between gap-2">
                    {c}
                    {!h.info && <Filter size={9} className="text-blue-200 shrink-0" aria-label="Filtro" />}
                  </span>
                </td>
              ))}
            </tr>
            {filas.map((f, i) => (
              <tr key={i} className={f.actual ? 'bg-blue-50' : i % 2 ? 'bg-slate-50/60' : ''}>
                <td className={cx(celdaBase, 'bg-slate-100 text-center text-slate-500 font-normal')}>{i + 4}</td>
                {f.celdas.map((c, j) => (
                  <td key={j} className={cx(celdaBase, j === 0 ? 'font-semibold text-slate-700' : 'text-right', f.actual && j === 0 && 'font-bold text-blue-900')}>
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex overflow-x-auto border-t border-slate-200 bg-slate-100 scroll-fino" role="tablist" aria-label="Hojas de la plantilla">
        {hojas.map((x) => (
          <button
            key={x.hoja}
            role="tab"
            aria-selected={x.hoja === h.hoja}
            onClick={() => setActiva(x.hoja)}
            className={cx('px-3 py-1.5 font-bold whitespace-nowrap border-r border-slate-200', x.hoja === h.hoja ? 'bg-white text-emerald-700 border-b-2 border-b-emerald-600' : 'text-slate-500 hover:bg-white/60')}
          >
            {x.hoja}
          </button>
        ))}
      </div>
    </div>
  );
}

function Tabla({ cols, rows, foot }) {
  return (
    <div className="overflow-x-auto scroll-fino">
      <table className="w-full text-xs tabular">
        <thead className="bg-slate-100 text-xs font-bold text-slate-700">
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
            <tr key={i} className={cx('border-b border-slate-100', r.destacar && 'bg-blue-50 font-bold')}>
              {r.celdas.map((c, j) => (
                <td key={j} className={cx('px-3 py-1.5', j === 0 ? 'text-left font-semibold' : 'text-right')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot && (
          <tfoot className="bg-slate-800 text-white font-bold">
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
    <dl className="divide-y divide-slate-100 text-xs">
      {filas.map(([l, v, fuerte]) => (
        <div key={l} className={cx('flex justify-between gap-4 py-1.5', fuerte && 'font-bold text-slate-900')}>
          <dt className="font-normal text-slate-600">{l}</dt>
          <dd className="tabular font-bold">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PapelesTrabajo({ papelId, mes, tolerancia }) {
  const [tab, setTab] = useState('isr');
  const q = usePapel(papelId);
  if (q.isLoading) return <Cargando texto="CARGANDO PAPELES DE TRABAJO..." />;
  if (!q.data) return null;
  const pt = q.data.resultado;
  const fs = q.data.firmas ?? {};
  const tabs = CALCULOS.map((c) => ({ id: c.id, label: c.titulo.replace(/^\d\.\s/, ''), icon: c.icono }));
  const suma = (lst, k) => lst.reduce((a, x) => a + Number(x[k]), 0);

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-sm text-slate-800 flex items-center gap-2">
            <FileSpreadsheet size={18} className="text-emerald-700" /> PAPELES DE TRABAJO · V{q.data.version}
          </h3>
          <p className="text-xs font-normal text-slate-500">
            {fechaHora(q.data.generadoEn)} · ELABORÓ: {fs.elaboro?.nombre ?? '—'} · REVISÓ: {fs.reviso?.nombre ?? '—'}
          </p>
        </div>
        <BotonesExportar ruta={`/papeles/${papelId}/descarga`} formatos={['pdf', 'csv', 'xlsx']} />
      </div>
      {pt.mesesFaltantes?.length > 0 && (
        <div className="px-5 pt-3">
          <Alerta tipo="warn" titulo="FALTAN BALANZAS DE MESES ANTERIORES">
            LOS ACUMULADOS NO INCLUYEN: {pt.mesesFaltantes.map(mesNombre).join(', ')}.
          </Alerta>
        </div>
      )}
      <Tabs tabs={tabs} activo={tab} onChange={setTab} />
      <div className="p-5">
        {tab === 'isr' && (
          <>
            <p className="text-xs font-normal text-slate-500 mb-3">
              COEFICIENTE DE UTILIDAD: {Number(pt.parametros.cu).toFixed(4)} · TASA ISR {pct(pt.parametros.tasaIsr, 0)} · INPC MES {pt.parametros.inpcMes} · PÉRDIDAS ACTUALIZADAS:{' '}
              {money(pt.fiscal.perdidas.reduce((a, x) => a + Number(x.actualizada), 0))}
            </p>
            <Tabla
              cols={['MES', 'INGRESOS NOMINALES ACUM.', 'UTILIDAD FISCAL', '(-) PÉRDIDAS', 'BASE', 'ISR CAUSADO', '(-) PAGOS PREVIOS', 'ISR A PAGAR']}
              rows={pt.isr.map((r) => ({ destacar: r.mes === mes, celdas: [mesNombre(r.mes), num(r.ing), num(r.uf), num(r.pf), num(r.base), num(r.causado), num(r.previos), num(r.aPagar)] }))}
            />
          </>
        )}
        {tab === 'iva' && (
          <Tabla
            cols={['MES', 'IVA TRASLADADO COBRADO', 'IVA ACREDITABLE PAGADO', 'IVA A CARGO / (A FAVOR)', 'SITUACIÓN']}
            rows={pt.iva.map((r) => ({ destacar: r.mes === mes, celdas: [mesNombre(r.mes), num(r.tras), num(r.acr), num(r.saldo), r.saldo >= 0 ? 'A CARGO' : 'A FAVOR'] }))}
            foot={['TOTAL', num(suma(pt.iva, 'tras')), num(suma(pt.iva, 'acr')), num(suma(pt.iva, 'saldo')), '']}
          />
        )}
        {tab === 'imss' &&
          (pt.imss ? (
            <div className="space-y-4">
              <Tabla
                cols={['MES', 'SUELDOS Y SALARIOS', 'CUOTAS IMSS (MENSUAL)', 'RCV / INFONAVIT (BIMESTRAL)', 'TOTAL']}
                rows={pt.imss.filas.map((r) => ({ destacar: r.mes === mes, celdas: [mesNombre(r.mes), num(r.sueldos), num(r.imss), Number(r.bimestral) ? num(r.bimestral) : '—', num(r.total)] }))}
              />
              <div className={cx('rounded-lg border p-3 text-xs font-bold flex flex-wrap gap-4', Math.abs(pt.imss.dif ?? 0) <= tolerancia ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800')}>
                <span>CONCILIACIÓN SUA {mesNombre(mes)}:</span>
                <span>CÁLCULO {money(pt.imss.esperado)}</span>
                <span>SUA DECLARADO {pt.imss.declarado === null ? '—' : money(pt.imss.declarado)}</span>
                <span>
                  DIFERENCIA {pt.imss.dif === null ? '—' : money(pt.imss.dif)} {pt.imss.dif !== null && (Math.abs(pt.imss.dif) <= tolerancia ? '(TOLERADO)' : '(REVISAR)')}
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
              {pt.fiscal.perdidas.length === 0 && <p className="text-xs font-normal text-slate-400">SIN PÉRDIDAS FISCALES REGISTRADAS.</p>}
              {pt.fiscal.perdidas.map((x) => (
                <Lineas
                  key={x.ejercicio}
                  filas={[
                    ['EJERCICIO DE ORIGEN', x.ejercicio],
                    ['PÉRDIDA PENDIENTE', money(x.original)],
                    ['FACTOR (ART. 17-A CFF)', Number(x.factor).toFixed(4)],
                    ['PÉRDIDA ACTUALIZADA', money(x.actualizada)],
                    ['AMORTIZADA EN PAGOS PROVISIONALES', money(x.amortizada)],
                    ['REMANENTE POR AMORTIZAR', money(x.remanente), true],
                  ]}
                />
              ))}
            </Card>
            <Card title="CUFIN" bodyClass="p-4">
              {pt.fiscal.cufin ? (
                <Lineas
                  filas={[
                    ['SALDO INICIAL', money(pt.fiscal.cufin.inicial)],
                    ['FACTOR DE ACTUALIZACIÓN', Number(pt.fiscal.cufin.factor).toFixed(4)],
                    ['SALDO ACTUALIZADO', money(pt.fiscal.cufin.actualizada)],
                    ['(+) UFIN DEL EJERCICIO (ESTIMADA)', money(pt.fiscal.cufin.ufin)],
                    ['SALDO FINAL CUFIN', money(pt.fiscal.cufin.final), true],
                  ]}
                />
              ) : (
                <p className="text-xs font-normal text-slate-400">SIN SALDO INICIAL DE CUFIN REGISTRADO.</p>
              )}
            </Card>
            <Card title="CUCA" bodyClass="p-4">
              <Lineas
                filas={[
                  ['CAPITAL APORTADO', money(pt.fiscal.cuca.capital)],
                  ['FACTOR DE ACTUALIZACIÓN', Number(pt.fiscal.cuca.factor).toFixed(4)],
                  ['SALDO CUCA ACTUALIZADO', money(pt.fiscal.cuca.saldo), true],
                ]}
              />
            </Card>
          </div>
        )}
        {tab === 'informativas' && (
          <div className="grid lg:grid-cols-2 gap-5">
            <Card title={`DIOT · ${mesNombre(mes)}`} bodyClass="p-0">
              <Tabla
                cols={['PROVEEDOR', 'RFC', 'BASE 16 %', 'IVA PAGADO']}
                rows={pt.informativas.diot.map((d) => ({ celdas: [d.nombre, d.rfc, num(d.base), num(d.iva)] }))}
                foot={['TOTAL', '', num(suma(pt.informativas.diot, 'base')), num(suma(pt.informativas.diot, 'iva'))]}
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
                  ['FACTOR DE AJUSTE', Number(pt.cierre.factorInfl).toFixed(4)],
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
                  ...(Number(pt.cierre.ajusteManual) ? [['  INCLUYE AJUSTE MANUAL DE PLANTILLA', money(pt.cierre.ajusteManual)]] : []),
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

const NUMERO = /^\d+(\.\d+)?$/;

export default function Modulo2({ empresa, periodo: p, ir }) {
  const { puede } = useAuth();
  const { ejecutar, ocupado } = useAccion();
  const handleDescargar = useDescargar();
  const plantillas = usePlantillas().data ?? [];
  const demo = useVersion().data?.demo;
  const tolerancia = useParametros().data?.tolerancia ?? 5;
  const [datos, setDatos] = useState({});
  const [generando, setGenerando] = useState(-1);
  const [confirmar, setConfirmar] = useState(null); // 'generar' | 'enviar'
  const [enviarAlTerminar, setEnviarAlTerminar] = useState(true);
  const resultadosRef = useRef(null);
  const datosServidor = JSON.stringify(p?.m2?.datos ?? {});
  useEffect(() => {
    setDatos(JSON.parse(datosServidor));
  }, [p?.id, datosServidor]);

  if (!p) return <Alerta tipo="warn" titulo="NO HAY PERIODO ABIERTO" />;

  if (!p.m1.guardada) {
    return (
      <div className="space-y-6">
        <PageHeader titulo="MÓDULO 2: PAPELES DE TRABAJO" subtitulo="PLANTILLA EXCEL SEGÚN EL TIPO DE SOCIEDAD" icon={FileSpreadsheet} />
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <Lock className="mx-auto text-slate-300 mb-3" size={48} />
          <h3 className="font-bold text-slate-700">REQUIERE BALANZA VALIDADA</h3>
          <p className="text-xs font-normal text-slate-500 mt-2">EL MÓDULO 2 SE HABILITA CUANDO LA BALANZA DEL MÓDULO 1 ESTÁ VALIDADA Y GUARDADA.</p>
          <Button className="mt-5" onClick={() => ir('modulo1')}>
            IR AL MÓDULO 1 <ArrowRight size={14} />
          </Button>
        </div>
      </div>
    );
  }

  const m2 = p.m2;
  const puedeCapturar = p.estado === 'CAPTURA' && puede('capturar');
  const puedeEnviar = p.estado === 'CAPTURA' && puede('enviarRevision');
  const m2ok = m2.generados && !m2.requiereRecalculo;
  const automaticos = m2.requeridos.filter((r) => r.automatico);
  const pendientesCaptura = m2.requeridos.filter((r) => !r.automatico);
  const faltantes = pendientesCaptura.filter((c) => !NUMERO.test(String(datos[c.key] ?? '').trim()));
  const plantilla = m2.plantilla ?? plantillas.find((x) => x.tipoSociedad === empresa.tipoSociedad && x.activa !== false);
  const destinoTrasRevision = p.m3.generados ? 'modulo4' : 'modulo3';
  const rutaPapeles = m2.papelId ? `/papeles/${m2.papelId}/descarga` : null;

  // ------------------------------------------------------------ handlers

  const handleDato = (key) => (valor) => setDatos((d) => ({ ...d, [key]: valor }));

  const handleEjemplos = () => setDatos((d) => ({ ...d, ...Object.fromEntries(pendientesCaptura.filter((c) => c.ejemplo).map((c) => [c.key, c.ejemplo])) }));

  const handleAbrirGenerar = () => {
    setEnviarAlTerminar(puedeEnviar);
    setConfirmar('generar');
  };

  const animarCalculos = () => {
    let i = 0;
    setGenerando(0);
    const t = setInterval(() => setGenerando(++i > 5 ? 5 : i), 350);
    return () => {
      clearInterval(t);
      setGenerando(-1);
    };
  };

  /** Aplica la plantilla (si falta), guarda los datos capturados y genera los papeles (trabajo asíncrono). */
  const handleGenerar = async () => {
    const enviar = enviarAlTerminar && puedeEnviar;
    setConfirmar(null);
    const detener = animarCalculos();
    try {
      await ejecutar(
        async () => {
          if (!m2.plantilla) await api(`/periodos/${p.id}/plantilla`, { method: 'POST' });
          if (pendientesCaptura.length) await api(`/periodos/${p.id}/datos-adicionales`, { method: 'PUT', body: { datos } });
          return api(`/periodos/${p.id}/papeles`, { method: 'POST' });
        },
        { exito: enviar ? null : m2.requiereRecalculo ? 'PAPELES RECALCULADOS.' : 'PAPELES DE TRABAJO GENERADOS.', clave: 'generar' },
      );
      if (enviar) {
        await ejecutar(() => api(`/periodos/${p.id}/enviar-revision`, { method: 'POST' }), { exito: 'PAPELES GENERADOS Y ENVIADOS A REVISIÓN DEL ROL SUPERIOR.', clave: 'enviar' });
        ir(destinoTrasRevision);
      } else {
        setTimeout(() => resultadosRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150);
      }
    } catch {
      /* el aviso de error ya se mostró */
    } finally {
      detener();
    }
  };

  const handleEnviar = async () => {
    try {
      await ejecutar(() => api(`/periodos/${p.id}/enviar-revision`, { method: 'POST' }), { exito: 'PROCESO ENVIADO A REVISIÓN DEL ROL SUPERIOR.', clave: 'enviar' });
      setConfirmar(null);
      ir(destinoTrasRevision);
    } catch {
      setConfirmar(null);
    }
  };

  // ------------------------------------------------------------ vista

  return (
    <div className="space-y-5">
      <PageHeader titulo="MÓDULO 2: PAPELES DE TRABAJO" subtitulo="PLANTILLA EXCEL SEGÚN EL TIPO DE SOCIEDAD · CÁLCULOS AUTOMÁTICOS" icon={FileSpreadsheet} />
      <ObservacionAlerta periodo={p} />
      {m2.requiereRecalculo && (
        <Alerta tipo="error" titulo="DISCREPANCIAS EN EL CHECKLIST FINAL (M4): RECALCULE LOS PAPELES">
          EL RESULTADO CONTABLE DE LA PLANTILLA NO COINCIDE CON LOS ESTADOS FINANCIEROS. AL RECALCULAR SE ELIMINAN LOS AJUSTES MANUALES Y DESPUÉS SE ENVÍA A REVISIÓN DE NUEVO.
        </Alerta>
      )}

      <div className="grid lg:grid-cols-5 gap-5 items-start">
        <Card
          className="lg:col-span-3 min-w-0"
          title="PLANTILLA SELECCIONADA"
          icon={Table2}
          subtitle={plantilla ? `${plantilla.nombre} · V${plantilla.version}` : 'SIN PLANTILLA REGISTRADA PARA EL TIPO DE SOCIEDAD'}
          actions={
            <div className="flex items-center gap-2">
              {m2.plantilla ? (
                <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
                  APLICADA
                </Badge>
              ) : (
                <Badge className="bg-slate-50 text-slate-600 border-slate-200">SE APLICA AL GENERAR</Badge>
              )}
              {plantilla?.id && (
                <Button size="sm" variant="ghost" icon={FileDown} onClick={() => handleDescargar(`/plantillas/${plantilla.id}/descarga`)} title="DESCARGAR PLANTILLA BASE">
                  BASE
                </Button>
              )}
            </div>
          }
        >
          <VistaPreviaPlantilla empresa={empresa} periodo={p} />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {CALCULOS.map((c, i) => {
              const hecho = (m2ok && generando < 0) || generando > i;
              const activo = generando === i;
              return (
                <span
                  key={c.id}
                  title={c.items.join(' · ')}
                  className={cx(
                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition',
                    hecho ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : activo ? 'bg-blue-50 border-blue-300 text-blue-900' : 'bg-white border-slate-200 text-slate-500',
                  )}
                >
                  {hecho ? <CircleCheck size={12} /> : activo ? <LoaderCircle size={12} className="animate-spin" /> : <c.icono size={12} />}
                  {c.titulo.replace(/^\d\.\s/, '')}
                </span>
              );
            })}
          </div>
          <p className="mt-2 text-xs font-normal text-slate-400">XLSX CON TABLAS DE EXCEL (FILTROS) Y NOMBRES DEFINIDOS <span className="font-mono normal-case">kf_*</span> EN LA HOJA INFO PARA USARSE DESDE MACROS (.XLSM).</p>
        </Card>

        <Card
          className="lg:col-span-2 min-w-0"
          title="DATOS PARA EL CÁLCULO"
          icon={ClipboardList}
          subtitle="SOLO SE PIDE LO QUE NO SE OBTIENE AUTOMÁTICAMENTE"
          actions={
            faltantes.length ? (
              <Badge className="bg-amber-50 text-amber-700 border-amber-200">FALTAN {faltantes.length}</Badge>
            ) : (
              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
                COMPLETOS
              </Badge>
            )
          }
        >
          <ul className="space-y-1.5 mb-4">
            {automaticos.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-3 text-xs border-b border-slate-50 pb-1.5" title={r.ayuda}>
                <span className="font-normal text-slate-600">{r.label}</span>
                <span className="text-right">
                  <span className="font-bold text-slate-800 tabular">{r.valor}</span>
                  <span className="block text-xs font-bold text-emerald-700">{r.fuente === 'MUESTRA' ? 'MUESTRA (SIN TOKEN BANXICO)' : r.fuente}</span>
                </span>
              </li>
            ))}
          </ul>
          {pendientesCaptura.length > 0 && (
            <div className="space-y-3">
              {pendientesCaptura.map((c) => {
                const valor = datos[c.key] ?? '';
                const invalido = valor !== '' && !NUMERO.test(String(valor).trim());
                return (
                  <Field key={c.key} label={c.label} hint={c.ayuda} error={invalido ? 'CAPTURE UN NÚMERO VÁLIDO' : null}>
                    <TextInput inputMode="decimal" disabled={!puedeCapturar} value={valor} onChange={handleDato(c.key)} placeholder={c.ejemplo ? `EJ. ${c.ejemplo}` : ''} aria-invalid={invalido} />
                  </Field>
                );
              })}
              {demo && puedeCapturar && (
                <Button size="sm" variant="ghost" icon={Wand2} onClick={handleEjemplos}>
                  USAR VALORES DE EJEMPLO
                </Button>
              )}
            </div>
          )}
          {pendientesCaptura.length === 0 && <p className="text-xs font-normal text-slate-500">TODOS LOS PARÁMETROS SE OBTUVIERON AUTOMÁTICAMENTE.</p>}
        </Card>
      </div>

      {/* Barra de acción principal */}
      <div className="sticky bottom-3 z-20 bg-white/95 backdrop-blur rounded-xl border border-slate-200 shadow-lg px-4 py-3 flex flex-wrap items-center gap-3">
        {m2ok ? (
          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
            PAPELES V{m2.version} GENERADOS
          </Badge>
        ) : generando >= 0 ? (
          <Badge className="bg-blue-50 text-blue-800 border-blue-200" icon={LoaderCircle}>
            CALCULANDO...
          </Badge>
        ) : (
          <Badge className={faltantes.length ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-slate-50 text-slate-700 border-slate-200'}>{faltantes.length ? 'CAPTURE LOS DATOS FALTANTES' : 'LISTO PARA GENERAR'}</Badge>
        )}
        {m2ok && <BotonesExportar ruta={rutaPapeles} formatos={['pdf', 'csv', 'xlsx']} />}
        <div className="ml-auto flex flex-wrap gap-2 max-sm:w-full">
          {puedeCapturar && (
            <Button
              variant={m2ok ? 'secondary' : 'primary'}
              icon={m2ok || m2.requiereRecalculo ? RefreshCw : Sparkles}
              disabled={faltantes.length > 0 || !plantilla}
              loading={generando >= 0}
              onClick={handleAbrirGenerar}
              className="max-sm:w-full max-sm:whitespace-normal"
            >
              {m2.requiereRecalculo ? 'RECALCULAR PAPELES' : m2ok ? 'REGENERAR' : 'GENERAR PAPELES DE TRABAJO'}
            </Button>
          )}
          {m2ok && puedeEnviar && (
            <Button variant="success" icon={Send} onClick={() => setConfirmar('enviar')}>
              ENVIAR A REVISIÓN
            </Button>
          )}
          {['APROBADO', 'PUBLICADO'].includes(p.estado) && (
            <Button onClick={() => ir(destinoTrasRevision)}>
              IR A {destinoTrasRevision === 'modulo4' ? 'MÓDULO 4' : 'MÓDULO 3'} <ArrowRight size={14} />
            </Button>
          )}
        </div>
      </div>

      {p.estado === 'EN_REVISION' && !puede('aprobar') && (
        <Alerta tipo="warn" titulo="PROCESO EN REVISIÓN">
          LOS MÓDULOS 3 Y 4 SE DESBLOQUEAN CUANDO EL ROL SUPERIOR APRUEBE LOS PAPELES DE TRABAJO.
        </Alerta>
      )}
      <PanelRevision periodo={p} />

      {m2.papelId && (
        <div ref={resultadosRef} className="scroll-mt-32">
          <PapelesTrabajo papelId={m2.papelId} mes={p.mes} tolerancia={tolerancia} />
        </div>
      )}

      <Confirmar
        open={confirmar === 'generar'}
        titulo={m2.requiereRecalculo ? 'RECALCULAR PAPELES DE TRABAJO' : 'GENERAR PAPELES DE TRABAJO'}
        icon={Sparkles}
        textoConfirmar={enviarAlTerminar && puedeEnviar ? 'GENERAR Y ENVIAR' : 'GENERAR'}
        onCancelar={() => setConfirmar(null)}
        onConfirmar={handleGenerar}
      >
        <p>
          SE APLICARÁ <b>{plantilla?.nombre}</b> (V{plantilla?.version}) A {p.texto} Y SE CALCULARÁN ISR, IVA, {empresa.tieneTrabajadores ? 'SEGURIDAD SOCIAL, ' : ''}FISCAL, INFORMATIVAS Y CIERRE FISCAL.
        </p>
        {m2ok && <p className="mt-2">LA VERSIÓN ACTUAL (V{m2.version}) SERÁ REEMPLAZADA.</p>}
        {puedeEnviar && (
          <label className="mt-3 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 cursor-pointer">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-blue-900" checked={enviarAlTerminar} onChange={(e) => setEnviarAlTerminar(e.target.checked)} />
            <span>
              <b>ENVIAR A REVISIÓN AL TERMINAR</b>
              <span className="block text-xs text-slate-500">SE ABRIRÁ EL {destinoTrasRevision === 'modulo4' ? 'MÓDULO 4' : 'MÓDULO 3'}, QUE SE DESBLOQUEA CUANDO EL ROL SUPERIOR APRUEBE.</span>
            </span>
          </label>
        )}
      </Confirmar>

      <Confirmar open={confirmar === 'enviar'} titulo="ENVIAR A REVISIÓN" icon={Send} variant="success" textoConfirmar="ENVIAR" cargando={ocupado === 'enviar'} onCancelar={() => setConfirmar(null)} onConfirmar={handleEnviar}>
        <p>
          SE ENVIARÁN LA BALANZA (M1) Y LOS PAPELES DE TRABAJO V{m2.version} (M2) DE {p.texto} AL ROL SUPERIOR. MIENTRAS ESTÉ EN REVISIÓN NO SE PODRÁN MODIFICAR.
        </p>
      </Confirmar>
    </div>
  );
}
