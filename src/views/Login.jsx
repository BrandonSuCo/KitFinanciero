import { useState } from 'react';
import { ArrowRight, Building2, CircleX, KeyRound, RotateCcw, ShieldCheck, User } from 'lucide-react';
import { useStore } from '../store';
import { Button, Field, Modal, RolBadge, TextInput, cx } from '../components/ui';
import { ROLES, USUARIOS } from '../data/seed';

const FLUJO = ['CATÁLOGO 16 DÍGITOS', 'M1 BALANZA', 'M2 PAPELES', 'REVISIÓN', 'M3 ESTADOS', 'M4 CHECKLIST', 'CÉDULAS'];

export default function Login() {
  const { setUsuario, reiniciar, toast } = useStore();
  const [usuario, setUsr] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(false);
  const [confirmarReset, setConfirmarReset] = useState(false);

  const ingresar = (e) => {
    e?.preventDefault();
    const u = USUARIOS.find((x) => x.usuario === usuario.trim().toUpperCase() && x.password === password.trim().toUpperCase());
    if (!u) {
      setError(true);
      return;
    }
    setError(false);
    setUsuario(u);
  };

  const elegir = (u) => {
    setUsr(u.usuario);
    setPassword(u.password);
    setError(false);
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-[1.05fr_1fr] bg-slate-100">
      {/* Panel institucional */}
      <div className="hidden lg:flex flex-col justify-between bg-blue-950 text-white p-12 relative overflow-hidden">
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-blue-800/40" />
        <div className="absolute -left-16 bottom-10 h-56 w-56 rounded-full bg-blue-900/60" />
        <div className="relative">
          <div className="flex items-center gap-3">
            <div className="bg-blue-600 p-3 rounded-xl shadow-lg">
              <Building2 size={30} />
            </div>
            <div>
              <p className="font-black tracking-[0.25em] text-sm">KIT FINANCIERO</p>
              <p className="text-[10px] font-bold text-blue-300 tracking-[0.35em]">SISTEMA 2026</p>
            </div>
          </div>
          <h1 className="text-4xl font-black mt-14 leading-tight">
            AUTOMATIZACIÓN Y<br />
            VALIDACIÓN CONTABLE
          </h1>
          <p className="text-blue-200 font-semibold text-sm mt-4 max-w-md leading-relaxed">
            FLUJO DEL SISTEMA, VALIDACIONES CONTABLES Y GENERACIÓN AUTOMATIZADA DE ESTADOS FINANCIEROS Y CÉDULAS.
          </p>
        </div>
        <div className="relative">
          <p className="text-[10px] font-black text-blue-300 tracking-[0.3em] mb-3">FLUJO OPERATIVO</p>
          <div className="flex flex-wrap gap-2">
            {FLUJO.map((f, i) => (
              <span key={f} className="flex items-center gap-2 text-[10px] font-black bg-white/10 border border-white/15 rounded-full px-3 py-1.5">
                <span className="text-blue-300">{i + 1}</span> {f}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Acceso */}
      <div className="flex flex-col items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md">
          <div className="lg:hidden flex items-center gap-3 mb-8">
            <div className="bg-blue-900 p-3 rounded-xl text-white">
              <Building2 size={26} />
            </div>
            <p className="font-black text-lg">SISTEMA KIT FINANCIERO 2026</p>
          </div>
          <h2 className="text-2xl font-black text-slate-800">INICIAR SESIÓN</h2>
          <p className="text-xs font-semibold text-slate-500 mt-1">INGRESE USUARIO Y CONTRASEÑA. EL SISTEMA DETERMINA SU ROL Y PERMISOS.</p>

          <form onSubmit={ingresar} className="mt-6 space-y-4 bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
            <Field label="USUARIO">
              <div className="relative">
                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <TextInput value={usuario} onChange={setUsr} className="pl-9" placeholder="EJ. CONTADOR" autoFocus />
              </div>
            </Field>
            <Field label="CONTRASEÑA">
              <div className="relative">
                <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <TextInput type="password" value={password} onChange={setPassword} className="pl-9" placeholder="••••••••" />
              </div>
            </Field>
            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-xs font-black text-red-700">
                <CircleX size={16} /> ACCESO DENEGADO: CREDENCIALES INVÁLIDAS
              </div>
            )}
            <Button type="submit" size="lg" className="w-full" icon={ShieldCheck}>
              INGRESAR AL SISTEMA <ArrowRight size={16} />
            </Button>
          </form>

          <div className="mt-6">
            <p className="text-[10px] font-black text-slate-500 tracking-[0.2em] mb-2">PERFILES DE DEMOSTRACIÓN · UN PERFIL POR ROL · CONTRASEÑA: KIT2026</p>
            <div className="grid gap-2">
              {USUARIOS.map((u) => (
                <button
                  key={u.id}
                  onClick={() => elegir(u)}
                  className={cx(
                    'flex items-center gap-3 rounded-xl border bg-white px-3 py-2.5 text-left transition hover:border-blue-400 hover:shadow-sm',
                    usuario === u.usuario ? 'border-blue-600 ring-2 ring-blue-600/20' : 'border-slate-200',
                  )}
                >
                  <div className="min-w-[96px]">
                    <RolBadge rol={u.rol} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-black text-slate-800 truncate">
                      {u.usuario} · {u.nombre}
                    </p>
                    <p className="text-[10px] font-semibold text-slate-500 truncate">{ROLES[u.rol].desc}</p>
                  </div>
                </button>
              ))}
            </div>
            <button onClick={() => setConfirmarReset(true)} className="mt-4 text-[10px] font-black text-slate-400 hover:text-red-600 flex items-center gap-1.5 mx-auto">
              <RotateCcw size={12} /> REINICIAR DATOS DE DEMOSTRACIÓN
            </button>
          </div>
        </div>
      </div>

      <Modal
        open={confirmarReset}
        onClose={() => setConfirmarReset(false)}
        title="REINICIAR DEMOSTRACIÓN"
        icon={RotateCcw}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmarReset(false)}>
              CANCELAR
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                reiniciar();
                setConfirmarReset(false);
                toast('DATOS DE DEMOSTRACIÓN RESTABLECIDOS.');
              }}
            >
              REINICIAR
            </Button>
          </>
        }
      >
        <p className="text-sm font-semibold text-slate-600">SE PERDERÁ EL AVANCE CAPTURADO EN ESTE NAVEGADOR Y LAS EMPRESAS VOLVERÁN A SU ESTADO INICIAL.</p>
      </Modal>
    </div>
  );
}
