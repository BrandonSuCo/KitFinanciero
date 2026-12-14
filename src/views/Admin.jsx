import { useState } from 'react';
import { ArrowLeft, Building2, CircleCheck, FileSpreadsheet, History, RotateCcw, Save, Settings, ShieldCheck, Users, X } from 'lucide-react';
import { useStore } from '../store';
import { Button, Card, Field, Modal, PageHeader, RolBadge, Tabs, TextInput, cx } from '../components/ui';
import { PERMISOS, PLANTILLAS, ROLES, USUARIOS, usuarioPorId } from '../data/seed';
import { fechaHora, money } from '../lib/format';

export default function Admin({ onVolver }) {
  const { state, ejecutar, reiniciar, toast } = useStore();
  const [tab, setTab] = useState('usuarios');
  const [tol, setTol] = useState(String(state.parametros.tolerancia));
  const [reset, setReset] = useState(false);
  const roles = Object.keys(ROLES);

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 rounded-lg p-1.5">
              <Building2 size={18} />
            </div>
            <p className="font-black tracking-widest text-sm">KIT FINANCIERO 2026 · ADMINISTRACIÓN</p>
          </div>
          <Button variant="dark" size="sm" icon={ArrowLeft} onClick={onVolver}>
            VOLVER A EMPRESAS
          </Button>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-4 lg:px-8 py-8 space-y-6">
        <PageHeader titulo="ADMINISTRACIÓN DEL SISTEMA" subtitulo="USUARIOS (UN PERFIL POR ROL), PERMISOS, PARÁMETROS Y BITÁCORA" icon={Settings} />
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <Tabs
            tabs={[
              { id: 'usuarios', label: 'USUARIOS Y PERMISOS', icon: Users },
              { id: 'parametros', label: 'PARÁMETROS Y PLANTILLAS', icon: Settings },
              { id: 'bitacora', label: 'BITÁCORA GENERAL', icon: History },
            ]}
            activo={tab}
            onChange={setTab}
          />
          <div className="p-5">
            {tab === 'usuarios' && (
              <div className="space-y-6">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-[10px] font-black text-slate-700">
                      <tr>
                        <th className="px-3 py-2 text-left">ROL</th>
                        <th className="px-3 py-2 text-left">USUARIO</th>
                        <th className="px-3 py-2 text-left">NOMBRE</th>
                        <th className="px-3 py-2 text-left">PUESTO</th>
                        <th className="px-3 py-2 text-left">ALCANCE</th>
                      </tr>
                    </thead>
                    <tbody>
                      {USUARIOS.map((u) => (
                        <tr key={u.id} className="border-b border-slate-100">
                          <td className="px-3 py-2">
                            <RolBadge rol={u.rol} />
                          </td>
                          <td className="px-3 py-2 font-mono font-black">{u.usuario}</td>
                          <td className="px-3 py-2 font-black">{u.nombre}</td>
                          <td className="px-3 py-2 font-semibold text-slate-600">{u.puesto}</td>
                          <td className="px-3 py-2 text-[10px] font-semibold text-slate-500">{ROLES[u.rol].desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Card title="MATRIZ DE PERMISOS POR ROL" icon={ShieldCheck} bodyClass="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px]">
                      <thead className="bg-slate-100 text-[10px] font-black">
                        <tr>
                          <th className="px-3 py-2 text-left">ACCIÓN</th>
                          {roles.map((r) => (
                            <th key={r} className="px-3 py-2 text-center">
                              {ROLES[r].corto}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {PERMISOS.map((p) => (
                          <tr key={p.key} className="border-b border-slate-50">
                            <td className="px-3 py-2 font-bold text-slate-700">{p.label}</td>
                            {roles.map((r) => (
                              <td key={r} className="px-3 py-2 text-center">
                                {p.roles.includes(r) ? <CircleCheck size={16} className="mx-auto text-emerald-600" /> : <X size={14} className="mx-auto text-slate-300" />}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Card>
              </div>
            )}

            {tab === 'parametros' && (
              <div className="grid lg:grid-cols-2 gap-6">
                <Card title="TOLERANCIA DE CIERRE" icon={ShieldCheck} subtitle="SE APLICA EN LOS MÓDULOS 1 Y 4">
                  <form
                    className="flex items-end gap-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const v = Math.max(0, Number(tol) || 0);
                      ejecutar((s) => ({ ...s, parametros: { ...s.parametros, tolerancia: v } }), { accion: 'TOLERANCIA ACTUALIZADA', detalle: money(v) });
                      toast(`TOLERANCIA ACTUALIZADA A ${money(v)}.`);
                    }}
                  >
                    <Field label="DIFERENCIA MÁXIMA PERMITIDA (MXN)" className="flex-1">
                      <TextInput type="number" step="0.01" min="0" value={tol} onChange={setTol} />
                    </Field>
                    <Button type="submit" icon={Save}>
                      GUARDAR
                    </Button>
                  </form>
                  <p className="text-[10px] font-semibold text-slate-500 mt-3">VALOR ACTUAL: {money(state.parametros.tolerancia)} (CORRECCIÓN: ANTES ERA 1 %).</p>
                </Card>
                <Card title="PLANTILLAS EXCEL POR TIPO DE SOCIEDAD" icon={FileSpreadsheet} subtitle="RESPONSABLE DE MANTENIMIENTO ANTE REFORMAS FISCALES: SA">
                  <ul className="space-y-1.5">
                    {Object.entries(PLANTILLAS).map(([k, v]) => (
                      <li key={k} className="flex justify-between gap-3 text-[11px] border-b border-slate-50 pb-1.5">
                        <span className="font-black text-slate-700">{k}</span>
                        <span className="font-semibold text-slate-500 text-right">{v}</span>
                      </li>
                    ))}
                  </ul>
                </Card>
                <Card title="FORMATOS DE SUPERVISOR / GERENTE (M3 · OPCIÓN 3)" icon={FileSpreadsheet} className="lg:col-span-2">
                  <ul className="grid md:grid-cols-2 gap-2">
                    {state.formatosSupervisor.map((f) => (
                      <li key={f.id} className="rounded-lg border border-slate-200 p-3 text-[11px]">
                        <p className="font-black text-slate-800">{f.nombre}</p>
                        <p className="font-semibold text-slate-500">
                          COLOR {f.color} · DETALLE {f.detalle} · CREÓ {usuarioPorId(f.creadoPor)?.nombre}
                        </p>
                      </li>
                    ))}
                  </ul>
                </Card>
                <Card title="DATOS DE DEMOSTRACIÓN" icon={RotateCcw} className="lg:col-span-2">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-semibold text-slate-600">
                      EL SISTEMA NO USA BASE DE DATOS: EL AVANCE SE GUARDA EN ESTE NAVEGADOR. REINICIE PARA VOLVER AL ESCENARIO INICIAL DE LAS 4 EMPRESAS.
                    </p>
                    <Button variant="danger" icon={RotateCcw} onClick={() => setReset(true)}>
                      REINICIAR DEMOSTRACIÓN
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {tab === 'bitacora' && (
              <div className="overflow-x-auto max-h-[560px] scroll-fino">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-100 text-[10px] font-black sticky top-0">
                    <tr>
                      <th className="px-3 py-2 text-left">FECHA</th>
                      <th className="px-3 py-2 text-left">USUARIO</th>
                      <th className="px-3 py-2 text-left">EMPRESA</th>
                      <th className="px-3 py-2 text-left">ACCIÓN</th>
                      <th className="px-3 py-2 text-left">DETALLE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.bitacora.map((b) => {
                      const u = usuarioPorId(b.usuarioId);
                      const e = state.empresas.find((x) => x.id === b.empresaId);
                      return (
                        <tr key={b.id} className="border-b border-slate-50">
                          <td className="px-3 py-1.5 font-semibold text-slate-500 whitespace-nowrap">{fechaHora(b.fecha)}</td>
                          <td className="px-3 py-1.5 whitespace-nowrap">{u ? <RolBadge rol={u.rol} /> : '—'}</td>
                          <td className="px-3 py-1.5 font-bold text-slate-700">{e?.nombre ?? '—'}</td>
                          <td className="px-3 py-1.5 font-black text-slate-800">{b.accion}</td>
                          <td className={cx('px-3 py-1.5 font-semibold text-slate-500')}>{b.detalle}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>

      <Modal
        open={reset}
        onClose={() => setReset(false)}
        title="REINICIAR DEMOSTRACIÓN"
        icon={RotateCcw}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReset(false)}>
              CANCELAR
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                reiniciar();
                setReset(false);
                setTol('5');
                toast('DATOS DE DEMOSTRACIÓN RESTABLECIDOS.');
              }}
            >
              REINICIAR
            </Button>
          </>
        }
      >
        <p className="text-sm font-semibold text-slate-600">SE PERDERÁ TODO EL AVANCE CAPTURADO EN ESTE NAVEGADOR.</p>
      </Modal>
    </div>
  );
}
