import { useMemo, useState } from 'react';
import { ArrowRight, CircleCheck, CircleX, ClipboardCheck, Eye, FileCheck, FolderOpen, Landmark, LoaderCircle, Lock, Play, Printer, ShieldCheck, Stamp, TriangleAlert, Undo2 } from 'lucide-react';
import { useStore } from '../store';
import { Alerta, Button, Modal, PageHeader, cx } from '../components/ui';
import { Bloqueado, DevolverModal } from '../components/Proceso';
import { DocumentoCedula } from '../components/Documentos';
import { ANIO, puede, usuarioPorId } from '../data/seed';
import { crucesM4 } from '../lib/contabilidad';
import { MESES, esperar, fechaHora, money } from '../lib/format';
import { desbloqueado34 } from '../lib/flujo';
import { useAcciones } from '../lib/acciones';

function estadoDif(dif, tol) {
  if (dif === 0) return { txt: '(OK)', c: 'text-emerald-600' };
  if (dif <= tol) return { txt: '(TOLERADO)', c: 'text-emerald-600' };
  return { txt: '(NO COINCIDE)', c: 'text-red-600' };
}

function Cruce({ n, titulo, filas, dif, tol, extra, visible }) {
  const e = estadoDif(dif, tol);
  const ok = dif <= tol;
  return (
    <div className={cx('bg-white p-5 rounded-xl shadow-sm border-2 transition', !visible ? 'border-slate-200 opacity-40' : ok ? 'border-emerald-200' : 'border-red-300')}>
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 mb-3">
        <h4 className="font-black text-slate-700 text-xs">
          CHECKLIST {n}: {titulo}
        </h4>
        {visible && (ok ? <CircleCheck className="text-emerald-500 shrink-0" size={20} /> : <CircleX className="text-red-500 shrink-0" size={20} />)}
      </div>
      <div className="space-y-2.5">
        {filas.map(([l, v]) => (
          <div key={l} className="flex justify-between items-center gap-3 text-[11px] font-bold text-slate-600">
            <span>{l}</span>
            <span className="font-mono text-slate-900 tabular">{visible ? money(v) : '—'}</span>
          </div>
        ))}
        {extra}
        <div className="pt-3 border-t border-slate-200 flex justify-between items-center text-xs font-black">
          <span className="text-slate-800">DIFERENCIA:</span>
          <span className={cx('font-mono tabular', visible ? e.c : 'text-slate-300')}>{visible ? `${money(dif)} ${e.txt}` : '—'}</span>
        </div>
      </div>
    </div>
  );
}

export default function Modulo4({ empresa, ir }) {
  const { state, usuario } = useStore();
  const acc = useAcciones(empresa);
  const tol = state.parametros.tolerancia;
  const p = empresa.proceso;
  const [corriendo, setCorriendo] = useState(-1);
  const [preview, setPreview] = useState(false);
  const [detener, setDetener] = useState(false);
  const cruces = useMemo(() => crucesM4(empresa, p, tol), [empresa, p, tol]);

  if (!desbloqueado34(empresa)) {
    return (
      <div className="space-y-6">
        <PageHeader titulo="MÓDULO 4: REPORTE MENSUAL" subtitulo="CHECKLIST FINAL Y CONTROL DE CALIDAD" icon={ClipboardCheck} />
        <Bloqueado empresa={empresa} modulo="REPORTE MENSUAL" ir={ir} />
      </div>
    );
  }

  const publicado = p.estado === 'PUBLICADO';
  const visible = p.m4.ejecutado || publicado;
  const ok = visible && cruces.ok;
  const bloqueo = p.m4.ejecutado && !cruces.ok && !publicado;

  const ejecutarCruces = async () => {
    for (let i = 0; i < 4; i++) {
      setCorriendo(i);
      await esperar(450);
    }
    acc.ejecutarM4(cruces.ok, cruces.maxDif);
    setCorriendo(-1);
  };

  const pasosEjec = ['VALIDACIÓN DE TOLERANCIA', 'CHECKLIST 1', 'CHECKLIST 2', 'CHECKLIST 3'];
  const cedulaPreview = { tipo: 'RESUMEN', mes: p.mes, autorizo: publicado ? empresa.cedulas.find((c) => c.mes === p.mes)?.autorizo ?? usuario.id : usuario.id, publicada: new Date().toISOString() };
  const textoDiscrepancia = `DIFERENCIA DE ${money(cruces.maxDif)} (> ${money(tol)}) EN LOS CRUCES DEL CHECKLIST FINAL. ${cruces.c1.dif > tol ? 'RESULTADO CONTABLE DEL PAPEL DE TRABAJO (M2) NO COINCIDE CON EL ESTADO DE RESULTADOS (M3). RECALCULAR PAPELES.' : 'REVISAR PAPELES DE TRABAJO.'}`;

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="MÓDULO 4: REPORTE MENSUAL"
        subtitulo={`COMPARAR INFORMACIÓN ENTRE M1, M2 Y M3 · TOLERANCIA MÁXIMA ${money(tol)} · CHECKLIST FINAL`}
        icon={ClipboardCheck}
        acciones={
          p.m3.generados &&
          !publicado &&
          puede(usuario.rol, 'checklist') && (
            <Button icon={p.m4.ejecutado ? Play : FileCheck} onClick={ejecutarCruces} loading={corriendo >= 0}>
              {p.m4.ejecutado ? 'VOLVER A EJECUTAR CRUCES' : 'EJECUTAR CRUCES AUTOMÁTICOS'}
            </Button>
          )
        }
      />

      {!p.m3.generados && !publicado && (
        <Alerta
          tipo="warn"
          titulo="PRIMERO GENERE LOS ESTADOS FINANCIEROS (MÓDULO 3)"
          acciones={
            <Button size="sm" icon={Landmark} onClick={() => ir('modulo3')}>
              IR A MÓDULO 3
            </Button>
          }
        >
          LOS CRUCES COMPARAN LA BALANZA (M1), LOS PAPELES DE TRABAJO (M2) Y LOS ESTADOS FINANCIEROS (M3).
        </Alerta>
      )}

      {corriendo >= 0 && (
        <div className="bg-white rounded-xl border border-blue-200 p-4 flex flex-wrap gap-4">
          {pasosEjec.map((s, i) => (
            <span key={s} className={cx('flex items-center gap-1.5 text-[11px] font-black', i < corriendo ? 'text-emerald-600' : i === corriendo ? 'text-blue-900' : 'text-slate-300')}>
              {i < corriendo ? <CircleCheck size={15} /> : i === corriendo ? <LoaderCircle size={15} className="animate-spin" /> : <span className="h-3.5 w-3.5 rounded-full border-2 border-current" />}
              {s}
            </span>
          ))}
        </div>
      )}

      {/* Estado del control de calidad */}
      {visible && corriendo < 0 && (
        <div className={cx('p-5 rounded-xl border flex flex-wrap items-center gap-5 shadow-sm', ok ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200')}>
          <div className={cx('p-4 rounded-full', ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700')}>{ok ? <ShieldCheck size={28} /> : <Lock size={28} />}</div>
          <div className="flex-1 min-w-[240px]">
            <h3 className={cx('text-lg font-black', ok ? 'text-emerald-800' : 'text-red-800')}>{ok ? 'CONTROL DE CALIDAD APROBADO' : 'BLOQUEO DE AUDITORÍA ACTIVO'}</h3>
            <p className={cx('text-xs font-bold mt-1', ok ? 'text-emerald-700' : 'text-red-700')}>
              {ok
                ? `TODAS LAS VALIDACIONES Y CRUCES AUTOMÁTICOS ESTÁN DENTRO DE LA TOLERANCIA DE ${money(tol)} (DIFERENCIA MÁXIMA ${money(cruces.maxDif)}).`
                : `SE DETECTÓ UNA DIFERENCIA DE ${money(cruces.maxDif)}, SUPERIOR A LA TOLERANCIA DE ${money(tol)}. LA EMISIÓN DEL REPORTE ESTÁ DETENIDA.`}
            </p>
            {p.m4.fecha && <p className="text-[10px] font-semibold text-slate-500 mt-1">ÚLTIMA EJECUCIÓN: {fechaHora(p.m4.fecha)}</p>}
          </div>
          {bloqueo && puede(usuario.rol, 'checklist') && (
            <Button variant="danger" icon={Undo2} onClick={() => setDetener(true)}>
              REPORTAR DISCREPANCIAS Y DETENER EMISIÓN
            </Button>
          )}
        </div>
      )}

      {(p.m3.generados || publicado) && (
        <>
          <div className={cx('rounded-xl border-2 p-4 flex flex-wrap items-center gap-3 bg-white', !visible ? 'border-slate-200' : cruces.toleranciaOk ? 'border-emerald-200' : 'border-red-300')}>
            <TriangleAlert className={!visible ? 'text-slate-300' : cruces.toleranciaOk ? 'text-emerald-600' : 'text-red-600'} size={22} />
            <div className="flex-1">
              <p className="text-xs font-black text-slate-800">VALIDACIÓN DE TOLERANCIA: ¿LA DIFERENCIA SE MANTIENE ≤ {money(tol)}?</p>
              <p className="text-[10px] font-semibold text-slate-500">SI CUALQUIER DIFERENCIA ENTRE MÓDULOS SUPERA LA TOLERANCIA SE ACTIVA EL BLOQUEO DE AUDITORÍA.</p>
            </div>
            <span className={cx('text-sm font-black tabular', !visible ? 'text-slate-300' : cruces.toleranciaOk ? 'text-emerald-700' : 'text-red-700')}>
              {visible ? `DIF. MÁX. ${money(cruces.maxDif)} · ${cruces.toleranciaOk ? 'SÍ' : 'NO'}` : 'PENDIENTE'}
            </span>
          </div>

          <h3 className="text-sm font-black text-slate-800">CRUCES AUTOMÁTICOS DE CONCILIACIÓN</h3>
          <div className="grid lg:grid-cols-3 gap-5">
            <Cruce
              n={1}
              titulo="¿RESULTADO CONTABLE COINCIDE ENTRE ER, RESULTADO FISCAL Y BALANCE GENERAL?"
              visible={visible}
              tol={tol}
              dif={cruces.c1.dif}
              filas={[
                ['ESTADO DE RESULTADOS (M3)', cruces.c1.er],
                ['PAPEL ER CONTABLE / FISCAL (M2)', cruces.c1.m2],
                ['BALANCE GENERAL · RESULTADO (M3)', cruces.c1.bg],
              ]}
            />
            <Cruce
              n={2}
              titulo="¿COSTO DE LO VENDIDO COINCIDE CON EL ESTADO DE RESULTADOS?"
              visible={visible}
              tol={tol}
              dif={cruces.c2.dif}
              filas={[
                ['COSTO DE LO VENDIDO (M2)', cruces.c2.m2],
                ['ESTADO DE RESULTADOS (M3)', cruces.c2.er],
              ]}
            />
            <Cruce
              n={3}
              titulo="¿PAPELES DE TRABAJO COINCIDEN CON LA BALANZA DE COMPROBACIÓN?"
              visible={visible}
              tol={tol}
              dif={cruces.c3.dif}
              filas={[
                ['SALDOS PAPELES DE TRABAJO (M2)', cruces.c3.papeles],
                ['SALDOS BALANZA (M1)', cruces.c3.balanza],
              ]}
              extra={
                visible && (
                  <div className="rounded-lg bg-slate-50 p-2 space-y-1">
                    {cruces.c3.detalle.map(([l, a]) => (
                      <div key={l} className="flex justify-between text-[9px] font-bold text-slate-500">
                        <span>{l}</span>
                        <span className="tabular">{money(a)}</span>
                      </div>
                    ))}
                  </div>
                )
              }
            />
          </div>
        </>
      )}

      {/* Emisión y publicación */}
      {ok && corriendo < 0 && (
        <div className={cx('rounded-xl p-6 shadow-lg text-white flex flex-wrap items-center gap-5', publicado ? 'bg-blue-900' : 'bg-slate-800')}>
          <div className="bg-white/10 p-4 rounded-full">{publicado ? <FolderOpen size={28} /> : <Stamp size={28} />}</div>
          <div className="flex-1 min-w-[240px]">
            <h4 className="font-black text-lg">{publicado ? 'RESUMEN EJECUTIVO MENSUAL EMITIDO Y PUBLICADO' : 'CHECKLIST FINAL COMPLETO · RESUMEN EJECUTIVO LISTO'}</h4>
            <p className="text-xs font-semibold text-slate-300 mt-1">
              {publicado
                ? `${MESES[p.mes]} ${ANIO}: CÉDULAS AUTORIZADAS DISPONIBLES EN EL CATÁLOGO DE CÉDULAS. FIN DEL FLUJO OPERATIVO.`
                : puede(usuario.rol, 'publicar')
                  ? 'REVISE EL RESUMEN EJECUTIVO Y AUTORICE SU PUBLICACIÓN EN EL CATÁLOGO DE CÉDULAS DEL CLIENTE.'
                  : 'PENDIENTE DE AUTORIZACIÓN: SOLO EL SOCIO O EL SA PUEDEN EMITIR Y PUBLICAR LAS CÉDULAS.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" icon={Eye} onClick={() => setPreview(true)}>
              VER RESUMEN EJECUTIVO
            </Button>
            {publicado ? (
              <Button variant="success" icon={FolderOpen} onClick={() => ir('cedulas')}>
                VER CÉDULAS
              </Button>
            ) : (
              puede(usuario.rol, 'publicar') && (
                <Button variant="success" icon={Stamp} onClick={acc.publicar}>
                  AUTORIZAR Y PUBLICAR
                </Button>
              )
            )}
          </div>
        </div>
      )}

      {publicado && (
        <div className="text-center py-2">
          <span className="inline-flex items-center gap-2 bg-blue-600 text-white rounded-full px-5 py-2 text-xs font-black shadow">
            <CircleCheck size={16} /> FIN DE FLUJO OPERATIVO · {MESES[p.mes]} {ANIO}
          </span>
          {usuarioPorId(empresa.cedulas.find((c) => c.mes === p.mes)?.autorizo) && (
            <p className="text-[10px] font-bold text-slate-500 mt-2">AUTORIZÓ: {usuarioPorId(empresa.cedulas.find((c) => c.mes === p.mes)?.autorizo).nombre}</p>
          )}
        </div>
      )}

      <Modal
        open={preview}
        onClose={() => setPreview(false)}
        title={`RESUMEN EJECUTIVO MENSUAL · ${MESES[p.mes]} ${ANIO}${publicado ? '' : ' (VISTA PREVIA)'}`}
        icon={FileCheck}
        size="lg"
        footer={
          <>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
              IMPRIMIR / PDF
            </Button>
            {!publicado && puede(usuario.rol, 'publicar') && (
              <Button
                variant="success"
                icon={Stamp}
                onClick={() => {
                  acc.publicar();
                  setPreview(false);
                }}
              >
                AUTORIZAR Y PUBLICAR
              </Button>
            )}
            {publicado && (
              <Button onClick={() => (setPreview(false), ir('cedulas'))}>
                IR AL CATÁLOGO DE CÉDULAS <ArrowRight size={14} />
              </Button>
            )}
          </>
        }
      >
        <DocumentoCedula empresa={empresa} cedula={cedulaPreview} borrador={!publicado} />
      </Modal>

      {detener && <DevolverModal open onClose={() => setDetener(false)} onConfirmar={acc.detenerEmision} titulo="REPORTAR DISCREPANCIAS Y DETENER EMISIÓN" textoInicial={textoDiscrepancia} />}
    </div>
  );
}
