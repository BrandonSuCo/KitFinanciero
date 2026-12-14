import { useEffect, useMemo, useState } from 'react';
import { History, KeyRound, LineChart, Lock, RefreshCw, RotateCcw, Save, Search, Settings, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { api, descargar } from '../api/cliente';
import { useAccion, useBitacora, useEmpresas, useInpc, useInpcEstado, useMatriz, useParametros, usePlantillas, useUsuarios } from '../api/hooks';
import { Alerta, Badge, Button, Card, Cargando, ErrorCarga, Field, Modal, MoneyInput, PageHeader, RolBadge, Select, Tabs, TextInput, cx, formatoMxn, validarMxn } from '../components/ui';
import { Navbar } from '../components/Navbar';
import { fechaHora } from '../lib/format';

/** Etiquetas cortas de cada permiso para la tabla de usuarios y la matriz. */
const PERMISO_CORTO = {
  gestionarEmpresas: 'EMPRESAS Y USUARIOS',
  parametros: 'PARÁMETROS',
  consultar: 'CONSULTA',
  capturar: 'CAPTURA M1/M2',
  enviarRevision: 'ENVIAR A REVISIÓN',
  aprobar: 'APROBAR / DEVOLVER',
  generarEF: 'ESTADOS FINANCIEROS',
  formatoSupervisor: 'FORMATOS DE SUPERVISOR',
  checklist: 'CHECKLIST M4',
  publicar: 'PUBLICAR CÉDULAS',
  nuevoPeriodo: 'NUEVO PERIODO',
  cedulas: 'CÉDULAS',
};

function Interruptor({ checked, disabled, onChange, etiqueta }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={etiqueta}
      title={disabled ? 'NO CONFIGURABLE' : etiqueta}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400',
        checked ? 'bg-emerald-600' : 'bg-slate-300',
        disabled && 'opacity-50 cursor-not-allowed',
      )}
    >
      <span className={cx('inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform', checked ? 'translate-x-4' : 'translate-x-0.5')} />
    </button>
  );
}

// ------------------------------------------------------------------ usuarios

function AltaInterno({ onClose }) {
  const { ejecutar, ocupado } = useAccion();
  const [q, setQ] = useState('');
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(null);
  const [rol, setRol] = useState('CONTADOR');
  const handleBuscar = async () => setRes(await api(`/personal/buscar?q=${encodeURIComponent(q)}`).catch(() => []));
  const handleGuardar = () => ejecutar(() => api('/usuarios', { method: 'POST', body: { tipo: 'INTERNO', empleadoId: sel.empleadoId, rol } }), { exito: 'USUARIO DADO DE ALTA.' }).then(onClose).catch(() => {});
  return (
    <Modal
      open
      onClose={onClose}
      title="ALTA DE PERSONAL (DESDE LA BD DE PERSONAL)"
      icon={UserPlus}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button icon={Save} disabled={!sel} loading={!!ocupado} onClick={handleGuardar}>
            DAR DE ALTA
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex gap-2">
          <TextInput value={q} onChange={setQ} placeholder="NOMBRE, USUARIO O NÚMERO DE EMPLEADO" onKeyDown={(e) => e.key === 'Enter' && handleBuscar()} />
          <Button icon={Search} onClick={handleBuscar} disabled={q.length < 2}>
            BUSCAR
          </Button>
        </div>
        {res && (
          <ul className="rounded-xl border border-slate-200 divide-y divide-slate-100 max-h-60 overflow-y-auto">
            {res.length === 0 && <li className="p-3 text-xs font-normal text-slate-400">SIN RESULTADOS EN PERSONAL.</li>}
            {res.map((e) => (
              <li key={e.empleadoId}>
                <button disabled={e.conAlta} onClick={() => setSel(e)} className={cx('w-full text-left px-3 py-2 text-xs', sel?.empleadoId === e.empleadoId ? 'bg-blue-50' : 'hover:bg-slate-50', e.conAlta && 'opacity-50')}>
                  <p className="font-bold text-slate-800">
                    {e.nombre} · {e.usuario} {e.conAlta && <Badge className="bg-slate-100 border-slate-200 text-slate-500">YA TIENE ALTA</Badge>}
                  </p>
                  <p className="font-normal text-slate-500">
                    {e.empleadoId} · {e.puesto}
                  </p>
                </button>
              </li>
            ))}
          </ul>
        )}
        <Field label="ROL EN KIT FINANCIERO">
          <Select value={rol} onChange={setRol}>
            {['SA', 'SOCIO', 'ASESOR', 'CONTADOR'].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        </Field>
        <p className="text-xs font-normal text-slate-500">LA CONTRASEÑA DEL PERSONAL NO SE GUARDA AQUÍ: EL ACCESO SE VALIDA CONTRA LA BD DE PERSONAL (SQL SERVER).</p>
      </div>
    </Modal>
  );
}

function AltaCliente({ onClose }) {
  const { ejecutar, ocupado } = useAccion();
  const empresas = useEmpresas().data ?? [];
  const [f, setF] = useState({ nombre: '', correo: '', password: '', empresas: [] });
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const handleGuardar = () => ejecutar(() => api('/usuarios', { method: 'POST', body: { tipo: 'CLIENTE', rol: 'CLIENTE', ...f } }), { exito: 'CLIENTE DADO DE ALTA.' }).then(onClose).catch(() => {});
  return (
    <Modal
      open
      onClose={onClose}
      title="ALTA DE USUARIO CLIENTE"
      icon={UserPlus}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            CANCELAR
          </Button>
          <Button icon={Save} loading={!!ocupado} disabled={!f.nombre || !f.correo || f.password.length < 8} onClick={handleGuardar}>
            DAR DE ALTA
          </Button>
        </>
      }
    >
      <div className="grid md:grid-cols-2 gap-4">
        <Field label="NOMBRE" className="md:col-span-2">
          <TextInput value={f.nombre} onChange={set('nombre')} />
        </Field>
        <Field label="CORREO (USUARIO DE ACCESO)">
          <TextInput type="email" value={f.correo} onChange={set('correo')} />
        </Field>
        <Field label="CONTRASEÑA INICIAL (MÍN. 8)">
          <TextInput type="password" value={f.password} onChange={set('password')} autoComplete="new-password" />
        </Field>
        <fieldset className="md:col-span-2">
          <legend className="text-xs font-semibold text-slate-600 mb-1">EMPRESAS QUE PUEDE CONSULTAR</legend>
          {empresas.map((e) => (
            <label key={e.id} className="flex items-center gap-2 py-0.5 text-xs font-semibold text-slate-700">
              <input type="checkbox" className="accent-blue-900" checked={f.empresas.includes(e.id)} onChange={() => set('empresas')(f.empresas.includes(e.id) ? f.empresas.filter((x) => x !== e.id) : [...f.empresas, e.id])} />
              {e.nombre}
            </label>
          ))}
        </fieldset>
      </div>
    </Modal>
  );
}

function UsuariosPermisos() {
  const usuarios = useUsuarios();
  const { ejecutar } = useAccion();
  const [modal, setModal] = useState(null);
  const [reset, setReset] = useState(null);
  const [pw, setPw] = useState('');
  const [buscar, setBuscar] = useState('');
  const [rolFiltro, setRolFiltro] = useState('');

  const lista = useMemo(
    () => (usuarios.data ?? []).filter((u) => (!rolFiltro || u.rol === rolFiltro) && (!buscar || u.nombre.includes(buscar) || u.usuario.toUpperCase().includes(buscar))),
    [usuarios.data, buscar, rolFiltro],
  );

  const handleRol = (u, rol) => ejecutar(() => api(`/usuarios/${u.id}`, { method: 'PATCH', body: { rol } }), { exito: `ROL DE ${u.nombre} ACTUALIZADO.` }).catch(() => {});
  const handleActivo = (u, activo) => ejecutar(() => api(`/usuarios/${u.id}`, { method: 'PATCH', body: { activo } }), { exito: activo ? 'USUARIO ACTIVADO.' : 'USUARIO DESACTIVADO.' }).catch(() => {});
  const handleSincronizar = () => ejecutar(() => api('/usuarios/sincronizar', { method: 'POST' }), { exito: 'SINCRONIZACIÓN CON PERSONAL TERMINADA.' }).catch(() => {});
  const handlePassword = () => ejecutar(() => api(`/usuarios/${reset.id}/password`, { method: 'POST', body: { password: pw } }), { exito: 'CONTRASEÑA RESTABLECIDA.' }).then(() => setReset(null)).catch(() => {});

  if (usuarios.isLoading) return <Cargando />;
  if (usuarios.error) return <ErrorCarga error={usuarios.error} reintentar={usuarios.refetch} />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[min(100%,320px)]">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <TextInput value={buscar} onChange={setBuscar} placeholder="BUSCAR USUARIO" className="pl-9 py-1.5" aria-label="Buscar usuario" />
        </div>
        <Select value={rolFiltro} onChange={setRolFiltro} className="w-full sm:w-64 py-1.5 text-xs" aria-label="Filtrar por rol">
          <option value="">TODOS LOS ROLES</option>
          {['SA', 'SOCIO', 'ASESOR', 'CONTADOR', 'CLIENTE'].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </Select>
        <Button variant="secondary" size="sm" icon={RefreshCw} onClick={handleSincronizar}>
          SINCRONIZAR CON PERSONAL
        </Button>
        <Button variant="secondary" size="sm" icon={UserPlus} onClick={() => setModal('cliente')}>
          ALTA DE CLIENTE
        </Button>
        <Button size="sm" icon={UserPlus} onClick={() => setModal('interno')}>
          ALTA DE PERSONAL
        </Button>
      </div>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 text-xs font-bold text-slate-700">
            <tr>
              <th className="px-3 py-2.5 text-left">USUARIO</th>
              <th className="px-3 py-2.5 text-left">ROL</th>
              <th className="px-3 py-2.5 text-left min-w-[280px]">PERMISOS</th>
              <th className="px-3 py-2.5 text-center">EMPRESAS</th>
              <th className="px-3 py-2.5 text-left">ÚLTIMO ACCESO</th>
              <th className="px-3 py-2.5 text-center">ACTIVO</th>
              <th className="px-3 py-2.5" />
            </tr>
          </thead>
          <tbody>
            {lista.map((u) => (
              <tr key={u.id} className={cx('border-t border-slate-100 align-top', !u.activo && 'opacity-50')}>
                <td className="px-3 py-2.5">
                  <p className="font-bold text-slate-800">{u.nombre}</p>
                  <p className={cx('text-xs font-normal text-slate-500 font-mono', u.tipo === 'CLIENTE' && 'normal-case')}>{u.usuario}</p>
                  <p className="text-xs font-normal text-slate-400">{u.tipo === 'INTERNO' ? `PERSONAL · ${u.empleadoId}` : 'CREDENCIAL LOCAL'}</p>
                </td>
                <td className="px-3 py-2.5">
                  {u.tipo === 'CLIENTE' ? (
                    <RolBadge rol="CLIENTE" />
                  ) : (
                    <select value={u.rol} onChange={(e) => handleRol(u, e.target.value)} className="rounded border border-slate-300 px-1.5 py-1 text-xs font-bold" aria-label={`Rol de ${u.nombre}`}>
                      {['SA', 'SOCIO', 'ASESOR', 'CONTADOR'].map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  )}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1">
                    {u.permisos.map((p) => (
                      <span key={p} className="rounded bg-slate-100 border border-slate-200 px-1.5 py-0.5 text-xs font-semibold text-slate-600">
                        {PERMISO_CORTO[p] ?? p}
                      </span>
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-center font-bold">{u.empresas.length}</td>
                <td className="px-3 py-2.5 text-xs font-normal text-slate-500 whitespace-nowrap">{fechaHora(u.ultimoAcceso)}</td>
                <td className="px-3 py-2.5 text-center">
                  <Interruptor checked={u.activo} onChange={(v) => handleActivo(u, v)} etiqueta={`${u.activo ? 'Desactivar' : 'Activar'} a ${u.nombre}`} />
                </td>
                <td className="px-3 py-2.5 text-right">
                  {u.tipo === 'CLIENTE' && (
                    <Button size="sm" variant="ghost" icon={KeyRound} onClick={() => (setReset(u), setPw(''))}>
                      CONTRASEÑA
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs font-normal text-slate-400">LOS PERMISOS DE CADA USUARIO PROVIENEN DE SU ROL. MODIFÍQUELOS EN LA PESTAÑA “MATRIZ DE PERMISOS”.</p>
      {modal === 'interno' && <AltaInterno onClose={() => setModal(null)} />}
      {modal === 'cliente' && <AltaCliente onClose={() => setModal(null)} />}
      {reset && (
        <Modal open size="sm" onClose={() => setReset(null)} title="RESTABLECER CONTRASEÑA" icon={KeyRound} footer={<Button disabled={pw.length < 8} onClick={handlePassword}>GUARDAR</Button>}>
          <Field label={`NUEVA CONTRASEÑA PARA ${reset.nombre} (MÍN. 8)`}>
            <TextInput type="password" value={pw} onChange={setPw} autoComplete="new-password" />
          </Field>
        </Modal>
      )}
    </div>
  );
}

// ------------------------------------------------------------- matriz de permisos

function MatrizPermisos() {
  const q = useMatriz();
  const { ejecutar, ocupado } = useAccion();
  const [borrador, setBorrador] = useState(null);

  // borrador: { ROL: Set(permisos) }
  const original = useMemo(() => {
    if (!q.data) return null;
    return Object.fromEntries(q.data.roles.map((r) => [r.clave, new Set(q.data.permisos.filter((p) => p.roles.includes(r.clave)).map((p) => p.clave))]));
  }, [q.data]);
  useEffect(() => {
    setBorrador(null);
  }, [q.data]);
  const actual = borrador ?? original;

  const pendientes = useMemo(() => {
    if (!borrador || !original) return [];
    return Object.keys(borrador).filter((r) => borrador[r].size !== original[r].size || [...borrador[r]].some((p) => !original[r].has(p)));
  }, [borrador, original]);

  if (q.isLoading || !actual) return <Cargando />;
  const { roles, permisos } = q.data;

  const handleAlternar = (rol, permiso, valor) => {
    const base = borrador ?? Object.fromEntries(Object.entries(original).map(([k, v]) => [k, new Set(v)]));
    const nuevo = { ...base, [rol]: new Set(base[rol]) };
    if (valor) nuevo[rol].add(permiso);
    else nuevo[rol].delete(permiso);
    setBorrador(nuevo);
  };
  const handleGuardar = () =>
    ejecutar(() => api('/roles/matriz', { method: 'PUT', body: { asignaciones: Object.fromEntries(pendientes.map((r) => [r, [...borrador[r]]])) } }), { exito: 'MATRIZ DE PERMISOS ACTUALIZADA.' }).catch(() => {});

  return (
    <div className="space-y-4">
      <Alerta tipo="info" titulo="PERMISOS POR ROL">
        ACTIVE O DESACTIVE CADA PERMISO Y GUARDE. LOS CAMBIOS APLICAN EN LA SIGUIENTE ACCIÓN DE CADA USUARIO. LOS INTERRUPTORES CON CANDADO ESTÁN PROTEGIDOS (EL SA SIEMPRE ADMINISTRA EL SISTEMA Y EL CLIENTE SOLO CONSULTA CÉDULAS).
      </Alerta>
      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-xs">
          <thead className="bg-slate-100 text-xs font-bold">
            <tr>
              <th className="px-3 py-2.5 text-left">PERMISO</th>
              {roles.map((r) => (
                <th key={r.clave} className="px-3 py-2.5 text-center whitespace-nowrap">
                  {r.clave}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {permisos.map((p) => (
              <tr key={p.clave} className="border-t border-slate-100">
                <td className="px-3 py-2">
                  <p className="font-bold text-slate-800">{PERMISO_CORTO[p.clave] ?? p.clave}</p>
                  <p className="text-xs font-normal text-slate-400">{p.descripcion}</p>
                </td>
                {roles.map((r) => {
                  const bloqueado = p.bloqueados.includes(r.clave);
                  return (
                    <td key={r.clave} className="px-3 py-2 text-center">
                      <span className="inline-flex items-center gap-1">
                        <Interruptor checked={actual[r.clave].has(p.clave)} disabled={bloqueado} onChange={(v) => handleAlternar(r.clave, p.clave, v)} etiqueta={`${PERMISO_CORTO[p.clave]} para ${r.clave}`} />
                        {bloqueado && <Lock size={11} className="text-slate-400" />}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {pendientes.length > 0 && <span className="mr-auto text-xs font-bold text-amber-700">CAMBIOS SIN GUARDAR EN: {pendientes.join(', ')}</span>}
        <Button variant="secondary" icon={RotateCcw} disabled={!pendientes.length} onClick={() => setBorrador(null)}>
          DESCARTAR
        </Button>
        <Button icon={Save} disabled={!pendientes.length} loading={!!ocupado} onClick={handleGuardar}>
          GUARDAR MATRIZ
        </Button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- parámetros

function Parametros() {
  const par = useParametros().data;
  const plantillas = usePlantillas().data ?? [];
  const { ejecutar, ocupado } = useAccion();
  const [tol, setTol] = useState('');
  const [tocado, setTocado] = useState(false);
  useEffect(() => {
    if (par) setTol(Number(par.tolerancia).toFixed(2));
  }, [par]);
  const error = tocado ? validarMxn(tol) : null;
  const sinCambio = par && Number(tol) === Number(par.tolerancia);

  const handleGuardar = (e) => {
    e.preventDefault();
    setTocado(true);
    if (validarMxn(tol)) return;
    ejecutar(() => api('/parametros', { method: 'PUT', body: { tolerancia: Number(tol).toFixed(2) } }), { exito: `TOLERANCIA ACTUALIZADA A ${formatoMxn(tol)}.`, clave: 'tol' }).catch(() => {});
  };

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <Card title="TOLERANCIA DE CIERRE" icon={ShieldCheck} subtitle="DIFERENCIA MÁXIMA PERMITIDA EN LOS MÓDULOS 1 Y 4">
        <form className="space-y-3" onSubmit={handleGuardar} noValidate>
          <Field label="IMPORTE EN PESOS MEXICANOS" error={error} hint="NÚMERO POSITIVO, MÁXIMO 2 DECIMALES (EJ. 5.00)">
            <MoneyInput value={tol} onChange={(v) => (setTol(v), setTocado(true))} error={error} aria-label="Tolerancia de cierre en pesos" />
          </Field>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-semibold text-slate-500">VALOR VIGENTE: {par ? formatoMxn(par.tolerancia) : '…'}</p>
            <Button type="submit" icon={Save} disabled={!!error || sinCambio} loading={ocupado === 'tol'}>
              GUARDAR
            </Button>
          </div>
        </form>
      </Card>
      <Card title="PLANTILLAS EXCEL POR TIPO DE SOCIEDAD" icon={Settings} subtitle="VERSIONADAS · ACTUALIZACIÓN ANTE REFORMAS FISCALES: SA">
        <ul className="space-y-1.5">
          {plantillas.map((p) => (
            <li key={p.id} className="flex justify-between items-center gap-3 text-xs border-b border-slate-50 pb-1.5">
              <span className="font-bold text-slate-700">{p.tipoSociedad}</span>
              <span className="font-normal text-slate-500 text-right flex-1">
                {p.nombre} · V{p.version}
              </span>
              <button className="text-xs font-bold text-blue-800 hover:underline" onClick={() => descargar(`/plantillas/${p.id}/descarga`)}>
                DESCARGAR
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

// ------------------------------------------------------------- INPC

function Indicadores() {
  const estado = useInpcEstado().data;
  const serie = useInpc().data ?? [];
  const { ejecutar, ocupado } = useAccion();
  const [manual, setManual] = useState({ periodo: '', valor: '' });
  const handleSincronizar = () => ejecutar(() => api('/indicadores/INPC/sincronizar', { method: 'POST' }), { clave: 'sinc', exito: 'SINCRONIZACIÓN EJECUTADA.' }).catch(() => {});
  const handleManual = () => {
    const [a, m] = manual.periodo.split('-');
    ejecutar(() => api(`/indicadores/INPC/${Number(a)}/${Number(m)}`, { method: 'PUT', body: { valor: manual.valor } }), { exito: 'INPC CAPTURADO.', clave: 'manual' })
      .then(() => setManual({ periodo: '', valor: '' }))
      .catch(() => {});
  };
  return (
    <div className="space-y-6">
      {estado && !estado.tokenConfigurado && (
        <Alerta tipo="warn" titulo="SIN TOKEN DE BANXICO CONFIGURADO">
          SE USAN VALORES DE MUESTRA. CONFIGURE LA VARIABLE BANXICO_TOKEN EN LA API PARA OBTENER EL INPC OFICIAL AUTOMÁTICAMENTE.
        </Alerta>
      )}
      <div className="grid lg:grid-cols-3 gap-6">
        <Card title="INPC · BANXICO (SERIE SP1)" icon={LineChart} subtitle={estado?.base}>
          {estado && (
            <dl className="space-y-1.5 text-xs">
              {[
                ['ÚLTIMO PERIODO', estado.ultimoPeriodo],
                ['VALOR', estado.ultimoValor],
                ['FUENTE', estado.fuente],
                ['ÚLTIMA SINCRONIZACIÓN', estado.ultimaSincronizacion ? `${fechaHora(estado.ultimaSincronizacion.fecha)} · ${estado.ultimaSincronizacion.estado}` : '—'],
              ].map(([l, v]) => (
                <div key={l} className="flex justify-between gap-3">
                  <dt className="font-normal text-slate-500">{l}</dt>
                  <dd className="font-bold text-slate-800 text-right">{v}</dd>
                </div>
              ))}
              <p className="text-xs font-normal text-slate-400 pt-2">{estado.programacion}</p>
            </dl>
          )}
          <Button className="mt-4 w-full" icon={RefreshCw} loading={ocupado === 'sinc'} onClick={handleSincronizar}>
            SINCRONIZAR AHORA
          </Button>
        </Card>
        <Card title="CAPTURA MANUAL (RESPALDO)" icon={Save}>
          <div className="space-y-3">
            <Field label="PERIODO (AAAA-MM)">
              <TextInput value={manual.periodo} onChange={(v) => setManual((m) => ({ ...m, periodo: v }))} placeholder="2026-11" />
            </Field>
            <Field label="VALOR DEL INPC">
              <TextInput type="number" step="0.001" value={manual.valor} onChange={(v) => setManual((m) => ({ ...m, valor: v }))} />
            </Field>
            <Button icon={Save} disabled={!/^\d{4}-\d{2}$/.test(manual.periodo) || !manual.valor} loading={ocupado === 'manual'} onClick={handleManual}>
              GUARDAR
            </Button>
          </div>
        </Card>
        <Card title="SERIE REGISTRADA" icon={History} bodyClass="p-0">
          <div className="max-h-72 overflow-y-auto scroll-fino">
            <table className="w-full text-xs tabular">
              <thead className="bg-slate-100 text-xs font-bold sticky top-0">
                <tr>
                  <th className="px-3 py-1.5 text-left">PERIODO</th>
                  <th className="px-3 py-1.5 text-right">VALOR</th>
                  <th className="px-3 py-1.5 text-left">FUENTE</th>
                </tr>
              </thead>
              <tbody>
                {serie.slice(0, 60).map((v) => (
                  <tr key={v.periodo} className="border-b border-slate-50">
                    <td className="px-3 py-1 font-mono">{v.periodo}</td>
                    <td className="px-3 py-1 text-right font-bold">{Number(v.valor).toFixed(3)}</td>
                    <td className="px-3 py-1">{v.fuente}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ------------------------------------------------------------- auditoría

function Auditoria() {
  const usuarios = useUsuarios().data ?? [];
  const [usuarioId, setUsuarioId] = useState('');
  const [texto, setTexto] = useState('');
  const q = useBitacora(`?limite=300${usuarioId ? `&usuarioId=${usuarioId}` : ''}`);
  const registros = (q.data?.registros ?? []).filter((b) => !texto || b.accion.includes(texto) || (b.detalle ?? '').includes(texto) || (b.empresa ?? '').includes(texto));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Select value={usuarioId} onChange={setUsuarioId} className="w-full sm:w-96 py-1.5 text-xs" aria-label="Filtrar por usuario">
          <option value="">TODOS LOS USUARIOS</option>
          {usuarios.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nombre}
            </option>
          ))}
        </Select>
        <div className="relative flex-1 min-w-[220px]">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <TextInput value={texto} onChange={setTexto} placeholder="BUSCAR ACCIÓN, EMPRESA O DETALLE" className="pl-9 py-1.5" aria-label="Buscar en auditoría" />
        </div>
      </div>
      {q.isLoading ? (
        <Cargando />
      ) : (
        <div className="overflow-x-auto max-h-[560px] scroll-fino rounded-xl border border-slate-200">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-xs font-bold sticky top-0">
              <tr>
                <th className="px-3 py-2 text-left">FECHA</th>
                <th className="px-3 py-2 text-left">USUARIO</th>
                <th className="px-3 py-2 text-left">EMPRESA</th>
                <th className="px-3 py-2 text-left">ACCIÓN</th>
                <th className="px-3 py-2 text-left">DETALLE</th>
              </tr>
            </thead>
            <tbody>
              {registros.map((b) => (
                <tr key={b.id} className="border-t border-slate-50 align-top">
                  <td className="px-3 py-1.5 font-normal text-slate-500 whitespace-nowrap">{fechaHora(b.fecha)}</td>
                  <td className="px-3 py-1.5 font-bold text-slate-800 whitespace-nowrap">{b.usuario ?? 'SISTEMA'}</td>
                  <td className="px-3 py-1.5 font-semibold text-slate-700">{b.empresa ?? '—'}</td>
                  <td className="px-3 py-1.5 font-bold text-slate-800">{b.accion}</td>
                  <td className="px-3 py-1.5 font-normal text-slate-500">{b.detalle}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs font-semibold text-slate-400">
        {registros.length} DE {q.data?.total ?? 0} REGISTROS
      </p>
    </div>
  );
}

// ------------------------------------------------------------- página

const SECCIONES = [
  { id: 'usuarios', label: 'USUARIOS Y PERMISOS', icon: Users, Componente: UsuariosPermisos },
  { id: 'matriz', label: 'MATRIZ DE PERMISOS', icon: ShieldCheck, Componente: MatrizPermisos },
  { id: 'parametros', label: 'TOLERANCIA Y PLANTILLAS', icon: Settings, Componente: Parametros },
  { id: 'inpc', label: 'INPC (BANXICO)', icon: LineChart, Componente: Indicadores },
  { id: 'auditoria', label: 'AUDITORÍA', icon: History, Componente: Auditoria },
];

export default function Configuracion() {
  const [tab, setTab] = useState('usuarios');
  const { Componente } = SECCIONES.find((s) => s.id === tab);
  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar />
      <main className="max-w-[1920px] mx-auto px-4 lg:px-8 py-6 space-y-5">
        <PageHeader titulo="ADMINISTRACIÓN DEL SISTEMA" subtitulo="CONFIGURACIÓN · USUARIOS, PERMISOS, TOLERANCIA DE CIERRE, INPC Y AUDITORÍA" icon={Settings} />
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <Tabs tabs={SECCIONES.map(({ id, label, icon }) => ({ id, label, icon }))} activo={tab} onChange={setTab} />
          <div className="p-4 sm:p-5">
            <Componente />
          </div>
        </div>
      </main>
    </div>
  );
}
