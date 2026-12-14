import { useMemo, useState } from 'react';
import { ArrowRight, Bell, Building2, CircleCheck, Info, LogOut, Pencil, Plus, Save, Settings, Users } from 'lucide-react';
import { useStore } from '../store';
import { Badge, Button, Card, EstadoBadge, Field, Modal, RolBadge, Select, Stat, TextInput, Vacio, cx } from '../components/ui';
import { ANIO, TIPOS_SOCIEDAD, firmas, nuevaEmpresa, puede } from '../data/seed';
import { MESES } from '../lib/format';
import { avance, pasos, pendientes, periodoEmpresa } from '../lib/flujo';
import { iniciales } from '../components/EmpresaLayout';

const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

export function validarRfc(rfc, tipo) {
  if (!RFC_RE.test(rfc)) return 'FORMATO DE RFC INVÁLIDO';
  if (tipo === 'PERSONA FÍSICA' && rfc.length !== 13) return 'PERSONA FÍSICA REQUIERE RFC DE 13 POSICIONES';
  if (tipo !== 'PERSONA FÍSICA' && rfc.length !== 12) return 'PERSONA MORAL REQUIERE RFC DE 12 POSICIONES';
  return null;
}

export function EmpresaForm({ open, onClose, empresa }) {
  const { ejecutar, actualizarEmpresa, toast } = useStore();
  const editar = !!empresa;
  const [f, setF] = useState(
    () =>
      empresa ?? {
        nombre: '',
        rfc: '',
        tipoSociedad: 'S.A. DE C.V.',
        inpc: '',
        coeficienteUtilidad: '',
        tieneTrabajadores: true,
        clienteAcceso: false,
        mes: 9,
      },
  );
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const errRfc = f.rfc ? validarRfc(f.rfc, f.tipoSociedad) : null;
  const fs = firmas();

  const guardar = (e) => {
    e.preventDefault();
    if (errRfc) return;
    if (editar) {
      const { nombre, rfc, tipoSociedad, inpc, coeficienteUtilidad, tieneTrabajadores, clienteAcceso } = f;
      actualizarEmpresa(empresa.id, (x) => ({ ...x, nombre, rfc, tipoSociedad, inpc, coeficienteUtilidad, tieneTrabajadores, clienteAcceso }), { accion: 'EMPRESA EDITADA', detalle: nombre });
      toast('EMPRESA ACTUALIZADA.');
    } else {
      const nueva = nuevaEmpresa(f);
      ejecutar((s) => ({ ...s, empresas: [...s.empresas, nueva] }), { empresaId: nueva.id, accion: 'EMPRESA DADA DE ALTA', detalle: `${nueva.nombre} · ${MESES[f.mes]} ${ANIO}` });
      toast('EMPRESA REGISTRADA. ELABORÓ / REVISÓ SE ASIGNARON DESDE LA BD DE USUARIOS.');
    }
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editar ? 'EDITAR EMPRESA' : 'NUEVA EMPRESA'}
      icon={editar ? Pencil : Plus}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button form="form-empresa" type="submit" icon={Save} disabled={!!errRfc}>
            GUARDAR EMPRESA
          </Button>
        </>
      }
    >
      <form id="form-empresa" onSubmit={guardar} className="grid md:grid-cols-2 gap-4">
        <Field label="RAZÓN SOCIAL" className="md:col-span-2">
          <TextInput required value={f.nombre} onChange={set('nombre')} placeholder="EJ. EMPRESA S.A. DE C.V." />
        </Field>
        <Field label="RFC" hint={errRfc ?? 'PERSONA MORAL: 12 POSICIONES · PERSONA FÍSICA: 13'}>
          <TextInput required mono value={f.rfc} onChange={(v) => set('rfc')(v.replace(/\s/g, ''))} maxLength={13} placeholder="AAA010101AA1" className={errRfc ? 'border-red-400' : ''} />
        </Field>
        <Field label="TIPO DE SOCIEDAD">
          <Select value={f.tipoSociedad} onChange={set('tipoSociedad')}>
            {TIPOS_SOCIEDAD.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </Select>
        </Field>
        <Field label="INPC APLICABLE" hint="SI SE DEJA VACÍO, SE SOLICITARÁ EN EL MÓDULO 2">
          <TextInput type="number" step="0.0001" value={f.inpc} onChange={set('inpc')} placeholder="EJ. 140.4050" />
        </Field>
        <Field label="COEFICIENTE DE UTILIDAD" hint="SI SE DEJA VACÍO, SE SOLICITARÁ EN EL MÓDULO 2">
          <TextInput type="number" step="0.0001" value={f.coeficienteUtilidad} onChange={set('coeficienteUtilidad')} placeholder="EJ. 0.1850" />
        </Field>
        {!editar && (
          <Field label="PERIODO INICIAL DE CÁLCULO">
            <Select value={f.mes} onChange={(v) => set('mes')(Number(v))}>
              {MESES.map((m, i) => (
                <option key={m} value={i}>
                  {m} {ANIO}
                </option>
              ))}
            </Select>
          </Field>
        )}
        <div className="flex flex-col justify-center gap-2.5 md:pt-4">
          <label className="flex items-center gap-2 cursor-pointer text-xs font-black text-slate-700">
            <input type="checkbox" checked={f.tieneTrabajadores} onChange={(e) => set('tieneTrabajadores')(e.target.checked)} className="h-4 w-4 accent-blue-900" />
            ¿TIENE TRABAJADORES? (SOLICITA SUA EN M2)
          </label>
          <label className="flex items-center gap-2 cursor-pointer text-xs font-black text-slate-700">
            <input type="checkbox" checked={f.clienteAcceso} onChange={(e) => set('clienteAcceso')(e.target.checked)} className="h-4 w-4 accent-blue-900" />
            DAR ACCESO AL USUARIO CLIENTE
          </label>
        </div>
        <div className="md:col-span-2 rounded-xl border border-blue-100 bg-blue-50 p-4 text-xs font-semibold text-blue-900">
          <p className="font-black flex items-center gap-2 mb-2">
            <Info size={15} /> ELABORÓ / REVISÓ / AUTORIZÓ SE ASIGNAN AUTOMÁTICAMENTE DESDE LA BASE DE DATOS DE USUARIOS
          </p>
          <div className="grid sm:grid-cols-3 gap-2">
            <span>ELABORÓ: {fs.elaboro.nombre}</span>
            <span>REVISÓ: {fs.reviso.nombre}</span>
            <span>AUTORIZÓ: {fs.autorizo.nombre}</span>
          </div>
        </div>
      </form>
    </Modal>
  );
}

const TONOS = {
  rojo: 'border-l-red-500 bg-red-50/50',
  ambar: 'border-l-amber-500 bg-amber-50/50',
  verde: 'border-l-emerald-500 bg-emerald-50/50',
  azul: 'border-l-blue-600 bg-white',
};

export default function Inicio({ onAbrir, onAdmin }) {
  const { state, usuario, setUsuario } = useStore();
  const [modal, setModal] = useState(null);
  const lista = useMemo(() => pendientes(state.empresas, usuario.rol), [state.empresas, usuario.rol]);
  const cuenta = (est) => state.empresas.filter((e) => e.proceso.estado === est).length;

  return (
    <div className="min-h-screen bg-slate-100">
      <header className="bg-slate-900 text-white">
        <div className="max-w-7xl mx-auto px-4 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <div className="bg-blue-600 rounded-lg p-1.5">
              <Building2 size={18} />
            </div>
            <p className="font-black tracking-widest text-sm">KIT FINANCIERO 2026</p>
          </div>
          <div className="flex items-center gap-3">
            {usuario.rol === 'SA' && (
              <Button variant="dark" size="sm" icon={Settings} onClick={onAdmin}>
                ADMINISTRACIÓN
              </Button>
            )}
            <div className="hidden sm:flex items-center gap-2">
              <div className="h-8 w-8 rounded-full bg-blue-700 flex items-center justify-center font-black text-xs">{iniciales(usuario.nombre)}</div>
              <div>
                <p className="text-[11px] font-black leading-tight">{usuario.nombre}</p>
                <p className="text-[9px] font-bold text-slate-400">{usuario.puesto}</p>
              </div>
            </div>
            <button onClick={() => setUsuario(null)} className="text-slate-400 hover:text-red-300 flex items-center gap-1 text-[10px] font-black">
              <LogOut size={16} /> SALIR
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 lg:px-8 py-8 space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-black text-slate-400 tracking-widest">BIENVENIDO(A)</p>
            <h1 className="text-3xl font-black text-slate-800">{usuario.nombre}</h1>
            <div className="mt-2 flex items-center gap-2">
              <RolBadge rol={usuario.rol} />
              <span className="text-[11px] font-semibold text-slate-500">SELECCIONE UNA EMPRESA PARA INICIAR O CONTINUAR EL PROCESO.</span>
            </div>
          </div>
          {puede(usuario.rol, 'gestionarEmpresas') && (
            <Button icon={Plus} onClick={() => setModal({ tipo: 'alta' })}>
              AGREGAR EMPRESA
            </Button>
          )}
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Stat label="EN CAPTURA" value={cuenta('CAPTURA')} icon={Pencil} tono="slate" />
          <Stat label="EN REVISIÓN" value={cuenta('EN_REVISION')} icon={Bell} tono="amber" />
          <Stat label="APROBADAS" value={cuenta('APROBADO')} icon={CircleCheck} tono="green" />
          <Stat label="PUBLICADAS" value={cuenta('PUBLICADO')} icon={Users} tono="blue" />
        </div>

        <Card title={`MIS PENDIENTES (${lista.length})`} icon={Bell} subtitle="TAREAS QUE CORRESPONDEN A SU ROL EN EL FLUJO OPERATIVO" bodyClass="p-0">
          {lista.length === 0 ? (
            <Vacio icon={CircleCheck} titulo="SIN PENDIENTES">
              NO HAY TAREAS ASIGNADAS A SU ROL EN ESTE MOMENTO.
            </Vacio>
          ) : (
            <ul className="divide-y divide-slate-100">
              {lista.map((t, i) => (
                <li key={i} className={cx('flex flex-wrap items-center gap-4 px-5 py-3.5 border-l-4', TONOS[t.tono])}>
                  <div className="flex-1 min-w-[220px]">
                    <p className="text-xs font-black text-slate-800">{t.titulo}</p>
                    <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      {t.empresa.nombre} · {t.detalle}
                    </p>
                  </div>
                  <EstadoBadge estado={t.empresa.proceso.estado} />
                  <Button size="sm" onClick={() => onAbrir(t.empresa.id, t.vista)}>
                    IR <ArrowRight size={14} />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div>
          <h2 className="text-lg font-black text-slate-800 mb-4">CATÁLOGO DE EMPRESAS</h2>
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-5">
            {state.empresas.map((e) => {
              const ps = pasos(e);
              return (
                <div key={e.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition flex flex-col">
                  <div className="p-5 flex-1">
                    <div className="flex justify-between items-start gap-3">
                      <div className="bg-blue-50 text-blue-900 p-2.5 rounded-lg">
                        <Building2 size={22} />
                      </div>
                      <EstadoBadge estado={e.proceso.estado} />
                    </div>
                    <h3 className="font-black text-slate-800 mt-3 leading-tight">{e.nombre}</h3>
                    <p className="text-xs font-mono text-slate-500 mt-1">{e.rfc}</p>
                    <dl className="mt-4 space-y-1.5 text-[11px]">
                      <div className="flex justify-between">
                        <dt className="font-bold text-slate-400">SOCIEDAD</dt>
                        <dd className="font-black text-slate-700">{e.tipoSociedad}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="font-bold text-slate-400">PERIODO EN PROCESO</dt>
                        <dd className="font-black text-slate-700">{periodoEmpresa(e)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="font-bold text-slate-400">ACCESO CLIENTE</dt>
                        <dd className="font-black text-slate-700">{e.clienteAcceso ? 'SÍ' : 'NO'}</dd>
                      </div>
                    </dl>
                    <div className="mt-4">
                      <div className="flex justify-between text-[10px] font-black text-slate-400 mb-1">
                        <span>AVANCE DEL FLUJO</span>
                        <span>{avance(e)} %</span>
                      </div>
                      <div className="flex gap-1">
                        {ps.map((p) => (
                          <span
                            key={p.label}
                            title={`${p.label}: ${p.estado.toUpperCase()}`}
                            className={cx('h-1.5 flex-1 rounded-full', p.estado === 'hecho' ? 'bg-emerald-500' : p.estado === 'actual' ? 'bg-blue-600' : 'bg-slate-200')}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="bg-slate-50 p-3 border-t border-slate-100 flex gap-2 rounded-b-2xl">
                    <Button className="flex-1" onClick={() => onAbrir(e.id)}>
                      ENTRAR <ArrowRight size={14} />
                    </Button>
                    {puede(usuario.rol, 'gestionarEmpresas') && <Button variant="secondary" icon={Pencil} onClick={() => setModal({ tipo: 'editar', empresa: e })} title="EDITAR" />}
                  </div>
                </div>
              );
            })}
          </div>
          {state.empresas.length === 0 && <Badge className="bg-slate-100">SIN EMPRESAS</Badge>}
        </div>
      </main>

      {modal && <EmpresaForm open onClose={() => setModal(null)} empresa={modal.empresa} key={modal.empresa?.id ?? 'nueva'} />}
    </div>
  );
}
