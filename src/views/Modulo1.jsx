import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CircleAlert,
  CircleCheck,
  CircleX,
  CloudUpload,
  FileDown,
  FilePlus2,
  FileSpreadsheet,
  Info,
  LoaderCircle,
  Lock,
  Pencil,
  RefreshCw,
  Save,
  Scale,
  Sigma,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useStore } from '../store';
import { Alerta, Badge, Button, Card, ClaveDigital, Field, Modal, PageHeader, TextInput, Vacio, cx } from '../components/ui';
import { ObservacionAlerta } from '../components/Proceso';
import { ANIO, PLANTILLAS, puede } from '../data/seed';
import { CATALOGO_MAP, RUBRO_ESTILO, fmtClave, padreClave, codigoDeClave } from '../data/catalogo';
import { archivoBalanza, reglaEdicion, validarBalanza } from '../lib/contabilidad';
import { MESES, descargarCSV, esperar, fechaHora, money, num } from '../lib/format';
import { useAcciones } from '../lib/acciones';
import { validarRfc } from './Inicio';

const VALIDACIONES = [
  { id: 'v0', titulo: 'COMPLETITUD DE DATOS', desc: 'COLUMNAS S.I., C, A Y S.F. CAPTURADAS' },
  { id: 'v1', titulo: '1. VALIDACIÓN DE CUENTAS', desc: '¿LAS CLAVES EXISTEN EN EL CATÁLOGO?' },
  { id: 'v2', titulo: '2. VALIDACIÓN JERÁRQUICA', desc: 'SUBCUENTAS → CUENTA → GRUPO → RUBRO' },
  { id: 'v3', titulo: '3. VALIDACIÓN DE SALDOS', desc: 'S.I. + C − A = S.F. (TOLERANCIA DE CIERRE)' },
  { id: 'v4', titulo: '4. VALIDACIÓN DE PERIODOS', desc: 'S.I. MES ACTUAL = S.F. MES ANTERIOR' },
  { id: 'v5', titulo: '5. REGLA DE EDICIÓN', desc: 'SOLO CONCEPTO DE SUBCUENTAS DE ACTIVO' },
];

function resultadoValidacion(id, val, tol) {
  switch (id) {
    case 'v0':
      return val.v0.length ? { st: 'error', msg: `FALTAN DATOS EN ${val.v0.length} FILA(S)` } : { st: 'ok', msg: 'COLUMNAS COMPLETAS' };
    case 'v1':
      return val.v1.length ? { st: 'error', msg: `${val.v1.length} CLAVE(S) NO EXISTEN · CREAR CLAVE` } : { st: 'ok', msg: 'TODAS LAS CLAVES EXISTEN' };
    case 'v2':
      return val.v2.errores.length ? { st: 'error', msg: `${val.v2.errores.length} MAYOR(ES) NO EMPATAN` } : { st: 'ok', msg: `${val.v2.revisadas} CUENTAS DE MAYOR EMPATAN` };
    case 'v3':
      if (val.v3.errores.length) return { st: 'error', msg: `NO CUADRA: ${val.v3.errores.length} FILA(S) > ${money(tol)}` };
      if (val.v3.tolerados.length) return { st: 'warn', msg: `CUADRA · ${val.v3.tolerados.length} DIF. TOLERADA(S) ≤ ${money(tol)}` };
      return { st: 'ok', msg: 'CUADRA' };
    case 'v4':
      return val.v4.errores.length ? { st: 'error', msg: `${val.v4.errores.length} DIFERENCIA(S) ENTRE PERIODOS` } : { st: 'ok', msg: `COINCIDE (${val.v4.comparadas.length} CUENTAS)` };
    default:
      return { st: 'info', msg: `${val.v5.permitidas} PERMITIDAS · ${val.v5.prohibidas} PROHIBIDAS` };
  }
}

const ST = {
  ok: { c: 'border-l-emerald-500', t: 'text-emerald-600', i: CircleCheck },
  warn: { c: 'border-l-amber-500', t: 'text-amber-600', i: TriangleAlert },
  error: { c: 'border-l-red-500', t: 'text-red-600', i: CircleX },
  info: { c: 'border-l-blue-500', t: 'text-blue-700', i: Info },
};

function ConceptoEditable({ fila, onGuardar }) {
  const [v, setV] = useState(fila.desc);
  const ref = useRef(fila.desc);
  const commit = () => {
    const nuevo = v.trim();
    if (nuevo && nuevo !== ref.current) {
      onGuardar(nuevo, ref.current);
      ref.current = nuevo;
    } else setV(ref.current);
  };
  return (
    <div className="flex items-center gap-1.5 group">
      <input
        value={v}
        onChange={(e) => setV(e.target.value.toUpperCase())}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        className="w-full bg-transparent border-b border-dashed border-slate-300 focus:border-blue-900 outline-none py-0.5 font-bold text-slate-700"
        title="CLIC PARA EDITAR EL CONCEPTO (SOLO DESCRIPCIÓN)"
      />
      <Pencil size={12} className="text-slate-400 shrink-0" />
    </div>
  );
}

export default function Modulo1({ empresa, ir }) {
  const { state, usuario, toast } = useStore();
  const acc = useAcciones(empresa);
  const tol = state.parametros.tolerancia;
  const p = empresa.proceso;
  const puedeCapturar = p.estado === 'CAPTURA' && puede(usuario.rol, 'capturar');
  const editable = puedeCapturar && !p.m1.guardada;

  const [validando, setValidando] = useState(false);
  const [paso, setPaso] = useState(0);
  const [filtro, setFiltro] = useState('TODAS');
  const [crear, setCrear] = useState(null);
  const [descNueva, setDescNueva] = useState('');
  const [reporte, setReporte] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const inputRef = useRef(null);

  const filas = useMemo(() => (p.m1.archivo ? archivoBalanza(empresa, p.mes, p.m1.version) : []), [empresa, p.mes, p.m1.archivo, p.m1.version]);
  const val = useMemo(() => (filas.length ? validarBalanza(empresa, p.mes, filas, tol) : null), [empresa, p.mes, filas, tol]);

  const errRfc = validarRfc(empresa.rfc, empresa.tipoSociedad);
  const siguienteVersion = p.escenario !== 'INCIDENCIAS' ? 'LIMPIO' : p.m1.archivo ? 'CORREGIDA' : 'INCIDENCIAS';

  const procesar = async (nombre, version = siguienteVersion) => {
    setValidando(true);
    for (let i = 1; i <= VALIDACIONES.length; i++) {
      setPaso(i);
      await esperar(330);
    }
    acc.cargarBalanza(nombre.toUpperCase(), version);
    setValidando(false);
    setPaso(0);
  };
  const nombreEjemplo = (sufijo = '') => `BALANZA_${MESES[p.mes]}_${ANIO}_${empresa.rfc}${sufijo}.XLSX`;

  const onArchivo = (file) => {
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      toast('FORMATO NO PERMITIDO: SOLO EXCEL (.XLSX/.XLS) O CSV.', 'error');
      return;
    }
    procesar(file.name);
  };

  const visibles = useMemo(() => {
    if (!val || filtro === 'TODAS') return filas;
    const ids = new Set(Object.keys(val.porFila));
    const conAncestros = new Set();
    ids.forEach((cl) => {
      let x = cl;
      while (x) {
        conAncestros.add(x);
        x = padreClave(x);
      }
    });
    return filas.filter((f) => conAncestros.has(f.clave));
  }, [filas, val, filtro]);

  const abrirCrear = (f) => {
    setCrear(f);
    setDescNueva(f.desc);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="MÓDULO 1: BALANZA DE COMPROBACIÓN"
        subtitulo="CARGA, VALIDACIÓN CONTRA EL CATÁLOGO PRECARGADO Y EDICIÓN DE CONCEPTOS"
        icon={Scale}
        acciones={
          p.m1.guardada && (
            <Button onClick={() => ir('modulo2')}>
              CONTINUAR A MÓDULO 2 <ArrowRight size={14} />
            </Button>
          )
        }
      />

      <ObservacionAlerta empresa={empresa} />

      {/* Validación previa del tipo de sociedad */}
      <div className="bg-blue-900 p-4 rounded-xl flex flex-wrap items-center gap-4 text-white shadow-md">
        <div className="bg-blue-800 p-2.5 rounded-lg">
          <Building2 size={26} />
        </div>
        <div className="flex-1 min-w-[220px]">
          <p className="text-[10px] font-black text-blue-200 tracking-widest">TIPO DE SOCIEDAD IDENTIFICADA PARA VALIDACIÓN PREVIA</p>
          <p className="text-xl font-black">{empresa.tipoSociedad}</p>
          <p className="text-[10px] font-bold text-blue-200 mt-0.5">
            RFC {empresa.rfc} ({empresa.rfc.length} POSICIONES) · {PLANTILLAS[empresa.tipoSociedad]}
          </p>
        </div>
        {errRfc ? (
          <Badge className="bg-red-500 text-white border-red-400" icon={CircleX}>
            {errRfc}
          </Badge>
        ) : (
          <Badge className="bg-emerald-500 text-white border-emerald-400" icon={CircleCheck}>
            SOCIEDAD VALIDADA
          </Badge>
        )}
      </div>

      {/* Carga */}
      {(!p.m1.archivo || validando) && (
        <Card title="CARGAR ARCHIVO DE BALANZA" icon={CloudUpload} subtitle={`PERIODO ${MESES[p.mes]} ${ANIO} · SALDO INICIAL, CARGOS, ABONOS Y SALDO FINAL`}>
          {validando ? (
            <div className="grid md:grid-cols-2 gap-6 items-center">
              <div className="flex flex-col items-center justify-center py-8">
                <LoaderCircle className="animate-spin text-blue-900 mb-4" size={48} />
                <p className="text-xs font-black text-slate-700">VALIDANDO CUENTAS CONTRA EL CATÁLOGO PRECARGADO...</p>
              </div>
              <ol className="space-y-2">
                {VALIDACIONES.map((v, i) => (
                  <li key={v.id} className={cx('flex items-center gap-2 text-xs font-black', i + 1 < paso ? 'text-emerald-600' : i + 1 === paso ? 'text-blue-900' : 'text-slate-300')}>
                    {i + 1 < paso ? <CircleCheck size={16} /> : i + 1 === paso ? <LoaderCircle size={16} className="animate-spin" /> : <span className="h-4 w-4 rounded-full border-2 border-current" />}
                    {v.titulo}
                  </li>
                ))}
              </ol>
            </div>
          ) : puedeCapturar ? (
            <>
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setArrastrando(true);
                }}
                onDragLeave={() => setArrastrando(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setArrastrando(false);
                  onArchivo(e.dataTransfer.files?.[0]);
                }}
                className={cx(
                  'flex flex-col items-center justify-center w-full h-48 border-2 border-dashed rounded-xl cursor-pointer transition group',
                  arrastrando ? 'border-blue-600 bg-blue-50' : 'border-slate-300 bg-slate-50 hover:bg-slate-100',
                )}
              >
                <CloudUpload className="mb-3 text-slate-400 group-hover:text-blue-900" size={44} />
                <p className="text-sm text-slate-600 font-semibold">
                  <span className="font-black text-blue-900">HAGA CLIC PARA CARGAR</span> O ARRASTRE LA BALANZA
                </p>
                <p className="text-[10px] font-black text-slate-400 tracking-wider mt-1">EXCEL O CSV (MÁX. 10 MB)</p>
                <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => (onArchivo(e.target.files?.[0]), (e.target.value = ''))} />
              </label>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                  <Info size={14} /> SIN BASE DE DATOS: EL CONTENIDO DEL ARCHIVO SE SIMULA CON CIFRAS DE EJEMPLO DE LA EMPRESA.
                </p>
                <Button variant="secondary" icon={FileSpreadsheet} onClick={() => procesar(nombreEjemplo())}>
                  USAR BALANZA DE EJEMPLO
                </Button>
              </div>
            </>
          ) : (
            <Vacio icon={FileSpreadsheet} titulo="AÚN NO SE HA CARGADO LA BALANZA">
              LA CARGA Y VALIDACIÓN LA REALIZA EL CONTADOR (O SA) MIENTRAS EL PROCESO ESTÁ EN CAPTURA.
            </Vacio>
          )}
        </Card>
      )}

      {p.m1.archivo && !validando && val && (
        <>
          {/* Archivo */}
          <div className="bg-white rounded-xl border border-slate-200 px-5 py-3 flex flex-wrap items-center gap-4 shadow-sm">
            <FileSpreadsheet className="text-emerald-700" size={26} />
            <div className="flex-1 min-w-[200px]">
              <p className="text-xs font-black text-slate-800">{p.m1.archivo}</p>
              <p className="text-[10px] font-semibold text-slate-500">
                CARGADO {p.m1.fechaCarga ? fechaHora(p.m1.fechaCarga) : ''} · {filas.filter((f) => f.hoja).length} CUENTAS DE DETALLE · {filas.length} FILAS
              </p>
            </div>
            {p.m1.guardada ? (
              <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200" icon={CircleCheck}>
                BALANZA VALIDADA Y GUARDADA
              </Badge>
            ) : (
              <Badge className={val.bloqueante ? 'bg-red-50 text-red-700 border-red-200' : 'bg-emerald-50 text-emerald-700 border-emerald-200'} icon={val.bloqueante ? CircleAlert : CircleCheck}>
                {val.bloqueante ? 'CON INCIDENCIAS' : 'LISTA PARA GUARDAR'}
              </Badge>
            )}
            {puedeCapturar && (
              <Button variant="secondary" size="sm" icon={RefreshCw} onClick={() => inputRef.current?.click()}>
                VOLVER A CARGAR
              </Button>
            )}
            <input ref={inputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => (onArchivo(e.target.files?.[0]), (e.target.value = ''))} />
          </div>

          {/* Tarjetas de validación */}
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {VALIDACIONES.map((v) => {
              const r = resultadoValidacion(v.id, val, tol);
              const s = ST[r.st];
              return (
                <div key={v.id} className={cx('bg-white rounded-xl border border-slate-200 border-l-4 p-4 shadow-sm', s.c)}>
                  <h4 className="text-xs font-black text-slate-800">{v.titulo}</h4>
                  <p className="text-[10px] font-semibold text-slate-500 mt-0.5">{v.id === 'v3' ? `${v.desc}: ${money(tol)}` : v.desc}</p>
                  <div className={cx('mt-2.5 flex items-center gap-1.5 text-[11px] font-black', s.t)}>
                    <s.i size={15} /> {r.msg}
                  </div>
                  {v.id === 'v4' && (
                    <button onClick={() => setReporte(true)} className="mt-2 text-[10px] font-black text-blue-800 hover:underline">
                      VER REPORTE DE DIFERENCIAS ENTRE PERIODOS
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Alertas del diagrama */}
          {!p.m1.guardada && val.v0.length > 0 && (
            <Alerta tipo="error" titulo="ALERTA: FALTAN DATOS">
              NO SE PUEDE AVANZAR HASTA QUE LA CAPTURA ESTÉ COMPLETA. VERIFIQUE LAS COLUMNAS <span className="font-black bg-red-200 px-1 rounded">S.I., C, A Y S.F.</span> EN:{' '}
              {val.v0.map((f) => `${fmtClave(f.clave)} ${f.desc} (${f.campos.join(', ')})`).join(' · ')}
            </Alerta>
          )}
          {!p.m1.guardada && val.v3.errores.length > 0 && (
            <Alerta
              tipo="error"
              titulo={`DETENER: ERROR DE CUADRE DE SALDOS (DIFERENCIA > ${money(tol)})`}
              acciones={
                puedeCapturar && (
                  <Button variant="danger" size="sm" icon={RefreshCw} onClick={() => procesar(nombreEjemplo('_CORREGIDA'))}>
                    CARGAR BALANZA CORREGIDA
                  </Button>
                )
              }
            >
              {val.v3.errores.map((f) => `${fmtClave(f.clave)} ${f.desc}: S.F. REPORTADO ${money(f.sf)} VS CALCULADO ${money(f.calc)} (DIF. ${money(f.dif)})`).join(' · ')}. SOLO SE EDITA EL CONCEPTO; LOS IMPORTES SE CORRIGEN EN EL ARCHIVO DE ORIGEN.
            </Alerta>
          )}
          {!p.m1.guardada && val.v1.length > 0 && (
            <Alerta
              tipo="warn"
              titulo="CLAVES INEXISTENTES EN EL CATÁLOGO"
              acciones={
                editable && (
                  <Button variant="warning" size="sm" icon={FilePlus2} onClick={() => abrirCrear(val.v1[0])}>
                    CREAR NUEVA CLAVE
                  </Button>
                )
              }
            >
              {val.v1.map((f) => `${fmtClave(f.clave)} ${f.desc}`).join(' · ')}. CREE LA NUEVA CLAVE CONTABLE (SOLO SE PERMITE EDITAR LA DESCRIPCIÓN).
            </Alerta>
          )}
          {!p.m1.guardada && !val.bloqueante && (
            <Alerta
              tipo="ok"
              titulo="VALIDACIÓN CORRECTA: LA BALANZA CUMPLE LAS 5 VALIDACIONES"
              acciones={
                editable && (
                  <Button variant="success" icon={Save} onClick={acc.guardarBalanza}>
                    GUARDAR BALANZA VALIDADA
                  </Button>
                )
              }
            >
              {val.v3.tolerados.length > 0 && `DIFERENCIAS DENTRO DE TOLERANCIA (≤ ${money(tol)}): ${val.v3.tolerados.map((f) => `${f.desc} ${money(f.dif)}`).join(' · ')}. `}
              REVISE Y EDITE LOS CONCEPTOS DE SUBCUENTAS DE ACTIVO SI ES NECESARIO, Y GUARDE.
            </Alerta>
          )}

          {/* Tabla */}
          <div className="bg-white shadow-sm border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex flex-wrap justify-between items-center gap-3">
              <h3 className="font-black text-slate-700 text-xs">BALANZA {p.m1.guardada ? 'VALIDADA' : 'CARGADA'} · {editable ? 'EDICIÓN DE CONCEPTOS' : 'SOLO LECTURA'}</h3>
              <div className="flex items-center gap-2">
                {['TODAS', 'INCIDENCIAS'].map((x) => (
                  <button
                    key={x}
                    onClick={() => setFiltro(x)}
                    className={cx('text-[10px] font-black px-3 py-1 rounded-full border', filtro === x ? 'bg-blue-900 text-white border-blue-900' : 'bg-white text-slate-600 border-slate-300')}
                  >
                    {x === 'TODAS' ? 'TODAS LAS CUENTAS' : `SOLO INCIDENCIAS (${Object.keys(val.porFila).length})`}
                  </button>
                ))}
                <Button
                  variant="secondary"
                  size="sm"
                  icon={FileDown}
                  onClick={() =>
                    descargarCSV(`BALANZA_${empresa.rfc}_${MESES[p.mes]}_${ANIO}.csv`, [
                      ['CLAVE', 'CONCEPTO', 'NATURALEZA', 'SALDO INICIAL', 'CARGOS', 'ABONOS', 'SALDO FINAL'],
                      ...filas.map((f) => [fmtClave(f.clave), f.desc, f.nat, f.si ?? '', f.car ?? '', f.abo ?? '', f.sf ?? '']),
                    ])
                  }
                >
                  CSV
                </Button>
              </div>
            </div>
            <div className="overflow-x-auto scroll-fino">
              <table className="w-full text-[11px] tabular">
                <thead className="text-[10px] font-black text-slate-700 bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-3 text-center w-12">EDO.</th>
                    <th className="px-3 py-3 text-left">CLAVE (16 DÍGITOS)</th>
                    <th className="px-3 py-3 text-left min-w-[240px]">CONCEPTO {editable && '(EDITABLE)'}</th>
                    <th className="px-3 py-3 text-right">SALDO INICIAL</th>
                    <th className="px-3 py-3 text-right">CARGOS</th>
                    <th className="px-3 py-3 text-right">ABONOS</th>
                    <th className="px-3 py-3 text-right">SALDO FINAL</th>
                    <th className="px-3 py-3 text-center w-24">ACCIONES</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((f) => {
                    const marca = val.porFila[f.clave];
                    const regla = reglaEdicion(f);
                    const est = RUBRO_ESTILO[f.rubro];
                    const mayor = !f.hoja;
                    const celda = (x) =>
                      x === null || x === undefined ? (
                        <span className="text-[9px] font-black bg-red-600 text-white rounded px-1.5 py-0.5">FALTA</span>
                      ) : (
                        num(x)
                      );
                    return (
                      <tr
                        key={f.clave}
                        style={f.nivel === 1 ? { background: est.bg } : undefined}
                        className={cx(
                          'border-b border-slate-100',
                          f.nivel === 2 && 'bg-slate-50',
                          marca?.tipo === 'ERROR' || marca?.tipo === 'FALTA' ? 'bg-red-50' : marca?.tipo === 'NUEVA' ? 'bg-violet-50' : marca?.tipo === 'TOLERADO' ? 'bg-amber-50/70' : '',
                        )}
                      >
                        <td className="px-3 py-1.5 text-center">
                          {mayor ? (
                            <Sigma size={14} className="mx-auto text-slate-400" />
                          ) : marca ? (
                            <span title={marca.msg}>
                              {marca.tipo === 'TOLERADO' ? (
                                <TriangleAlert size={16} className="mx-auto text-amber-500" />
                              ) : marca.tipo === 'NUEVA' ? (
                                <FilePlus2 size={16} className="mx-auto text-violet-600" />
                              ) : (
                                <CircleX size={16} className="mx-auto text-red-600" />
                              )}
                            </span>
                          ) : (
                            <CircleCheck size={16} className="mx-auto text-emerald-500" />
                          )}
                        </td>
                        <td className="px-3 py-1.5">
                          <ClaveDigital clave={f.clave} compacta />
                        </td>
                        <td className={cx('px-3 py-1.5', f.nivel === 1 ? 'font-black' : f.nivel === 2 ? 'font-black pl-5' : f.nivel === 3 ? 'pl-8 font-semibold' : 'pl-12 font-semibold')}>
                          {editable && regla.editable && !marca?.tipo?.match(/NUEVA/) ? (
                            <ConceptoEditable key={f.clave + f.desc} fila={f} onGuardar={(d, ant) => acc.editarConcepto(f.clave, d, ant)} />
                          ) : (
                            <span className="flex items-center gap-1.5" title={regla.motivo}>
                              {f.desc}
                              {f.hoja && !regla.editable && editable && '45678'.includes(f.rubro) && <Lock size={11} className="text-red-400" />}
                              {marca && <span className="text-[9px] font-black text-slate-500">· {marca.msg}</span>}
                            </span>
                          )}
                        </td>
                        <td className={cx('px-3 py-1.5 text-right', mayor && 'font-black')}>{celda(f.si)}</td>
                        <td className={cx('px-3 py-1.5 text-right', mayor && 'font-black')}>{celda(f.car)}</td>
                        <td className={cx('px-3 py-1.5 text-right', mayor && 'font-black')}>{celda(f.abo)}</td>
                        <td className={cx('px-3 py-1.5 text-right font-black', marca?.tipo === 'ERROR' && 'text-red-700')}>{celda(f.sf)}</td>
                        <td className="px-3 py-1.5 text-center">
                          {f.hoja && (
                            <div className="flex items-center justify-center gap-1">
                              {marca?.tipo === 'NUEVA' && editable && (
                                <button onClick={() => abrirCrear(f)} className="text-[9px] font-black bg-violet-600 text-white rounded px-2 py-1 hover:bg-violet-500">
                                  CREAR CLAVE
                                </button>
                              )}
                              {editable && (
                                <button
                                  onClick={() => toast('BLOQUEADO: NO SE PERMITE ELIMINAR CLAVES YA UTILIZADAS (TIENEN SALDOS O MOVIMIENTOS).', 'error')}
                                  className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50"
                                  title="ELIMINAR CLAVE"
                                >
                                  <Trash2 size={14} />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-800 text-white text-[11px] font-black">
                  <tr>
                    <td colSpan={3} className="px-3 py-2.5">
                      SUMAS IGUALES (SALDO FINAL): DEUDORAS {money(val.sumas.deudoras)} · ACREEDORAS {money(val.sumas.acreedoras)}
                    </td>
                    <td colSpan={5} className="px-3 py-2.5 text-right">
                      {Math.abs(val.sumas.dif) <= tol ? (
                        <span className="text-emerald-300">CUADRA {val.sumas.dif !== 0 && `(DIF. TOLERADA ${money(val.sumas.dif)})`}</span>
                      ) : (
                        <span className="text-red-300">NO CUADRA: DIFERENCIA {money(val.sumas.dif)}</span>
                      )}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-3 text-[10px] font-black text-slate-500">
                <span className="flex items-center gap-1">
                  <Pencil size={12} className="text-emerald-600" /> PERMITIDO: CONCEPTO DE SUBCUENTAS ANALÍTICAS DE ACTIVO (1)
                </span>
                <span className="flex items-center gap-1">
                  <Lock size={12} className="text-red-500" /> PROHIBIDO: CUENTAS DE RESULTADOS (4 AL 8)
                </span>
                <span className="flex items-center gap-1">
                  <Trash2 size={12} /> NO SE PERMITE ELIMINAR CLAVES UTILIZADAS
                </span>
              </div>
              {editable && (
                <Button icon={Save} disabled={val.bloqueante} onClick={acc.guardarBalanza} title={val.bloqueante ? 'RESUELVA LAS INCIDENCIAS PARA GUARDAR' : ''}>
                  GUARDAR BALANZA
                </Button>
              )}
              {p.m1.guardada && (
                <Button onClick={() => ir('modulo2')}>
                  CONTINUAR A MÓDULO 2 <ArrowRight size={14} />
                </Button>
              )}
            </div>
          </div>
        </>
      )}

      {/* Crear nueva clave */}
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
            <Button
              icon={Save}
              disabled={!descNueva.trim()}
              onClick={() => {
                acc.crearClave(crear.clave, descNueva.trim());
                setCrear(null);
              }}
            >
              CREAR CLAVE
            </Button>
          </>
        }
      >
        {crear && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <p className="text-[10px] font-black text-slate-400 tracking-widest mb-2">CLAVE DIGITAL (TOMADA DEL ARCHIVO, NO EDITABLE)</p>
              <ClaveDigital clave={crear.clave} />
              <div className="grid sm:grid-cols-3 gap-2 mt-3 text-[10px] font-black text-slate-600">
                <span>N1: {CATALOGO_MAP[crear.clave.slice(0, 4)]?.nombre}</span>
                <span>N2: {CATALOGO_MAP[crear.clave.slice(4, 8)]?.nombre}</span>
                <span>N3: {CATALOGO_MAP[codigoDeClave(crear.clave)]?.nombre}</span>
              </div>
              <p className="text-[10px] font-black text-slate-600 mt-2">NATURALEZA: {crear.nat === 'D' ? 'DEUDORA' : 'ACREEDORA'} · NIVEL N4 SUBCUENTA</p>
            </div>
            <Field label="DESCRIPCIÓN (ÚNICO CAMPO EDITABLE)">
              <TextInput value={descNueva} onChange={setDescNueva} autoFocus />
            </Field>
          </div>
        )}
      </Modal>

      {/* Reporte de diferencias entre periodos */}
      <Modal
        open={reporte}
        onClose={() => setReporte(false)}
        title={`REPORTE DE DIFERENCIAS ENTRE PERIODOS · ${p.mes === 0 ? 'APERTURA' : MESES[p.mes - 1]} → ${MESES[p.mes]}`}
        icon={FileSpreadsheet}
        size="lg"
        footer={
          <Button
            variant="secondary"
            icon={FileDown}
            onClick={() =>
              descargarCSV(`REPORTE_DIFERENCIAS_PERIODOS_${MESES[p.mes]}.csv`, [
                ['CLAVE', 'CONCEPTO', 'S.F. MES ANTERIOR', 'S.I. MES ACTUAL', 'DIFERENCIA'],
                ...(val?.v4.comparadas ?? []).map((f) => [fmtClave(f.clave), f.desc, f.anterior, f.si, f.dif]),
              ])
            }
          >
            DESCARGAR CSV
          </Button>
        }
      >
        {val && (
          <>
            <Alerta tipo={val.v4.errores.length ? 'error' : 'ok'} titulo={val.v4.errores.length ? `${val.v4.errores.length} DIFERENCIA(S) DETECTADA(S)` : 'SIN DIFERENCIAS: EL S.I. COINCIDE CON EL S.F. DEL MES ANTERIOR'} />
            <table className="w-full text-[11px] tabular mt-4">
              <thead className="bg-slate-100 text-[10px] font-black">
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
                    <td className="px-3 py-1.5 font-semibold">{f.desc}</td>
                    <td className="px-3 py-1.5 text-right">{num(f.anterior)}</td>
                    <td className="px-3 py-1.5 text-right">{num(f.si)}</td>
                    <td className={cx('px-3 py-1.5 text-right font-black', f.dif ? 'text-red-600' : 'text-emerald-600')}>{num(f.dif)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </Modal>
    </div>
  );
}
