import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, Building2, CircleX, Eye, EyeOff, KeyRound, ShieldCheck, User } from 'lucide-react';
import { useAuth } from '../auth';
import { Button, Field, TextInput, cx } from '../components/ui';

export default function Login() {
  const { usuario: sesion, login } = useAuth();
  const navigate = useNavigate();
  const loc = useLocation();
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(false);

  if (sesion) return <Navigate to={sesion.tipo === 'CLIENTE' ? '/cliente' : '/'} replace />;

  const esCorreo = usuario.includes('@');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setCargando(true);
    setError(null);
    try {
      const u = await login(usuario.trim(), password);
      navigate(u.tipo === 'CLIENTE' ? '/cliente' : loc.state?.desde || '/', { replace: true });
    } catch (err) {
      setError(err);
      setPassword('');
    } finally {
      setCargando(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-100 via-slate-100 to-blue-100 p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex bg-blue-900 text-white p-4 rounded-2xl shadow-lg mb-5">
            <Building2 size={40} />
          </div>
          <h1 className="text-4xl sm:text-5xl font-black tracking-tight text-slate-900 leading-none">KIT FINANCIERO</h1>
          <p className="mt-3 text-sm sm:text-base font-bold tracking-[0.35em] text-blue-900">GRUPO MENDEZ</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white rounded-2xl border border-slate-200 shadow-xl p-6 sm:p-8 space-y-5" noValidate>
          <h2 className="text-sm font-bold text-slate-700 tracking-wide text-center">INICIAR SESIÓN</h2>
          <Field label="USUARIO O CORREO">
            <div className="relative">
              <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <TextInput value={usuario} onChange={setUsuario} sinMayusculas={esCorreo} className={cx('pl-9 py-2.5', esCorreo && 'normal-case')} autoFocus autoComplete="username" required />
            </div>
          </Field>
          <Field label="CONTRASEÑA">
            <div className="relative">
              <KeyRound size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <TextInput type={verPassword ? 'text' : 'password'} sinMayusculas value={password} onChange={setPassword} className="pl-9 pr-10 py-2.5 normal-case" autoComplete="current-password" required />
              <button type="button" onClick={() => setVerPassword((x) => !x)} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700" aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                {verPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </Field>
          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-xs font-bold text-red-700">
              <CircleX size={16} className="shrink-0 mt-0.5" />
              <span>
                {error.titulo}
                {error.detalle && <span className="block font-medium mt-0.5">{error.detalle}</span>}
              </span>
            </div>
          )}
          <Button type="submit" size="lg" className="w-full" icon={ShieldCheck} loading={cargando} disabled={!usuario.trim() || !password}>
            INGRESAR <ArrowRight size={16} />
          </Button>
        </form>
        <p className="text-center text-xs font-normal text-slate-400 mt-6 tracking-wide">© {new Date().getFullYear()} GRUPO MENDEZ · SISTEMA KIT FINANCIERO</p>
      </div>
    </main>
  );
}
