import { useState } from 'react';
import { CircleCheck, CircleX, ClipboardCheck, Eye, FileCheck, FileDown, FolderOpen, Landmark, LoaderCircle, Lock, Play, Printer, ShieldCheck, Stamp, TriangleAlert, Undo2 } from 'lucide-react';
import { useAuth } from '../auth';
import { api, descargar } from '../api/cliente';
import { useAccion, useChecklist, usePrevia } from '../api/hooks';
import { Alerta, Button, Cargando, Modal, PageHeader, cx } from '../components/ui';
import { Bloqueado, DevolverModal } from '../components/Proceso';
import { DocumentoCedula } from '../components/Documentos';
import { fechaHora, money } from '../lib/format';

function Cruce({ n, titulo, filas, dif, tol, extra, visible }) {
  const ok = dif <= tol;
  const e = dif === 0 ? ['(OK)', 'text-emerald-600'] : ok ? ['(TOLERADO)', 'text-emerald-600'] : ['(NO COINCIDE)', 'text-red-600'];
  return (
    <div className={cx('bg-white p-5 rounded-xl shadow-sm border-2 transition', !visible ? 'border-slate-200 opacity-40' : ok ? 'border-emerald-200' : 'border-red-300')}>
      <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3 mb-3">
        <h4 className="font-bold text-slate-700 text-xs">
          CHECKLIST {n}: {titulo}
        </h4>
        {visible && (ok ? <CircleCheck className="text-emerald-500 shrink-0" size={20} /> : <CircleX className="text-red-500 shrink-0" size={20} />)}
      </div>
      <div className="space-y-2.5">
        {filas.map(([l, v]) => (
          <div key={l} className="flex justify-between items-center gap-3 text-xs font-normal text-slate-600">
            <span>{l}</span>
            <span className="font-mono text-slate-900 tabular">{visible ? money(v) : '—'}</span>
          </div>
        ))}
        {extra}
        <div className="pt-3 border-t border-slate-200 flex justify-between items-center text-xs font-bold">
          <span className="text-slate-800">DIFERENCIA:</span>
          <span className={cx('font-mono tabular', visible ? e[1] : 'text-slate-300')}>{visible ? `${money(dif)} ${e[0]}` : '—'}</span>
        </div>
      </div>
    </div>
  );
}

const PASOS = ['VALIDACIÓN DE TOLERANCIA', 'CHECKLIST 1', 'CHECKLIST 2', 'CHECKLIST 3'];

export default function Modulo4({ empresa, periodo: p, ir }) {
  const { puede } = useAuth();
  const { ejecutar, ocupado } = useAccion();
  const [corriendo, setCorriendo] = useState(-1);
  const [preview, setPreview] = useState(false);
  const [detener, setDetener] = useState(false);
  const chk = useChecklist(p?.id);
  const previa = usePrevia(p?.id, preview && p?.estado !== 'PUBLICADO');

  if (!p) return null;
  if (!['APROBADO', 'PUBLICADO'].includes(p.estado)) {
    return (
      <div className="space-y-6">
        <PageHeader titulo="MÓDULO 4: REPORTE MENSUAL" subtitulo="CHECKLIST FINAL Y CONTROL DE CALIDAD" icon={ClipboardCheck} />
        <Bloqueado periodo={p} modulo="REPORTE MENSUAL" ir={ir} />
      </div>
    );
  }

  const publicado = p.estado === 'PUBLICADO';
  const v = chk.data?.vigente;
  const c = v?.detalle;
  const tol = Number(v?.tolerancia ?? 5);
  const visible = !!v && corriendo < 0;
  const ok = visible && v.ok;

  const ejecutarCruces = async () => {
    let i = 0;
    setCorriendo(0);
    const t = setInterval(() => setCorriendo(++i > 3 ? 3 : i), 380);
    try {
      await Promise.all([ejecutar(() => api(`/periodos/${p.id}/checklist`, { method: 'POST' }), { clave: 'cruces' }), new Promise((r) => setTimeout(r, 1600))]);
    } catch {
      /* aviso mostrado */
    } finally {
      clearInterval(t);
      setCorriendo(-1);
    }
  };
  const publicar = () => ejecutar(() => api(`/periodos/${p.id}/publicar`, { method: 'POST' }), { exito: 'RESUMEN EJECUTIVO EMITIDO Y PUBLICADO EN EL CATÁLOGO DE CÉDULAS.', clave: 'publicar' }).then(() => setPreview(false)).catch(() => {});
  const textoDiscrepancia = c
    ? `DIFERENCIA DE ${money(v.difMaxima)} (> ${money(tol)}) EN LOS CRUCES DEL CHECKLIST FINAL. ${c.c1.dif > tol ? 'EL RESULTADO CONTABLE DEL PAPEL DE TRABAJO (M2) NO COINCIDE CON EL ESTADO DE RESULTADOS (M3). RECALCULAR PAPELES.' : 'REVISAR PAPELES DE TRABAJO.'}`
    : '';

  return (
    <div className="space-y-6">
      <PageHeader
        titulo="MÓDULO 4: REPORTE MENSUAL"
        subtitulo={`COMPARAR INFORMACIÓN ENTRE M1, M2 Y M3 · TOLERANCIA MÁXIMA ${money(tol)} · CHECKLIST FINAL`}
        icon={ClipboardCheck}
        acciones={
          p.m3.generados &&
          !publicado &&
          puede('checklist') && (
            <Button icon={v ? Play : FileCheck} onClick={ejecutarCruces} loading={corriendo >= 0}>
              {v ? 'VOLVER A EJECUTAR CRUCES' : 'EJECUTAR CRUCES AUTOMÁTICOS'}
            </Button>
          )
        }
      />

      {!p.m3.generados && !publicado && (
        <Alerta tipo="warn" titulo="PRIMERO GENERE LOS ESTADOS FINANCIEROS (MÓDULO 3)" acciones={<Button size="sm" icon={Landmark} onClick={() => ir('modulo3')}>IR A MÓDULO 3</Button>}>
          LOS CRUCES COMPARAN LA BALANZA (M1), LOS PAPELES DE TRABAJO (M2) Y LOS ESTADOS FINANCIEROS (M3).
        </Alerta>
      )}
      {chk.isLoading && <Cargando />}

      {corriendo >= 0 && (
        <div className="bg-white rounded-xl border border-blue-200 p-4 flex flex-wrap gap-4">
          {PASOS.map((s, i) => (
            <span key={s} className={cx('flex items-center gap-1.5 text-xs font-bold', i < corriendo ? 'text-emerald-600' : i === corriendo ? 'text-blue-900' : 'text-slate-300')}>
              {i < corriendo ? <CircleCheck size={15} /> : i === corriendo ? <LoaderCircle size={15} className="animate-spin" /> : <span className="h-3.5 w-3.5 rounded-full border-2 border-current" />}
              {s}
            </span>
          ))}
        </div>
      )}

      {visible && (
        <div className={cx('p-5 rounded-xl border flex flex-wrap items-center gap-5 shadow-sm', ok ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200')}>
          <div className={cx('p-4 rounded-full', ok ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700')}>{ok ? <ShieldCheck size={28} /> : <Lock size={28} />}</div>
          <div className="flex-1 min-w-[240px]">
            <h3 className={cx('text-lg font-bold', ok ? 'text-emerald-800' : 'text-red-800')}>{ok ? 'CONTROL DE CALIDAD APROBADO' : 'BLOQUEO DE AUDITORÍA ACTIVO'}</h3>
            <p className={cx('text-xs font-semibold mt-1', ok ? 'text-emerald-700' : 'text-red-700')}>
              {ok
                ? `TODAS LAS VALIDACIONES Y CRUCES AUTOMÁTICOS ESTÁN DENTRO DE LA TOLERANCIA DE ${money(tol)} (DIFERENCIA MÁXIMA ${money(v.difMaxima)}).`
                : `SE DETECTÓ UNA DIFERENCIA DE ${money(v.difMaxima)}, SUPERIOR A LA TOLERANCIA DE ${money(tol)}. LA EMISIÓN DEL REPORTE ESTÁ DETENIDA.`}
            </p>
            <p className="text-xs font-normal text-slate-500 mt-1">ÚLTIMA EJECUCIÓN: {fechaHora(v.ejecutadoEn)}</p>
          </div>
          {!ok && !publicado && puede('checklist') && (
            <Button variant="danger" icon={Undo2} onClick={() => setDetener(true)}>
              REPORTAR DISCREPANCIAS Y DETENER EMISIÓN
            </Button>
          )}
        </div>
      )}

      {(p.m3.generados || publicado) && (
        <>
          <div className={cx('rounded-xl border-2 p-4 flex flex-wrap items-center gap-3 bg-white', !visible ? 'border-slate-200' : c.toleranciaOk ? 'border-emerald-200' : 'border-red-300')}>
            <TriangleAlert className={!visible ? 'text-slate-300' : c.toleranciaOk ? 'text-emerald-600' : 'text-red-600'} size={22} />
            <div className="flex-1">
              <p className="text-xs font-bold text-slate-800">VALIDACIÓN DE TOLERANCIA: ¿LA DIFERENCIA SE MANTIENE ≤ {money(tol)}?</p>
              <p className="text-xs font-normal text-slate-500">SI CUALQUIER DIFERENCIA ENTRE MÓDULOS SUPERA LA TOLERANCIA SE ACTIVA EL BLOQUEO DE AUDITORÍA.</p>
            </div>
            <span className={cx('text-sm font-bold tabular', !visible ? 'text-slate-300' : c.toleranciaOk ? 'text-emerald-700' : 'text-red-700')}>{visible ? `DIF. MÁX. ${money(v.difMaxima)} · ${c.toleranciaOk ? 'SÍ' : 'NO'}` : 'PENDIENTE'}</span>
          </div>
          <h3 className="text-sm font-bold text-slate-800">CRUCES AUTOMÁTICOS DE CONCILIACIÓN</h3>
          <div className="grid lg:grid-cols-3 gap-5">
            <Cruce n={1} titulo="¿RESULTADO CONTABLE COINCIDE ENTRE ER, RESULTADO FISCAL Y BALANCE GENERAL?" visible={visible} tol={tol} dif={c?.c1.dif ?? 0} filas={[['ESTADO DE RESULTADOS (M3)', c?.c1.er], ['PAPEL ER CONTABLE / FISCAL (M2)', c?.c1.m2], ['BALANCE GENERAL · RESULTADO (M3)', c?.c1.bg]]} />
            <Cruce n={2} titulo="¿COSTO DE LO VENDIDO COINCIDE CON EL ESTADO DE RESULTADOS?" visible={visible} tol={tol} dif={c?.c2.dif ?? 0} filas={[['COSTO DE LO VENDIDO (M2)', c?.c2.m2], ['ESTADO DE RESULTADOS (M3)', c?.c2.er]]} />
            <Cruce
              n={3}
              titulo="¿PAPELES DE TRABAJO COINCIDEN CON LA BALANZA DE COMPROBACIÓN?"
              visible={visible}
              tol={tol}
              dif={c?.c3.dif ?? 0}
              filas={[['SALDOS PAPELES DE TRABAJO (M2)', c?.c3.papeles], ['SALDOS BALANZA (M1)', c?.c3.balanza]]}
              extra={
                visible && (
                  <div className="rounded-lg bg-slate-50 p-2 space-y-1">
                    {c.c3.detalle.map(([l, a]) => (
                      <div key={l} className="flex justify-between text-xs font-normal text-slate-500">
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

      {(ok || publicado) && corriendo < 0 && (
        <div className={cx('rounded-xl p-6 shadow-lg text-white flex flex-wrap items-center gap-5', publicado ? 'bg-blue-900' : 'bg-slate-800')}>
          <div className="bg-white/10 p-4 rounded-full">{publicado ? <FolderOpen size={28} /> : <Stamp size={28} />}</div>
          <div className="flex-1 min-w-[240px]">
            <h4 className="font-bold text-lg">{publicado ? 'RESUMEN EJECUTIVO MENSUAL EMITIDO Y PUBLICADO' : 'CHECKLIST FINAL COMPLETO · RESUMEN EJECUTIVO LISTO'}</h4>
            <p className="text-xs font-normal text-slate-300 mt-1">
              {publicado
                ? `${p.texto}: CÉDULAS AUTORIZADAS DISPONIBLES EN EL CATÁLOGO DE CÉDULAS. FIN DEL FLUJO OPERATIVO.`
                : puede('publicar')
                  ? 'REVISE EL RESUMEN EJECUTIVO Y AUTORICE SU PUBLICACIÓN EN EL CATÁLOGO DE CÉDULAS DEL CLIENTE.'
                  : 'PENDIENTE DE AUTORIZACIÓN: SOLO EL SOCIO O EL SA PUEDEN EMITIR Y PUBLICAR LAS CÉDULAS.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {publicado ? (
              <Button variant="success" icon={FolderOpen} onClick={() => ir('cedulas')}>
                VER CÉDULAS
              </Button>
            ) : (
              <>
                <Button variant="secondary" icon={Eye} onClick={() => setPreview(true)}>
                  VER RESUMEN EJECUTIVO
                </Button>
                {puede('publicar') && (
                  <Button variant="success" icon={Stamp} loading={ocupado === 'publicar'} onClick={publicar}>
                    AUTORIZAR Y PUBLICAR
                  </Button>
                )}
              </>
            )}
          </div>
        </div>
      )}
      {publicado && (
        <div className="text-center py-2">
          <span className="inline-flex items-center gap-2 bg-blue-600 text-white rounded-full px-5 py-2 text-xs font-bold shadow">
            <CircleCheck size={16} /> FIN DE FLUJO OPERATIVO · {p.texto}
          </span>
        </div>
      )}

      <Modal
        open={preview}
        onClose={() => setPreview(false)}
        title={`RESUMEN EJECUTIVO MENSUAL · ${p.texto} (VISTA PREVIA)`}
        icon={FileCheck}
        size="lg"
        footer={
          <>
            <Button variant="secondary" icon={FileDown} onClick={() => descargar(`/periodos/${p.id}/resumen-ejecutivo/previa?formato=pdf`)}>
              PDF BORRADOR
            </Button>
            <Button variant="secondary" icon={Printer} onClick={() => window.print()}>
              IMPRIMIR
            </Button>
            {puede('publicar') && (
              <Button variant="success" icon={Stamp} loading={ocupado === 'publicar'} onClick={publicar}>
                AUTORIZAR Y PUBLICAR
              </Button>
            )}
          </>
        }
      >
        {previa.isLoading ? <Cargando /> : previa.data && <DocumentoCedula empresa={empresa} contenido={previa.data} firmas={empresa.firmas} color={empresa.formatoCliente?.color} borrador />}
      </Modal>

      {detener && (
        <DevolverModal
          open
          titulo="REPORTAR DISCREPANCIAS Y DETENER EMISIÓN"
          textoInicial={textoDiscrepancia}
          cargando={ocupado === 'detener'}
          onClose={() => setDetener(false)}
          onConfirmar={(texto) =>
            ejecutar(() => api(`/periodos/${p.id}/detener-emision`, { method: 'POST', body: { texto } }), { exito: 'EMISIÓN DETENIDA. SE DEVOLVIÓ A CAPTURA PARA CORRECCIÓN.', clave: 'detener' }).then(() => setDetener(false))
          }
        />
      )}
    </div>
  );
}
