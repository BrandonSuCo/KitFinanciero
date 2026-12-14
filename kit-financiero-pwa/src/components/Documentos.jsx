import { CircleCheck, CircleX } from 'lucide-react';
import { COLORES_FORMATO } from '../lib/catalogo';
import { contable, fecha, money, pct } from '../lib/format';
import { cx } from './ui';

export function Firmas({ firmas, color }) {
  return (
    <div className="grid grid-cols-3 gap-6 mt-10 pt-2">
      {[
        ['ELABORÓ', firmas?.elaboro],
        ['REVISÓ', firmas?.reviso],
        ['AUTORIZÓ', firmas?.autorizo],
      ].map(([l, u]) => (
        <div key={l} className="text-center">
          <div className="border-t-2 mx-4 pt-1.5" style={{ borderColor: color }} />
          <p className="text-xs font-bold text-slate-800">{u?.nombre ?? 'SIN ASIGNAR'}</p>
          <p className="text-xs font-normal text-slate-500">
            {l} {u?.puesto ? `· ${u.puesto}` : ''}
          </p>
        </div>
      ))}
    </div>
  );
}

/** Estado financiero tal como lo genera la API (contenido: titulo, periodoTexto, columnas, rows, formato). */
export function EstadoFinanciero({ empresa, contenido, firmas }) {
  const formato = contenido.formato ?? {};
  const c = COLORES_FORMATO[formato.color] ?? COLORES_FORMATO.AZUL;
  const heads = contenido.columnas;
  return (
    <div className="print-area bg-white border border-slate-200 rounded-xl shadow-sm p-6 lg:p-8">
      <div className="text-center pb-4 mb-4 border-b-4" style={{ borderColor: c.primario }}>
        <p className="text-lg font-bold" style={{ color: c.primario }}>
          {empresa.nombre}
        </p>
        <p className="text-xs font-mono font-normal text-slate-500">RFC {empresa.rfc}</p>
        <p className="text-sm font-bold text-slate-800 mt-2">{contenido.titulo}</p>
        <p className="text-xs font-normal text-slate-600">{contenido.periodoTexto}</p>
        <p className="text-xs font-normal text-slate-400 mt-0.5">{formato.leyenda}</p>
      </div>
      <div className="overflow-x-auto scroll-fino">
        <table className="w-full text-xs tabular">
          <thead>
            <tr style={{ background: c.primario }} className="text-white">
              <th className="px-3 py-2 text-left text-xs font-bold">CONCEPTO</th>
              {heads.map((h) => (
                <th key={h} className="px-3 py-2 text-right text-xs font-bold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {contenido.rows.map((r, i) => {
              if (r.tipo === 'espacio')
                return (
                  <tr key={i}>
                    <td colSpan={heads.length + 1} className="py-1.5" />
                  </tr>
                );
              if (r.tipo === 'titulo' || r.tipo === 'grupo')
                return (
                  <tr key={i}>
                    <td colSpan={heads.length + 1} className={cx('px-3 font-bold', r.tipo === 'titulo' ? 'pt-3 pb-1 text-xs' : 'pt-2 pb-0.5 pl-5 text-xs text-slate-700')} style={r.tipo === 'titulo' ? { color: c.primario } : undefined}>
                      {r.label}
                    </td>
                  </tr>
                );
              const total = r.tipo === 'total' || r.tipo === 'gran-total';
              return (
                <tr key={i} style={r.tipo === 'gran-total' ? { background: c.suave } : undefined} className={cx(total ? 'font-bold border-t border-slate-300' : 'border-b border-slate-50', r.tipo === 'gran-total' && 'border-t-2 border-b-2')}>
                  <td className={cx('px-3 py-1', r.tipo === 'subcuenta' ? 'pl-12 font-normal text-slate-500' : r.tipo === 'cuenta' ? 'pl-8 font-medium text-slate-700' : 'pl-5')}>{r.label}</td>
                  {r.valores.map((v, j) => (
                    <td key={j} className={cx('px-3 py-1 text-right whitespace-nowrap', contenido.columnaVariacion === j && 'text-slate-500 italic')}>
                      {contable(v)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {formato.firmas !== false && <Firmas firmas={firmas} color={c.primario} />}
    </div>
  );
}

/** Cédula (contenido generado por la API al publicar). */
export function DocumentoCedula({ empresa, contenido, firmas, color = 'AZUL', autorizadoPor, autorizadoEn, borrador }) {
  const c = COLORES_FORMATO[color] ?? COLORES_FORMATO.AZUL;
  const k = contenido.kpis;
  return (
    <div className="print-area bg-white">
      <div className="text-center pb-4 mb-4 border-b-4" style={{ borderColor: c.primario }}>
        <p className="text-lg font-bold" style={{ color: c.primario }}>
          {empresa.nombre}
        </p>
        <p className="text-xs font-mono font-normal text-slate-500">RFC {empresa.rfc}</p>
        <p className="text-sm font-bold text-slate-800 mt-2">{contenido.titulo}</p>
        {borrador ? (
          <p className="text-xs font-bold text-amber-700 mt-1">VISTA PREVIA · PENDIENTE DE AUTORIZACIÓN DEL SOCIO / SA</p>
        ) : (
          <p className="text-xs font-bold text-emerald-700 mt-1 inline-flex items-center gap-1">
            <CircleCheck size={12} /> CÉDULA AUTORIZADA POR {autorizadoPor} · {fecha(autorizadoEn)}
          </p>
        )}
      </div>
      {k && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
          {[
            ['VENTAS DEL MES', money(k.ventasMes)],
            ['UTILIDAD ACUMULADA', money(k.utilidadAcum)],
            ['MARGEN', pct(k.margen)],
            ['LIQUIDEZ', Number(k.liquidez).toFixed(2)],
          ].map(([l, v]) => (
            <div key={l} className="rounded-lg border p-3" style={{ borderColor: c.primario + '40', background: c.suave }}>
              <p className="text-xs font-semibold text-slate-500 tracking-wide">{l}</p>
              <p className="text-base font-bold tabular" style={{ color: c.primario }}>
                {v}
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="space-y-5">
        {contenido.secciones.map((s) => (
          <div key={s.titulo}>
            <p className="text-xs font-bold mb-1.5" style={{ color: c.primario }}>
              {s.titulo}
            </p>
            <table className="w-full text-xs tabular">
              <thead>
                <tr className="bg-slate-100">
                  {s.cols.map((h, i) => (
                    <th key={h} className={cx('px-3 py-1.5 text-xs font-bold', i === 0 ? 'text-left' : 'text-right')}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {s.filas.map((f, i) => (
                  <tr key={i} className="border-b border-slate-100">
                    {f.map((x, j) => (
                      <td key={j} className={cx('px-3 py-1.5', j === 0 ? 'font-medium text-slate-700' : 'text-right font-bold')}>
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
      <Firmas firmas={firmas} color={c.primario} />
    </div>
  );
}
