import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Bell, Building2, CircleCheck, Info, Pencil, Plus, Save, Search, UserCog } from 'lucide-react';
import { useAuth } from '../auth';
import { api } from '../api/cliente';
import { useAccion, useAsignaciones, useEmpresas, usePendientes, useTiposSociedad, useUsuarios } from '../api/hooks';
import { Button, Card, Cargando, ErrorCarga, EstadoBadge, Field, Modal, RolBadge, Select, TextInput, Vacio, cx } from '../components/ui';
import { Navbar } from '../components/Navbar';
import { ESTADOS } from '../lib/catalogo';
import { MESES } from '../lib/format';

// ------------------------------------------------------------ validaciones

const RFC_RE = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;

export function validarRfc(rfc, tipo) {
  if (!rfc) return 'CAPTURE EL RFC';
  if (!RFC_RE.test(rfc)) return 'FORMATO DE RFC INVÁLIDO (EJ. AAA010101AA1)';
  if (tipo && rfc.length !== tipo.longitudRfc) return `${tipo.persona === 'FISICA' ? 'PERSONA FÍSICA' : 'PERSONA MORAL'}: EL RFC DEBE TENER ${tipo.longitudRfc} POSICIONES`;
  return null;
}

function validarEmpresa(f, tipo, esAlta) {
  const errores = {};
  if (f.razonSocial.trim().length < 3) errores.razonSocial = 'CAPTURE LA RAZÓN SOCIAL';
  const rfc = validarRfc(f.rfc, tipo);
  if (rfc) errores.rfc = rfc;
  if (esAlta && !f.asignadoA) errores.asignadoA = 'SELECCIONE AL RESPONSABLE DE LA EMPRESA';
  return errores;
}

// ------------------------------------------------------------ alta / edición

export function EmpresaForm({ empresa, onClose }) {
  const tipos = useTiposSociedad().data ?? [];
  const responsables = (useUsuarios('?tipo=INTERNO&activo=true').data ?? []).filter((u) => u.permisos.includes('capturar'));
  const { ejecutar, ocupado } = useAccion();
  const editar = !!empresa;
  const hoy = new Date();
  const [f, setF] = useState(() =>
    editar
      ? { razonSocial: empresa.nombre, rfc: empresa.rfc, tipoSociedadId: empresa.tipoSociedadId, tieneTrabajadores: empresa.tieneTrabajadores, accesoCliente: empresa.accesoCliente }
      : { razonSocial: '', rfc: '', tipoSociedadId: 1, mes: hoy.getMonth() + 1, anio: hoy.getFullYear(), tieneTrabajadores: true, accesoCliente: false, asignadoA: '' },
  );
  const [tocado, setTocado] = useState({});
  const tipo = tipos.find((t) => t.id === Number(f.tipoSociedadId));
  const errores = validarEmpresa(f, tipo, !editar);
  const valido = Object.keys(errores).length === 0;
  const verError = (k) => (tocado[k] || tocado.enviar) && errores[k];

  const handleChange = (campo) => (valor) => setF((x) => ({ ...x, [campo]: valor }));
  const handleBlur = (campo) => () => setTocado((t) => ({ ...t, [campo]: true }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTocado((t) => ({ ...t, enviar: true }));
    if (!valido) return;
    const cuerpo = { razonSocial: f.razonSocial.trim(), rfc: f.rfc, tipoSociedadId: Number(f.tipoSociedadId), tieneTrabajadores: f.tieneTrabajadores, accesoCliente: f.accesoCliente };
    const peticion = editar
      ? () => api(`/empresas/${empresa.id}`, { method: 'PATCH', body: cuerpo })
      : () => api('/empresas', { method: 'POST', body: { ...cuerpo, mes: Number(f.mes), anio: Number(f.anio), asignadoA: Number(f.asignadoA) } });
    try {
      await ejecutar(peticion, { exito: editar ? 'EMPRESA ACTUALIZADA.' : 'EMPRESA REGISTRADA Y ASIGNADA.' });
      onClose();
    } catch {
      /* el aviso de error ya se mostró; el formulario queda abierto para corregir */
    }
  };

  const anios = [hoy.getFullYear() - 1, hoy.getFullYear(), hoy.getFullYear() + 1];

  return (
    <Modal
      open
      onClose={onClose}
      title={editar ? 'EDITAR EMPRESA' : 'AGREGAR EMPRESA'}
      icon={editar ? Pencil : Plus}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button form="form-empresa" type="submit" icon={Save} loading={!!ocupado}>
            {editar ? 'GUARDAR CAMBIOS' : 'AGREGAR EMPRESA'}
          </Button>
        </>
      }
    >
      <form id="form-empresa" onSubmit={handleSubmit} className="grid md:grid-cols-2 gap-4" noValidate>
        <Field label="RAZÓN SOCIAL *" className="md:col-span-2" error={verError('razonSocial')}>
          <TextInput value={f.razonSocial} onChange={handleChange('razonSocial')} onBlur={handleBlur('razonSocial')} placeholder="EJ. EMPRESA S.A. DE C.V." className={verError('razonSocial') ? 'border-red-400' : ''} />
        </Field>
        <Field label="RFC *" error={verError('rfc')} hint={(tipo ? `${tipo.persona === 'FISICA' ? 'PERSONA FÍSICA' : 'PERSONA MORAL'}: ${tipo.longitudRfc} POSICIONES` : '')}>
          <TextInput mono value={f.rfc} onChange={(v) => handleChange('rfc')(v.replace(/\s/g, ''))} onBlur={handleBlur('rfc')} maxLength={13} placeholder="AAA010101AA1" className={verError('rfc') ? 'border-red-400' : ''} />
        </Field>
        <Field label="TIPO DE SOCIEDAD *">
          <Select value={f.tipoSociedadId} onChange={handleChange('tipoSociedadId')}>
            {tipos.map((t) => (
              <option key={t.id} value={t.id}>
                {t.clave}
              </option>
            ))}
          </Select>
        </Field>
        {!editar && (
          <>
            <Field label="PERIODO INICIAL DE CÁLCULO *">
              <div className="flex gap-2">
                <Select value={f.mes} onChange={handleChange('mes')} aria-label="Mes">
                  {MESES.map((m, i) => (
                    <option key={m} value={i + 1}>
                      {m}
                    </option>
                  ))}
                </Select>
                <Select value={f.anio} onChange={handleChange('anio')} className="w-28" aria-label="Año">
                  {anios.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </Select>
              </div>
            </Field>
            <Field label="¿A QUIÉN SE LE VA A ASIGNAR LA EMPRESA? *" error={verError('asignadoA')} hint="RESPONSABLE DE LA CAPTURA (ELABORA)">
              <Select value={f.asignadoA} onChange={handleChange('asignadoA')} onBlur={handleBlur('asignadoA')} className={verError('asignadoA') ? 'border-red-400' : ''}>
                <option value="">SELECCIONE UN USUARIO…</option>
                {responsables.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre} · {u.rol}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        <div className="md:col-span-2 grid sm:grid-cols-2 gap-3">
          {[
            ['tieneTrabajadores', '¿TIENE TRABAJADORES?', 'SE SOLICITARÁ EL SUA EN EL MÓDULO 2'],
            ['accesoCliente', '¿DAR ACCESO AL CLIENTE?', 'HABILITA EL PORTAL DE CÉDULAS'],
          ].map(([k, l, d]) => (
            <label key={k} className={cx('flex items-start gap-3 rounded-xl border p-3 cursor-pointer transition', f[k] ? 'border-blue-900 bg-blue-50/60' : 'border-slate-200 hover:border-slate-300')}>
              <input type="checkbox" checked={f[k]} onChange={(e) => handleChange(k)(e.target.checked)} className="h-4 w-4 mt-0.5 accent-blue-900" />
              <span>
                <span className="block text-xs font-bold text-slate-800">{l}</span>
                <span className="block text-xs font-normal text-slate-500">{d}</span>
              </span>
            </label>
          ))}
        </div>
        {!editar && (
          <p className="md:col-span-2 text-xs font-normal text-slate-500 flex gap-1.5">
            <Info size={13} className="shrink-0" /> LA REVISIÓN Y AUTORIZACIÓN SE ASIGNAN A LOS ASESORES Y SOCIOS ACTIVOS; PUEDE AJUSTARSE DESPUÉS EN “ASIGNACIONES”.
          </p>
        )}
      </form>
    </Modal>
  );
}

function AsignacionesModal({ empresa, onClose }) {
  const internos = useUsuarios('?tipo=INTERNO&activo=true').data ?? [];
  const clientes = useUsuarios('?tipo=CLIENTE').data ?? [];
  const actuales = useAsignaciones(empresa.id).data;
  const { ejecutar, ocupado } = useAccion();
  const [sel, setSel] = useState(null);
  const [cli, setCli] = useState(null);
  const valor = sel ?? (actuales ? { elabora: actuales.elabora.map((x) => x.usuarioId), revisa: actuales.revisa.map((x) => x.usuarioId), autoriza: actuales.autoriza.map((x) => x.usuarioId) } : null);
  const clientesSel = cli ?? clientes.filter((c) => c.empresas.includes(empresa.id)).map((c) => c.id);
  const permisoDe = { elabora: 'capturar', revisa: 'aprobar', autoriza: 'publicar' };

  const handleAlternar = (funcion, id) => setSel({ ...valor, [funcion]: valor[funcion].includes(id) ? valor[funcion].filter((x) => x !== id) : [...valor[funcion], id] });
  const handleGuardar = async () => {
    const guardar = async () => {
      await api(`/empresas/${empresa.id}/asignaciones`, { method: 'PUT', body: valor });
      await api(`/empresas/${empresa.id}/clientes`, { method: 'PUT', body: { usuarios: clientesSel } });
    };
    try {
      await ejecutar(guardar, { exito: 'ASIGNACIONES GUARDADAS.' });
      onClose();
    } catch {
      /* aviso mostrado */
    }
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`ASIGNACIONES · ${empresa.nombre}`}
      icon={UserCog}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button icon={Save} onClick={handleGuardar} loading={!!ocupado} disabled={!valor}>
            GUARDAR
          </Button>
        </>
      }
    >
      {!valor ? (
        <Cargando />
      ) : (
        <div className="grid md:grid-cols-3 gap-4">
          {[
            ['elabora', 'ELABORA'],
            ['revisa', 'REVISA'],
            ['autoriza', 'AUTORIZA'],
          ].map(([k, titulo]) => (
            <fieldset key={k} className="rounded-xl border border-slate-200 p-3">
              <legend className="text-xs font-bold text-slate-700 px-1">{titulo}</legend>
              {internos
                .filter((u) => u.permisos.includes(permisoDe[k]))
                .map((u) => (
                  <label key={u.id} className="flex items-center gap-2 py-1 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input type="checkbox" className="accent-blue-900" checked={valor[k].includes(u.id)} onChange={() => handleAlternar(k, u.id)} />
                    <span className="flex-1">{u.nombre}</span> <RolBadge rol={u.rol} />
                  </label>
                ))}
            </fieldset>
          ))}
          <fieldset className="md:col-span-3 rounded-xl border border-slate-200 p-3">
            <legend className="text-xs font-bold text-slate-700 px-1">CLIENTES CON ACCESO AL PORTAL</legend>
            {clientes.length === 0 && <p className="text-xs font-normal text-slate-400">NO HAY USUARIOS CLIENTE. DÉ DE ALTA UNO EN CONFIGURACIÓN.</p>}
            {clientes.map((c) => (
              <label key={c.id} className="flex items-center gap-2 py-1 text-xs font-semibold text-slate-700 cursor-pointer">
                <input type="checkbox" className="accent-blue-900" checked={clientesSel.includes(c.id)} onChange={() => setCli(clientesSel.includes(c.id) ? clientesSel.filter((x) => x !== c.id) : [...clientesSel, c.id])} />
                {c.nombre} <span className="normal-case text-slate-400">{c.correo}</span>
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------ dashboard

const TONOS = {
  rojo: { borde: 'border-l-red-500', fondo: 'bg-red-50/60', punto: 'bg-red-500', texto: 'DEVUELTO O CON DISCREPANCIAS' },
  ambar: { borde: 'border-l-amber-500', fondo: 'bg-amber-50/60', punto: 'bg-amber-500', texto: 'POR REVISAR Y APROBAR' },
  verde: { borde: 'border-l-emerald-500', fondo: 'bg-emerald-50/60', punto: 'bg-emerald-500', texto: 'LISTO PARA PUBLICAR O INICIAR PERIODO' },
  azul: { borde: 'border-l-blue-600', fondo: 'bg-white', punto: 'bg-blue-600', texto: 'CAPTURA O TRABAJO EN CURSO' },
};

function Simbologia() {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-5 py-3 border-t border-slate-100 bg-slate-50/70" aria-label="Simbología">
      {Object.entries(TONOS).map(([k, t]) => (
        <li key={k} className="flex items-center gap-2 text-xs font-semibold text-slate-500">
          <span className={cx('h-2.5 w-2.5 rounded-full shrink-0', t.punto)} /> {t.texto}
        </li>
      ))}
    </ul>
  );
}

function MisPendientes() {
  const navigate = useNavigate();
  const q = usePendientes();
  const lista = q.data ?? [];
  return (
    <Card title={`MIS PENDIENTES (${q.isLoading ? '…' : lista.length})`} icon={Bell} subtitle="TAREAS DE SU ROL EN EL FLUJO OPERATIVO" bodyClass="p-0">
      {q.isLoading ? (
        <Cargando />
      ) : q.error ? (
        <div className="p-4">
          <ErrorCarga error={q.error} reintentar={q.refetch} />
        </div>
      ) : lista.length === 0 ? (
        <Vacio icon={CircleCheck} titulo="SIN PENDIENTES">
          NO HAY TAREAS ASIGNADAS A SU ROL EN ESTE MOMENTO.
        </Vacio>
      ) : (
        <ul className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto scroll-fino">
          {lista.map((t, i) => (
            <li key={i}>
              <button onClick={() => navigate(`/empresas/${t.empresaId}/${t.vista}`)} className={cx('w-full text-left flex items-center gap-3 px-5 py-3 border-l-4 hover:brightness-95 transition', TONOS[t.tono].borde, TONOS[t.tono].fondo)}>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800">{t.titulo}</p>
                  <p className="text-xs font-normal text-slate-500 truncate">{t.empresa}</p>
                  <p className="text-xs font-normal text-slate-400 truncate">{t.detalle}</p>
                </div>
                <ArrowRight size={16} className="text-slate-400 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <Simbologia />
    </Card>
  );
}

function CatalogoEmpresas({ onModal }) {
  const { puede } = useAuth();
  const navigate = useNavigate();
  const q = useEmpresas();
  const [buscar, setBuscar] = useState('');
  const [filtro, setFiltro] = useState('TODAS');
  const lista = q.data ?? [];
  const conteo = (est) => lista.filter((e) => e.periodoActual?.estado === est).length;
  const visibles = useMemo(
    () => lista.filter((e) => (filtro === 'TODAS' || e.periodoActual?.estado === filtro) && (!buscar || e.nombre.includes(buscar) || e.rfc.includes(buscar))),
    [lista, filtro, buscar],
  );

  return (
    <Card
      title={`CATÁLOGO DE EMPRESAS (${lista.length})`}
      icon={Building2}
      actions={
        puede('gestionarEmpresas') && (
          <Button size="sm" icon={Plus} onClick={() => onModal({ tipo: 'alta' })}>
            AGREGAR EMPRESA
          </Button>
        )
      }
      bodyClass="p-0"
    >
      <div className="px-5 py-3 border-b border-slate-100 space-y-3">
        <div className="relative">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <TextInput value={buscar} onChange={setBuscar} placeholder="BUSCAR POR RAZÓN SOCIAL O RFC" className="pl-9 py-1.5" aria-label="Buscar empresa" />
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por estado">
          {['TODAS', ...Object.keys(ESTADOS)].map((k) => (
            <button
              key={k}
              onClick={() => setFiltro(k)}
              aria-pressed={filtro === k}
              className={cx('rounded-full border px-2.5 py-1 text-xs font-bold transition', filtro === k ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-600 border-slate-300 hover:border-slate-400')}
            >
              {k === 'TODAS' ? `TODAS · ${lista.length}` : `${ESTADOS[k].label} · ${conteo(k)}`}
            </button>
          ))}
        </div>
      </div>
      {q.isLoading && <Cargando />}
      {q.error && (
        <div className="p-4">
          <ErrorCarga error={q.error} reintentar={q.refetch} />
        </div>
      )}
      {!q.isLoading && visibles.length === 0 && (
        <Vacio icon={Building2} titulo={lista.length ? 'SIN RESULTADOS' : 'NO HAY EMPRESAS ASIGNADAS'}>
          {lista.length ? 'AJUSTE LA BÚSQUEDA O EL FILTRO.' : 'EL ADMINISTRADOR DEBE ASIGNARLE EMPRESAS.'}
        </Vacio>
      )}
      <ul className="divide-y divide-slate-100">
        {visibles.map((e) => {
          const p = e.periodoActual;
          return (
            <li key={e.id} className="px-5 py-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 hover:bg-slate-50/70">
              <button onClick={() => navigate(`/empresas/${e.id}/resumen`)} className="flex-1 min-w-[220px] text-left">
                <p className="text-sm font-bold text-slate-800 leading-tight">{e.nombre}</p>
                <p className="text-xs font-normal text-slate-500 mt-0.5">
                  <span className="font-mono">{e.rfc}</span> · {e.tipoSociedad} · {p?.texto ?? 'SIN PERIODO'}
                </p>
                {p && (
                  <div className="flex gap-0.5 mt-2 max-w-[260px]" title={`AVANCE ${p.avance} %`}>
                    {p.pasos.map((x) => (
                      <span key={x.label} className={cx('h-1 flex-1 rounded-full', x.estado === 'hecho' ? 'bg-emerald-500' : x.estado === 'actual' ? 'bg-blue-600' : 'bg-slate-200')} />
                    ))}
                  </div>
                )}
              </button>
              {p && <EstadoBadge estado={p.estado} />}
              <div className="flex items-center gap-1.5">
                {puede('gestionarEmpresas') && (
                  <>
                    <Button size="sm" variant="ghost" icon={UserCog} onClick={() => onModal({ tipo: 'asignar', empresa: e })} title="ASIGNACIONES" aria-label="Asignaciones" />
                    <Button size="sm" variant="ghost" icon={Pencil} onClick={() => onModal({ tipo: 'editar', empresa: e })} title="EDITAR" aria-label="Editar empresa" />
                  </>
                )}
                <Button size="sm" onClick={() => navigate(`/empresas/${e.id}/resumen`)}>
                  ENTRAR <ArrowRight size={14} />
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

export default function Inicio() {
  const { usuario } = useAuth();
  const [modal, setModal] = useState(null);
  const cerrar = () => setModal(null);

  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar />
      <main className="max-w-[1920px] mx-auto px-4 lg:px-8 py-6 space-y-5">
        <div>
          <p className="text-xs font-semibold text-slate-400 tracking-wide">BIENVENIDO(A)</p>
          <h1 className="text-2xl font-black text-slate-800 flex flex-wrap items-center gap-3">
            {usuario.nombre} <RolBadge rol={usuario.rol} />
          </h1>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] gap-5 items-start">
          <div className="lg:sticky lg:top-20">
            <MisPendientes />
          </div>
          <CatalogoEmpresas onModal={setModal} />
        </div>
      </main>
      {modal?.tipo === 'alta' && <EmpresaForm onClose={cerrar} />}
      {modal?.tipo === 'editar' && <EmpresaForm empresa={modal.empresa} onClose={cerrar} />}
      {modal?.tipo === 'asignar' && <AsignacionesModal empresa={modal.empresa} onClose={cerrar} />}
    </div>
  );
}
