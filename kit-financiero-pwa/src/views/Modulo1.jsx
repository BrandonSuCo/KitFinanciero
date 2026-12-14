import { useCallback, useMemo, useRef, useState } from 'react';
import { ArrowRight, CloudUpload, FileDown, FilePlus2, FileSpreadsheet, ListChecks, LoaderCircle, Pencil, RefreshCw, Save, Scale, Search, Wand2 } from 'lucide-react';
import { useAuth } from '../auth';
import { api, descargar } from '../api/cliente';
import { useAccion, useBalanza, useVersion } from '../api/hooks';
import { useToast } from '../toast';
import { Alerta, Button, Cargando, ClaveDigital, Confirmar, ErrorCarga, Field, Modal, NotificacionValidacion, PageHeader, TextInput, Vacio, cx } from '../components/ui';
import { ObservacionAlerta } from '../components/Proceso';
import { RUBRO_ESTILO, fmtClave, padreClave } from '../lib/catalogo';
import { fechaHora, money, num } from '../lib/format';

const MAX_MB = 10;
const EXTENSIONES = /\.(xlsx|xlsm|csv)$/i;

/** Discrepancias de la validación en texto, para el modal de notificación (lista vacía = todo correcto). */
function discrepancias(v) {
  if (!v) return [];
  const items = [];
  v.v0.forEach((f) => items.push(`${fmtClave(f.clave)} ${f.desc}: FALTA ${f.campos.join(', ')}`));
  v.v1.forEach((f) => items.push(`${fmtClave(f.clave)} ${f.desc}: CLAVE NUEVA, NO EXISTE EN EL CATÁLOGO`));
  v.v2.errores.forEach((f) => items.push(`${fmtClave(f.clave)}: EL MAYOR NO EMPATA CON SUS SUBCUENTAS (DIF. ${money(f.dif)})`));
  v.v3.errores.forEach((f) => items.push(`${fmtClave(f.clave)} ${f.desc}: NO CUADRA S.I. + C − A = S.F. (S.F. ${money(f.sf)} VS ${money(f.calc)})`));
  v.v4.errores.forEach((f) => items.push(`${fmtClave(f.clave)} ${f.desc}: S.I. DISTINTO AL S.F. DEL MES ANTERIOR (DIF. ${money(f.dif)})`));
  if (Math.abs(v.sumas.dif) > v.tolerancia) items.push(`SUMAS DE SALDOS FINALES: DEUDORAS ${money(v.sumas.deudoras)} VS ACREEDORAS ${money(v.sumas.acreedoras)} (DIF. ${money(v.sumas.dif)})`);
  return items;
}

/** Suma de cada columna numérica sobre las cuentas de detalle (los mayores ya las incluyen). */
function totales(filas) {
  const t = { si: 0, car: 0, abo: 0, sf: 0 };
  filas.filter((f) => f.hoja).forEach((f) => Object.keys(t).forEach((c) => (t[c] += Number(f[c]) || 0)));
  return t;
}

function ConceptoEditable({ fila, onGuardar }) {
  const [v, setV] = useState(fila.desc);
  const handleCommit = () => {
    const nuevo = v.trim();
    if (nuevo.length >= 2 && nuevo !== fila.desc) onGuardar(nuevo).catch(() => setV(fila.desc));
    else setV(fila.desc);
  };
  return (
    <div className="flex items-center gap-1.5">
      <input
        value={v}
        onChange={(e) => setV(e.target.value.toUpperCase())}
        onBlur={handleCommit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-full bg-transparent border-b border-dashed border-slate-300 focus:border-blue-900 outline-none py-0.5 font-[inherit] text-inherit"
        aria-label={`Concepto de ${fmtClave(fila.clave)}`}
        title="EDITAR CONCEPTO (SOLO DESCRIPCIÓN)"
      />
      <Pencil size={14} className="text-slate-400 shrink-0" />
    </div>
  );
}

export default function Modulo1({ empresa, periodo: p, ir }) {
  const { puede } = useAuth();
  const toast = useToast();
  const { ejecutar, ocupado } = useAccion();
  const balanza = useBalanza(p?.m1.cargaId);
  const demo = useVersion().data?.demo;
  const [validando, setValidando] = useState(false);
  const [aviso, setAviso] = useState(null);
  const [soloDiscrepancias, setSoloDiscrepancias] = useState(false);
  const [buscar, setBuscar] = useState('');
  const [crear, setCrear] = useState(null);
  const [descNueva, setDescNueva] = useState('');
  const [reporte, setReporte] = useState(false);
  const [confirmarGuardar, setConfirmarGuardar] = useState(false);
  const [reemplazo, setReemplazo] = useState(null);
  const [arrastrando, setArrastrando] = useState(false);
  const inputRef = useRef(null);
  const cerrarAviso = useCallback(() => setAviso(null), []);

  const puedeCapturar = p?.estado === 'CAPTURA' && puede('capturar');
  const editable = puedeCapturar && !p.m1.guardada;
  const b = balanza.data;
  const val = b?.validacion;

  const visibles = useMemo(() => {
    if (!b) return [];
    let filas = b.filas;
    if (soloDiscrepancias) {
      const con = new Set();
      Object.entries(val.porFila).forEach(([cl, m]) => {
        if (m.tipo === 'TOLERADO') return;
        for (let x = cl; x; x = padreClave(x)) con.add(x);
      });
      filas = filas.filter((f) => con.has(f.clave));
    }
    const t = buscar.trim();
    if (t) {
      const digitos = t.replace(/-/g, '');
      filas = filas.filter((f) => f.desc.includes(t) || f.clave.includes(digitos));
    }
    return filas;
  }, [b, val, soloDiscrepancias, buscar]);

  const suma = useMemo(() => (b ? totales(b.filas) : null), [b]);

  // ------------------------------------------------------------ handlers

  const notificar = (validacion, titulo) => setAviso({ id: Date.now(), items: discrepancias(validacion), titulo });

  /** Ejecuta la carga mostrando el progreso y, al terminar, el modal con el resultado de la validación. */
  const cargar = async (fn) => {
    setValidando(true);
    try {
      const [res] = await Promise.all([ejecutar(fn, { silencioso: true }), new Promise((r) => setTimeout(r, 1200))]);
      notificar(res?.validacion);
    } catch (e) {
      if (e.errores?.length) setAviso({ id: Date.now(), titulo: e.titulo || 'EL ARCHIVO TIENE ERRORES', items: e.errores.map((x) => `FILA ${x.fila}: ${x.mensaje}`) });
      else toast(e.mensaje || 'NO SE PUDO CARGAR LA BALANZA', 'error');
    } finally {
      setValidando(false);
    }
  };

  const subirArchivo = (file) => {
    const form = new FormData();
    form.append('archivo', file);
    setSoloDiscrepancias(false);
    return cargar(() => api(`/periodos/${p.id}/balanzas`, { method: 'POST', form }));
  };

  const handleArchivo = (file) => {
    if (!file) return;
    if (!EXTENSIONES.test(file.name)) return toast('FORMATO NO PERMITIDO: SOLO EXCEL (.XLSX) O CSV.', 'error');
    if (file.size > MAX_MB * 1024 * 1024) return toast(`EL ARCHIVO EXCEDE ${MAX_MB} MB.`, 'error');
    // Si la balanza ya estaba guardada, reemplazarla invalida los papeles de trabajo: se pide confirmación.
    if (p.m1.guardada) setReemplazo(file);
    else subirArchivo(file);
  };

  const handleInputArchivo = (e) => {
    handleArchivo(e.target.files?.[0]);
    e.target.value = '';
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setArrastrando(false);
    if (puedeCapturar) handleArchivo(e.dataTransfer.files?.[0]);
  };

  const handleEjemplo = () => {
    setSoloDiscrepancias(false);
    cargar(() => api(`/periodos/${p.id}/balanzas/ejemplo`, { method: 'POST' }));
  };

  const abrirCrearClave = (fila) => {
    setCrear(fila);
    setDescNueva(fila.desc);
  };

  const handleCrearClave = async () => {
    try {
      const res = await ejecutar(
        async () => {
          await api(`/empresas/${empresa.id}/catalogo/cuentas`, { method: 'POST', body: { clave16: crear.clave, descripcion: descNueva.trim() } });
          return api(`/balanzas/${b.id}/revalidar`, { method: 'POST' });
        },
        { clave: 'crear' },
      );
      setCrear(null);
      notificar(res?.validacion);
    } catch {
      /* el aviso de error ya se mostró */
    }
  };

  const handleConcepto = (fila, descripcion) =>
    ejecutar(() => api(`/empresas/${empresa.id}/catalogo/cuentas/${fila.clave}`, { method: 'PATCH', body: { descripcion } }), { exito: 'CONCEPTO ACTUALIZADO (SOLO DESCRIPCIÓN).' });

  const handleClicGuardar = () => (val.bloqueante ? notificar(val, 'CORRIJA LAS DISCREPANCIAS PARA PODER GUARDAR') : setConfirmarGuardar(true));

  const handleGuardar = async () => {
    try {
      await ejecutar(() => api(`/balanzas/${b.id}/guardar`, { method: 'POST' }), { exito: 'BALANZA GUARDADA. CONTINÚE CON LOS PAPELES DE TRABAJO.', clave: 'guardar' });
      setConfirmarGuardar(false);
      ir('modulo2');
    } catch {
      setConfirmarGuardar(false);
    }
  };

  const handleConfirmarReemplazo = () => {
    const file = reemplazo;
    setReemplazo(null);
    subirArchivo(file);
  };

  if (!p) return <Alerta tipo="warn" titulo="NO HAY PERIODO ABIERTO" />;

  // ------------------------------------------------------------ bloques

  const bloqueArchivo = (
    <section
      onDragOver={(e) => puedeCapturar && (e.preventDefault(), setArrastrando(true))}
      onDragLeave={() => setArrastrando(false)}
      onDrop={handleDrop}
      className={cx('bg-white rounded-xl border shadow-sm transition', arrastrando ? 'border-blue-600 ring-2 ring-blue-200' : 'border-slate-200')}
    >
      <header className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-2">
        <CloudUpload size={20} className="text-blue-900" />
        <h3 className="text-xs font-bold text-slate-800 flex-1">ARCHIVO DE BALANZA · {p.texto}</h3>
        <Button variant="ghost" size="sm" icon={FileDown} onClick={() => descargar(`/empresas/${empresa.id}/plantilla-balanza`, 'FORMATO_BALANZA.xlsx')}>
          FORMATO DE CARGA
        </Button>
        {demo && puedeCapturar && !validando && (
          <Button variant="ghost" size="sm" icon={Wand2} onClick={handleEjemplo} title="SOLO EN MODO DEMOSTRACIÓN">
            USAR EJEMPLO
          </Button>
        )}
      </header>
      <div className="p-5">
        {validando ? (
          <div className="flex flex-col items-center justify-center py-6">
            <LoaderCircle className="animate-spin text-blue-900 mb-3" size={40} />
            <p className="text-xs font-bold text-slate-700 text-center">CARGANDO Y VALIDANDO CONTRA EL CATÁLOGO PRECARGADO...</p>
          </div>
        ) : b ? (
          <div className="flex flex-wrap items-center gap-4">
            <div className="bg-emerald-50 text-emerald-700 p-2.5 rounded-lg">
              <FileSpreadsheet size={24} />
            </div>
            <div className="flex-1 min-w-[200px]">
              <button onClick={() => descargar(`/balanzas/${b.id}/archivo`, b.archivo)} className="text-sm font-bold text-slate-800 hover:underline text-left break-all" title="DESCARGAR ARCHIVO ORIGINAL">
                {b.archivo}
              </button>
              <p className="text-xs font-normal text-slate-500">
                V{b.version} · {fechaHora(b.cargadoEn)} · {b.cargadoPor} · {b.filas.filter((f) => f.hoja).length} CUENTAS DE DETALLE
              </p>
            </div>
            {puedeCapturar && (
              <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => inputRef.current?.click()}>
                CAMBIAR ARCHIVO
              </Button>
            )}
          </div>
        ) : puedeCapturar ? (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className={cx('flex flex-col items-center justify-center w-full h-44 border-2 border-dashed rounded-xl transition group', arrastrando ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-slate-50 hover:bg-slate-100')}
          >
            <CloudUpload className="mb-2 text-slate-400 group-hover:text-blue-900" size={38} />
            <p className="text-sm text-slate-600 font-normal">
              <span className="font-bold text-blue-900">SELECCIONE</span> O ARRASTRE EL ARCHIVO DE BALANZA
            </p>
            <p className="text-xs font-semibold text-slate-400 tracking-wide mt-1">EXCEL (.XLSX) O CSV · MÁX. {MAX_MB} MB</p>
          </button>
        ) : (
          <Vacio icon={FileSpreadsheet} titulo="AÚN NO SE HA CARGADO LA BALANZA">
            LA CARGA LA REALIZA EL CONTADOR RESPONSABLE MIENTRAS EL PROCESO ESTÁ EN CAPTURA.
          </Vacio>
        )}
        <input ref={inputRef} type="file" accept=".xlsx,.xlsm,.csv" className="hidden" onChange={handleInputArchivo} />
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      <PageHeader titulo="MÓDULO 1: BALANZA DE COMPROBACIÓN" subtitulo="CARGA Y VALIDACIÓN CONTRA EL CATÁLOGO PRECARGADO" icon={Scale} />
      <ObservacionAlerta periodo={p} />

      {bloqueArchivo}

      {p.m1.cargaId && !validando && balanza.isLoading && <Cargando texto="CARGANDO BALANZA..." />}
      {balanza.error && <ErrorCarga error={balanza.error} reintentar={balanza.refetch} />}

      {b && !validando && (
        <>
          <section className="bg-white shadow-sm border border-slate-200 rounded-xl overflow-hidden">
            <header className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2">
              <h3 className="font-bold text-slate-700 text-xs mr-auto">
                BALANZA {p.m1.guardada ? 'GUARDADA' : 'CARGADA'} · {editable ? 'CONCEPTOS EDITABLES' : 'SOLO LECTURA'}
              </h3>
              <div className="relative">
                <Search size={16} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <TextInput value={buscar} onChange={setBuscar} placeholder="CLAVE O CONCEPTO" className="pl-9 py-1 text-xs w-full sm:w-80" aria-label="Buscar cuenta en la balanza" />
              </div>
              <button
                onClick={() => setSoloDiscrepancias((x) => !x)}
                aria-pressed={soloDiscrepancias}
                className={cx('text-xs font-bold px-3 py-1 rounded-full border', soloDiscrepancias ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-600 border-slate-300')}
              >
                SOLO DISCREPANCIAS
              </button>
              <Button variant="secondary" size="sm" icon={ListChecks} onClick={() => notificar(val)}>
                VER VALIDACIÓN
              </Button>
              {!val.v4.sinAnterior && (
                <Button variant="secondary" size="sm" icon={FileSpreadsheet} onClick={() => setReporte(true)}>
                  REPORTE ENTRE PERIODOS
                </Button>
              )}
              <Button variant="secondary" size="sm" icon={FileDown} onClick={() => descargar(`/balanzas/${b.id}/exportar?formato=xlsx`)}>
                XLSX
              </Button>
              <Button variant="secondary" size="sm" icon={FileDown} onClick={() => descargar(`/balanzas/${b.id}/exportar?formato=csv`)}>
                CSV
              </Button>
            </header>
            <div className="overflow-auto max-h-[65vh] scroll-fino">
              <table className="w-full text-xs tabular">
                <thead className="text-xs font-bold text-slate-700 bg-slate-100 sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-2.5 text-left">CLAVE</th>
                    <th className="px-3 py-2.5 text-left min-w-[320px]">CONCEPTO</th>
                    <th className="px-3 py-2.5 text-right">SALDO INICIAL</th>
                    <th className="px-3 py-2.5 text-right">CARGOS</th>
                    <th className="px-3 py-2.5 text-right">ABONOS</th>
                    <th className="px-3 py-2.5 text-right">SALDO FINAL</th>
                    {editable && <th className="px-3 py-2.5 w-24" />}
                  </tr>
                </thead>
                <tbody>
                  {visibles.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-3 py-6 text-center text-xs font-semibold text-slate-400">
                        SIN CUENTAS PARA EL FILTRO SELECCIONADO
                      </td>
                    </tr>
                  )}
                  {visibles.map((f) => (
                    <tr key={f.clave} style={f.nivel === 1 ? { background: RUBRO_ESTILO[f.rubro].bg } : undefined} className={cx('border-b border-slate-100', f.nivel === 2 && 'bg-slate-50')}>
                      <td className="px-3 py-1.5">
                        <ClaveDigital clave={f.clave} compacta />
                      </td>
                      <td className={cx('px-3 py-1.5', f.nivel === 1 ? 'font-bold' : f.nivel === 2 ? 'font-bold pl-5' : f.nivel === 3 ? 'pl-8 font-medium' : 'pl-12 font-medium')}>
                        {editable && f.existe ? (
                          <ConceptoEditable key={f.clave + f.desc} fila={f} onGuardar={(d) => handleConcepto(f, d)} />
                        ) : editable ? (
                          <button onClick={() => abrirCrearClave(f)} className="w-full text-left border-b border-dashed border-slate-300 hover:border-blue-900 py-0.5 flex items-center gap-1.5" title="CLAVE NUEVA: CAPTURE EL CONCEPTO PARA DARLA DE ALTA">
                            <span className="flex-1">{f.desc}</span>
                            <Pencil size={14} className="text-slate-400 shrink-0" />
                          </button>
                        ) : (
                          f.desc
                        )}
                      </td>
                      <td className={cx('px-3 py-1.5 text-right', !f.hoja && 'font-bold')}>{num(f.si)}</td>
                      <td className={cx('px-3 py-1.5 text-right', !f.hoja && 'font-bold')}>{num(f.car)}</td>
                      <td className={cx('px-3 py-1.5 text-right', !f.hoja && 'font-bold')}>{num(f.abo)}</td>
                      <td className="px-3 py-1.5 text-right font-bold">{num(f.sf)}</td>
                      {editable && (
                        <td className="px-3 py-1.5 text-center">
                          {!f.existe && (
                            <button onClick={() => abrirCrearClave(f)} className="text-xs font-bold bg-violet-600 text-white rounded px-2 py-1 hover:bg-violet-500 whitespace-nowrap">
                              CREAR CLAVE
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-800 text-white text-xs font-bold sticky bottom-0">
                  <tr>
                    <td colSpan={2} className="px-3 py-2.5">
                      TOTALES ({b.filas.filter((f) => f.hoja).length} CUENTAS DE DETALLE)
                    </td>
                    <td className="px-3 py-2.5 text-right">{num(suma.si)}</td>
                    <td className="px-3 py-2.5 text-right">{num(suma.car)}</td>
                    <td className="px-3 py-2.5 text-right">{num(suma.abo)}</td>
                    <td className="px-3 py-2.5 text-right">{num(suma.sf)}</td>
                    {editable && <td />}
                  </tr>
                </tfoot>
              </table>
            </div>
            {editable && (
              <p className="px-5 py-2 bg-slate-50 border-t border-slate-200 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-500">
                <span className="flex items-center gap-1">
                  <Pencil size={14} className="text-emerald-600" /> TODOS LOS CONCEPTOS SON EDITABLES (SOLO LA DESCRIPCIÓN)
                </span>
                <span>LOS IMPORTES SE CORRIGEN EN EL ARCHIVO DE ORIGEN</span>
              </p>
            )}
          </section>

          {/* Barra de acción principal: siempre visible al recorrer la balanza */}
          <div className="sticky bottom-3 z-20 bg-white/95 backdrop-blur rounded-xl border border-slate-200 shadow-lg px-4 py-3 flex flex-wrap items-center gap-3">
            <span className="text-xs font-semibold text-slate-600">{p.m1.guardada ? 'BALANZA GUARDADA' : `BALANZA ${p.texto}`}</span>
            <div className="ml-auto flex gap-2">
              {editable && (
                <Button icon={Save} onClick={handleClicGuardar}>
                  GUARDAR BALANZA
                </Button>
              )}
              {p.m1.guardada && (
                <Button onClick={() => ir('modulo2')}>
                  CONTINUAR A MÓDULO 2 <ArrowRight size={16} />
                </Button>
              )}
            </div>
          </div>
        </>
      )}

      <NotificacionValidacion key={aviso?.id} aviso={aviso} onClose={cerrarAviso} />

      <Confirmar open={confirmarGuardar} titulo="GUARDAR BALANZA" icon={Save} textoConfirmar="GUARDAR Y CONTINUAR" cargando={ocupado === 'guardar'} onCancelar={() => setConfirmarGuardar(false)} onConfirmar={handleGuardar}>
        <p>
          SE GUARDARÁ <b>{b?.archivo}</b> (V{b?.version}) COMO BALANZA VALIDADA DE {p.texto}.
        </p>
        <p className="mt-2">DESPUÉS DE GUARDAR YA NO SE PODRÁN EDITAR CONCEPTOS Y SE ABRIRÁ EL MÓDULO 2 PARA GENERAR LOS PAPELES DE TRABAJO.</p>
      </Confirmar>

      <Confirmar open={!!reemplazo} titulo="CAMBIAR ARCHIVO DE BALANZA" icon={RefreshCw} variant="warning" textoConfirmar="CAMBIAR ARCHIVO" onCancelar={() => setReemplazo(null)} onConfirmar={handleConfirmarReemplazo}>
        <p>
          LA BALANZA ACTUAL YA ESTÁ GUARDADA. AL CARGAR <b>{reemplazo?.name}</b> SE CREARÁ UNA NUEVA VERSIÓN Y LOS PAPELES DE TRABAJO GENERADOS DEJARÁN DE SER VIGENTES.
        </p>
      </Confirmar>

      <Modal
        open={!!crear}
        onClose={() => setCrear(null)}
        title="CREAR NUEVA CLAVE CONTABLE"
        icon={FilePlus2}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCrear(null)}>
              CANCELAR
            </Button>
            <Button icon={Save} disabled={descNueva.trim().length < 2} loading={ocupado === 'crear'} onClick={handleCrearClave}>
              CREAR CLAVE
            </Button>
          </>
        }
      >
        {crear && (
          <div className="space-y-4">
            {val?.v1.length > 1 && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Claves nuevas detectadas">
                {val.v1.map((f) => (
                  <button key={f.clave} onClick={() => abrirCrearClave(f)} className={cx('text-xs font-bold px-2 py-1 rounded border font-mono', f.clave === crear.clave ? 'bg-violet-600 text-white border-violet-600' : 'bg-white text-slate-600 border-slate-300')}>
                    {fmtClave(f.clave)}
                  </button>
                ))}
              </div>
            )}
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <p className="text-xs font-semibold text-slate-400 tracking-wide mb-2">CLAVE DIGITAL (TOMADA DEL ARCHIVO, NO EDITABLE)</p>
              <ClaveDigital clave={crear.clave} />
              <p className="text-xs font-semibold text-slate-600 mt-2">NATURALEZA: {crear.nat === 'D' ? 'DEUDORA' : 'ACREEDORA'} · NIVEL N4 SUBCUENTA</p>
            </div>
            <Field label="DESCRIPCIÓN (ÚNICO CAMPO EDITABLE)">
              <TextInput value={descNueva} onChange={setDescNueva} autoFocus />
            </Field>
          </div>
        )}
      </Modal>

      <Modal
        open={reporte}
        onClose={() => setReporte(false)}
        title={`DIFERENCIAS ENTRE PERIODOS · ${p.texto}`}
        icon={FileSpreadsheet}
        size="xl"
        footer={
          <Button variant="secondary" icon={FileDown} onClick={() => descargar(`/balanzas/${b?.id}/reporte-periodos?formato=csv`)}>
            DESCARGAR CSV
          </Button>
        }
      >
        {val && (
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular">
              <thead className="bg-slate-100 text-xs font-bold">
                <tr>
                  <th className="px-3 py-2 text-left">CLAVE</th>
                  <th className="px-3 py-2 text-left">CONCEPTO</th>
                  <th className="px-3 py-2 text-right">S.F. MES ANTERIOR</th>
                  <th className="px-3 py-2 text-right">S.I. MES ACTUAL</th>
                  <th className="px-3 py-2 text-right">DIFERENCIA</th>
                </tr>
              </thead>
              <tbody>
                {val.v4.comparadas.map((f) => (
                  <tr key={f.clave} className="border-b border-slate-100">
                    <td className="px-3 py-1.5 font-mono">{fmtClave(f.clave)}</td>
                    <td className="px-3 py-1.5 font-medium">{f.desc}</td>
                    <td className="px-3 py-1.5 text-right">{num(f.anterior)}</td>
                    <td className="px-3 py-1.5 text-right">{num(f.si)}</td>
                    <td className="px-3 py-1.5 text-right font-bold">{num(f.dif)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Modal>
    </div>
  );
}
