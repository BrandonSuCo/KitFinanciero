import { CircleCheck, CircleX } from 'lucide-react';
import { ANIO, COLORES_FORMATO, TIPOS_CEDULA, firmas, usuarioPorId } from '../data/seed';
import { balanceGeneral, crucesM4, estadoResultados, papelesTrabajo, procesoHistorico, resumenEjecutivo, seguridadSocialMes, ejercicio } from '../lib/contabilidad';
import { MESES, contable, fecha, money, num, pct } from '../lib/format';
import { cx } from './ui';

export const ultimoDia = (m) => new Date(ANIO, m + 1, 0).getDate();
export const alCierre = (m) => `AL ${ultimoDia(m)} DE ${MESES[m]} DE ${ANIO}`;
export const delPeriodo = (d, h) => `DEL 1 DE ${MESES[d]} AL ${ultimoDia(h)} DE ${MESES[h]} DE ${ANIO}`;

export const FORMATO_DEFAULT = { nombre: 'FORMATO ESTÁNDAR', color: 'AZUL', detalle: 'CUENTA', firmas: true, leyenda: 'CIFRAS EXPRESADAS EN PESOS MEXICANOS' };

function Firmas({ color }) {
  const fs = firmas();
  return (
    <div className="grid grid-cols-3 gap-6 mt-10 pt-2">
      {[
        ['ELABORÓ', fs.elaboro],
        ['REVISÓ', fs.reviso],
        ['AUTORIZÓ', fs.autorizo],
      ].map(([l, u]) => (
        <div key={l} className="text-center">
          <div className="border-t-2 mx-4 pt-1.5" style={{ borderColor: color }} />
          <p className="text-[10px] font-black text-slate-800">{u.nombre}</p>
          <p className="text-[9px] font-bold text-slate-500">
            {l} · {u.puesto}
          </p>
        </div>
      ))}
    </div>
  );
}

/** Documento de estado financiero con formato personalizado (color, detalle, firmas, leyenda). */
export function EstadoFinanciero({ empresa, titulo, periodo, columnas, rows, formato = FORMATO_DEFAULT, variacion = false, compacto }) {
  const c = COLORES_FORMATO[formato.color] ?? COLORES_FORMATO.AZUL;
  const conVar = variacion && columnas.length >= 2;
  const heads = conVar ? [...columnas.slice(0, 2), 'VARIACIÓN', ...columnas.slice(2)] : columnas;
  const vals = (v) => (conVar ? [v[0], v[1], v[1] - v[0], ...v.slice(2)] : v);
  return (
    <div className={cx('print-area bg-white', !compacto && 'border border-slate-200 rounded-xl shadow-sm p-6 lg:p-8')}>
      <div className="text-center pb-4 mb-4 border-b-4" style={{ borderColor: c.primario }}>
        <p className="text-lg font-black" style={{ color: c.primario }}>
          {empresa.nombre}
        </p>
        <p className="text-[11px] font-mono font-bold text-slate-500">RFC {empresa.rfc}</p>
        <p className="text-sm font-black text-slate-800 mt-2">{titulo}</p>
        <p className="text-[11px] font-bold text-slate-600">{periodo}</p>
        <p className="text-[10px] font-semibold text-slate-400 mt-0.5">{formato.leyenda}</p>
      </div>
      <div className="overflow-x-auto scroll-fino">
        <table className="w-full text-[11px] tabular">
          <thead>
            <tr style={{ background: c.primario }} className="text-white">
              <th className="px-3 py-2 text-left text-[10px] font-black">CONCEPTO</th>
              {heads.map((h) => (
                <th key={h} className="px-3 py-2 text-right text-[10px] font-black whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              if (r.tipo === 'espacio')
                return (
                  <tr key={i}>
                    <td colSpan={heads.length + 1} className="py-1.5" />
                  </tr>
                );
              if (r.tipo === 'titulo')
                return (
                  <tr key={i}>
                    <td colSpan={heads.length + 1} className="px-3 pt-3 pb-1 text-xs font-black" style={{ color: c.primario }}>
                      {r.label}
                    </td>
                  </tr>
                );
              if (r.tipo === 'grupo')
                return (
                  <tr key={i}>
                    <td colSpan={heads.length + 1} className="px-3 pt-2 pb-0.5 pl-5 text-[11px] font-black text-slate-700">
                      {r.label}
                    </td>
                  </tr>
                );
              const total = r.tipo === 'total' || r.tipo === 'gran-total';
              return (
                <tr
                  key={i}
                  style={r.tipo === 'gran-total' ? { background: c.suave } : undefined}
                  className={cx(total ? 'font-black border-t border-slate-300' : 'border-b border-slate-50', r.tipo === 'gran-total' && 'border-t-2 border-b-2')}
                >
                  <td className={cx('px-3 py-1', r.tipo === 'subcuenta' ? 'pl-12 font-semibold text-slate-500' : r.tipo === 'cuenta' ? 'pl-8 font-semibold text-slate-700' : 'pl-5')}>{r.label}</td>
                  {vals(r.valores).map((v, j) => (
                    <td key={j} className={cx('px-3 py-1 text-right whitespace-nowrap', conVar && j === 2 && 'text-slate-500 italic')}>
                      {contable(v)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {formato.firmas && <Firmas color={c.primario} />}
    </div>
  );
}

/** Contenido de una cédula: secciones tabulares (se usan para pantalla y para CSV). */
export function datosCedula(empresa, tipo, mes) {
  const proceso = empresa.proceso.mes === mes ? empresa.proceso : procesoHistorico(empresa, mes);
  const per = `${MESES[mes]} ${ANIO}`;
  const titulo = `${TIPOS_CEDULA[tipo]} · ${per}`;
  const secciones = [];
  if (tipo === 'RESUMEN') {
    const r = resumenEjecutivo(empresa, proceso);
    secciones.push({
      titulo: 'INDICADORES DEL PERIODO',
      cols: ['CONCEPTO', 'IMPORTE'],
      filas: [
        ['VENTAS NETAS DEL MES', money(r.ventasMes)],
        ['VENTAS NETAS ACUMULADAS', money(r.ventasAcum)],
        ['UTILIDAD ANTES DE IMPUESTOS DEL MES', money(r.utilidadMes)],
        ['UTILIDAD ANTES DE IMPUESTOS ACUMULADA', money(r.utilidadAcum)],
        ['MARGEN DE UTILIDAD ACUMULADO', pct(r.margen)],
        ['ACTIVO TOTAL', money(r.activo)],
        ['PASIVO TOTAL', money(r.pasivo)],
        ['CAPITAL CONTABLE', money(r.capital)],
        ['RAZÓN DE LIQUIDEZ (AC / PC)', r.liquidez.toFixed(2)],
      ],
    });
    secciones.push({
      titulo: 'OBLIGACIONES FISCALES DEL MES',
      cols: ['CONCEPTO', 'IMPORTE'],
      filas: [
        ['ISR PAGO PROVISIONAL A PAGAR', money(r.isrPagar)],
        [r.ivaSaldo >= 0 ? 'IVA A CARGO' : 'IVA A FAVOR', money(Math.abs(r.ivaSaldo))],
        ...(r.imss !== null ? [['CUOTAS IMSS / INFONAVIT', money(r.imss)]] : []),
        ['PTU ESTIMADA DEL EJERCICIO', money(r.ptu)],
      ],
    });
    secciones.push({
      titulo: 'CHECKLIST FINAL',
      cols: ['CRUCE', 'DIFERENCIA', 'RESULTADO'],
      filas: [
        ['RESULTADO CONTABLE: ER VS FISCAL VS BALANCE', money(r.cruces.c1.dif), r.cruces.c1.dif <= 5 ? 'COINCIDE' : 'NO COINCIDE'],
        ['COSTO DE LO VENDIDO VS ESTADO DE RESULTADOS', money(r.cruces.c2.dif), r.cruces.c2.dif <= 5 ? 'COINCIDE' : 'NO COINCIDE'],
        ['PAPELES DE TRABAJO VS BALANZA', money(r.cruces.c3.dif), r.cruces.c3.dif <= 5 ? 'COINCIDE' : 'NO COINCIDE'],
      ],
    });
    return { titulo, secciones, kpis: r };
  }
  if (tipo === 'EF') {
    const bg = balanceGeneral(empresa, [{ tipo: 'punto', mes }], 'GRUPO');
    const er = estadoResultados(empresa, [{ tipo: 'rango', desde: mes, hasta: mes }, { tipo: 'rango', desde: 0, hasta: mes }], 'GRUPO');
    const lineas = (rows) => rows.filter((r) => r.valores).map((r) => [r.label, ...r.valores.map(num)]);
    secciones.push({ titulo: `BALANCE GENERAL ${alCierre(mes)}`, cols: ['CONCEPTO', 'IMPORTE'], filas: lineas(bg.rows) });
    secciones.push({ titulo: `ESTADO DE RESULTADOS ${delPeriodo(0, mes)}`, cols: ['CONCEPTO', 'DEL MES', 'ACUMULADO'], filas: lineas(er.rows) });
    return { titulo, secciones };
  }
  const pt = papelesTrabajo(empresa, proceso);
  if (tipo === 'ISR') {
    const r = pt.isr[mes];
    secciones.push({
      titulo: 'PAGO PROVISIONAL DE ISR',
      cols: ['CONCEPTO', 'IMPORTE'],
      filas: [
        ['INGRESOS NOMINALES ACUMULADOS', money(r.ing)],
        ['COEFICIENTE DE UTILIDAD', pt.parametros.cu.toFixed(4)],
        ['UTILIDAD FISCAL ESTIMADA', money(r.uf)],
        ['(-) PÉRDIDAS FISCALES AMORTIZADAS', money(r.pf)],
        ['BASE PARA EL PAGO PROVISIONAL', money(r.base)],
        ['ISR CAUSADO (30 %)', money(r.causado)],
        ['(-) PAGOS PROVISIONALES ANTERIORES', money(r.previos)],
        ['ISR A PAGAR', money(r.aPagar)],
      ],
    });
  }
  if (tipo === 'IVA') {
    const r = pt.iva[mes];
    secciones.push({
      titulo: 'PAGO DEFINITIVO DE IVA',
      cols: ['CONCEPTO', 'IMPORTE'],
      filas: [
        ['IVA TRASLADADO COBRADO', money(r.tras)],
        ['(-) IVA ACREDITABLE PAGADO', money(r.acr)],
        [r.saldo >= 0 ? 'IVA A CARGO' : 'IVA A FAVOR', money(Math.abs(r.saldo))],
      ],
    });
  }
  if (tipo === 'IMSS') {
    const r = seguridadSocialMes(ejercicio(empresa), mes);
    secciones.push({
      titulo: 'CUOTAS DE SEGURIDAD SOCIAL',
      cols: ['CONCEPTO', 'IMPORTE'],
      filas: [
        ['SUELDOS Y SALARIOS DEL MES', money(r.sueldos)],
        ['CUOTAS IMSS (MENSUAL)', money(r.imss)],
        ['RCV / INFONAVIT (BIMESTRAL)', r.bimestral ? money(r.bimestral) : 'NO APLICA ESTE MES'],
        ['TOTAL A ENTERAR', money(r.total)],
      ],
    });
  }
  if (tipo === 'CHECKLIST') {
    const c = crucesM4(empresa, proceso, 5);
    secciones.push({
      titulo: 'CRUCES AUTOMÁTICOS DE CONCILIACIÓN',
      cols: ['CRUCE', 'MÓDULO A', 'MÓDULO B', 'DIFERENCIA'],
      filas: [
        ['RESULTADO CONTABLE (M2 VS M3)', money(c.c1.m2), money(c.c1.er), money(c.c1.dif)],
        ['COSTO DE LO VENDIDO (M2 VS M3)', money(c.c2.m2), money(c.c2.er), money(c.c2.dif)],
        ['PAPELES DE TRABAJO VS BALANZA (M2 VS M1)', money(c.c3.papeles), money(c.c3.balanza), money(c.c3.dif)],
      ],
    });
    secciones.push({ titulo: 'RESULTADO', cols: ['VALIDACIÓN', 'ESTADO'], filas: [['TOLERANCIA MÁXIMA $5.00', c.ok ? 'DENTRO DE TOLERANCIA' : 'FUERA DE TOLERANCIA']] });
  }
  return { titulo, secciones };
}

export function DocumentoCedula({ empresa, cedula, borrador }) {
  const d = datosCedula(empresa, cedula.tipo, cedula.mes);
  const aut = usuarioPorId(cedula.autorizo);
  const c = COLORES_FORMATO[empresa.formatoEF?.color ?? 'AZUL'];
  return (
    <div className="print-area bg-white">
      <div className="text-center pb-4 mb-4 border-b-4" style={{ borderColor: c.primario }}>
        <p className="text-lg font-black" style={{ color: c.primario }}>
          {empresa.nombre}
        </p>
        <p className="text-[11px] font-mono font-bold text-slate-500">RFC {empresa.rfc}</p>
        <p className="text-sm font-black text-slate-800 mt-2">{d.titulo}</p>
        {borrador ? (
          <p className="text-[10px] font-black text-amber-700 mt-1">VISTA PREVIA · PENDIENTE DE AUTORIZACIÓN DEL SOCIO / SA</p>
        ) : (
          <p className="text-[10px] font-black text-emerald-700 mt-1 inline-flex items-center gap-1">
            <CircleCheck size={12} /> CÉDULA AUTORIZADA POR {aut?.nombre} · {fecha(cedula.publicada)}
          </p>
        )}
      </div>
      {d.kpis && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          {[
            ['VENTAS DEL MES', money(d.kpis.ventasMes)],
            ['UTILIDAD ACUMULADA', money(d.kpis.utilidadAcum)],
            ['MARGEN', pct(d.kpis.margen)],
            ['LIQUIDEZ', d.kpis.liquidez.toFixed(2)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg border p-3" style={{ borderColor: c.primario + '40', background: c.suave }}>
              <p className="text-[9px] font-black text-slate-500 tracking-widest">{l}</p>
              <p className="text-base font-black tabular" style={{ color: c.primario }}>
                {v}
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-5">
        {d.secciones.map((s) => (
          <div key={s.titulo}>
            <p className="text-[11px] font-black mb-1.5" style={{ color: c.primario }}>
              {s.titulo}
            </p>
            <table className="w-full text-[11px] tabular">
              <thead>
                <tr className="bg-slate-100">
                  {s.cols.map((h, i) => (
                    <th key={h} className={cx('px-3 py-1.5 text-[10px] font-black', i === 0 ? 'text-left' : 'text-right')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.filas.map((f, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    {f.map((x, j) => (
                      <td key={j} className={cx('px-3 py-1.5', j === 0 ? 'font-semibold text-slate-700' : 'text-right font-black')}>
                        {x === 'NO COINCIDE' || x === 'FUERA DE TOLERANCIA' ? (
                          <span className="text-red-600 inline-flex items-center gap-1">
                            <CircleX size={12} /> {x}
                          </span>
                        ) : (
                          x
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <Firmas color={c.primario} />
    </div>
  );
}

export function filasCSV(empresa, cedula) {
  const d = datosCedula(empresa, cedula.tipo, cedula.mes);
  const out = [[empresa.nombre], [`RFC ${empresa.rfc}`], [d.titulo], []];
  for (const s of d.secciones) out.push([s.titulo], s.cols, ...s.filas, []);
  return out;
}
