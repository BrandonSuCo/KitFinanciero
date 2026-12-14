import { useMemo, useState } from 'react';
import { CircleCheck, Info, ListTree, Search } from 'lucide-react';
import { Badge, Card, ClaveDigital, PageHeader, Tabs, TextInput, cx } from '../components/ui';
import { CATALOGO_BASE, NIVELES, RUBRO_ESTILO, clave16, nivelClave, naturalezaClave, validarEstructuraCatalogo } from '../data/catalogo';
import { descripcionClave } from '../lib/contabilidad';

function EstructuraDigital() {
  const ejemplos = [
    ['N1 · RUBRO', '1000000000000000', '4 DÍGITOS + 12 CEROS'],
    ['N2 · GRUPO', '1000110000000000', '+4 DÍGITOS + 8 CEROS'],
    ['N3 · CUENTA', '1000110011020000', '+4 DÍGITOS + 4 CEROS'],
    ['N4 · SUBCUENTA', '1000110011020001', '16 DÍGITOS'],
  ];
  return (
    <div className="bg-slate-900 rounded-xl p-5 text-white">
      <p className="text-[10px] font-black text-blue-300 tracking-[0.25em] mb-3">ESTRUCTURA DIGITAL DE LA CLAVE (16 DÍGITOS)</p>
      <div className="space-y-2.5">
        {ejemplos.map(([n, c, d]) => (
          <div key={n} className="flex flex-wrap items-center gap-3">
            <span className="w-32 text-[11px] font-black">{n}</span>
            <ClaveDigital clave={c} />
            <span className="text-[10px] font-bold text-slate-400">{d}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Catalogo({ empresa }) {
  const [tab, setTab] = useState('general');
  const [q, setQ] = useState('');
  const v = validarEstructuraCatalogo();

  const filas = useMemo(() => {
    let base;
    if (tab === 'general') {
      base = CATALOGO_BASE.map((c) => ({ clave: clave16(c.codigo), codigo: c.codigo, nombre: c.nombre, nivel: c.nivel, nat: c.naturaleza, nota: c.nota }));
    } else {
      const extra = empresa.subcuentas.map((s) => ({ clave: s.clave, codigo: s.clave.slice(8, 12) + '-' + s.clave.slice(12), nombre: descripcionClave(empresa, s.clave), nivel: 4, nat: naturalezaClave(s.clave) }));
      base = [
        ...CATALOGO_BASE.map((c) => ({ clave: clave16(c.codigo), codigo: c.codigo, nombre: descripcionClave(empresa, clave16(c.codigo)), nivel: c.nivel, nat: c.naturaleza, nota: c.nota })),
        ...extra,
      ].sort((a, b) => a.clave.localeCompare(b.clave));
    }
    const t = q.trim();
    return t ? base.filter((f) => f.nombre.includes(t) || f.clave.includes(t.replace(/-/g, '')) || f.codigo.includes(t)) : base;
  }, [tab, q, empresa]);

  const checks = [
    ['4 NIVELES DE 4 DÍGITOS (16)', v.formato],
    ['RUBROS DEL 1 AL 9 EN ORDEN', v.orden],
    ['JERARQUÍA COMPLETA (N1 → N3)', v.jerarquia],
    ['CLAVES ÚNICAS (SIN DUPLICADOS)', v.unicas],
  ];

  return (
    <div className="space-y-6">
      <PageHeader titulo="CATÁLOGO PRECARGADO" subtitulo="PRE-MÓDULO · CATÁLOGO GENERAL DE CUENTAS DIGITAL PREDEFINIDO (VISTA DE REFERENCIA)" icon={ListTree} />

      <div className="grid lg:grid-cols-2 gap-6">
        <EstructuraDigital />
        <Card title="VALIDACIÓN DE ESTRUCTURA" icon={CircleCheck} subtitle={`${v.total} CUENTAS EN EL CATÁLOGO GENERAL`}>
          <ul className="space-y-2">
            {checks.map(([l, ok]) => (
              <li key={l} className="flex items-center justify-between text-xs font-black">
                <span className="text-slate-700">{l}</span>
                <Badge className={ok ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-red-50 text-red-700 border-red-200'} icon={CircleCheck}>
                  {ok ? 'CUMPLE' : 'NO CUMPLE'}
                </Badge>
              </li>
            ))}
          </ul>
          {v.correcciones.length > 0 && (
            <div className="mt-4 rounded-lg bg-amber-50 border border-amber-200 p-3 text-[11px] font-semibold text-amber-900">
              <p className="font-black flex items-center gap-1.5 mb-1">
                <Info size={14} /> CORRECCIONES AL CATÁLOGO DE LA IMAGEN
              </p>
              {v.correcciones.map((c) => (
                <p key={c.codigo}>
                  {c.codigo} {c.nombre}: {c.nota}
                </p>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="bg-white shadow-sm border border-slate-200 rounded-xl overflow-hidden">
        <Tabs
          tabs={[
            { id: 'general', label: 'CATÁLOGO GENERAL PRECARGADO' },
            { id: 'empresa', label: `CATÁLOGO DE LA EMPRESA (CON SUBCUENTAS N4: ${empresa.subcuentas.length})` },
          ]}
          activo={tab}
          onChange={setTab}
        />
        <div className="p-3 border-b border-slate-100 flex items-center gap-2">
          <Search size={16} className="text-slate-400" />
          <TextInput value={q} onChange={setQ} placeholder="BUSCAR POR CÓDIGO, CLAVE O NOMBRE..." className="max-w-sm py-1.5" />
          <span className="text-[10px] font-black text-slate-400 ml-auto">{filas.length} REGISTROS</span>
        </div>
        <div className="overflow-auto max-h-[620px] scroll-fino">
          <table className="w-full text-xs">
            <thead className="text-[10px] font-black text-slate-700 bg-slate-100 border-b border-slate-300 sticky top-0 z-10">
              <tr>
                <th className="px-4 py-3 text-left w-28">CÓDIGO</th>
                <th className="px-4 py-3 text-left">CLAVE DIGITAL (16 DÍGITOS)</th>
                <th className="px-4 py-3 text-left">NOMBRE DE LA CUENTA</th>
                <th className="px-4 py-3 text-center">NIVEL</th>
                <th className="px-4 py-3 text-center">NATURALEZA</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const est = RUBRO_ESTILO[f.clave[0]];
                const rubro = f.nivel === 1;
                const grupo = f.nivel === 2;
                return (
                  <tr
                    key={f.clave}
                    style={rubro || grupo ? { background: est.bg, color: est.text } : undefined}
                    className={cx('border-b border-slate-200/60', rubro && 'border-y-2', f.nivel >= 3 && 'hover:bg-slate-50')}
                  >
                    <td className={cx('px-4 py-2 font-mono', rubro || grupo ? 'font-black' : 'font-semibold text-slate-600')}>{f.codigo}</td>
                    <td className="px-4 py-2">
                      <ClaveDigital clave={f.clave} compacta />
                    </td>
                    <td className={cx('px-4 py-2', rubro ? 'font-black text-sm' : grupo ? 'font-black' : f.nivel === 4 ? 'pl-10 font-semibold text-violet-800' : 'pl-7 font-semibold text-slate-700')}>
                      {f.nombre}
                      {f.nota && <span className="ml-2 text-[9px] font-black text-amber-700 bg-amber-100 rounded px-1.5 py-0.5">CORREGIDA</span>}
                    </td>
                    <td className="px-4 py-2 text-center">
                      <span className="text-[10px] font-black">
                        {NIVELES[nivelClave(f.clave)].corto} · {NIVELES[nivelClave(f.clave)].nombre}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-center text-[10px] font-black">{f.nat === 'D' ? 'DEUDORA' : 'ACREEDORA'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
