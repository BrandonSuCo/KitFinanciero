import { useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from './auth';
import { useEmpresa } from './api/hooks';
import { Cargando, ErrorCarga } from './components/ui';
import { PwaEstado } from './components/PwaEstado';
import EmpresaLayout from './components/EmpresaLayout';
import Login from './views/Login';
import Inicio from './views/Inicio';
import Configuracion from './views/Admin';
import Resumen from './views/Resumen';
import Modulo1 from './views/Modulo1';
import Modulo2 from './views/Modulo2';
import Modulo3 from './views/Modulo3';
import Modulo4 from './views/Modulo4';
import { PortalCliente } from './views/Cedulas';

function Protegido() {
  const { usuario, cargando } = useAuth();
  const loc = useLocation();
  if (cargando) return <Cargando texto="VERIFICANDO SESIÓN..." />;
  if (!usuario) return <Navigate to="/login" state={{ desde: loc.pathname }} replace />;
  return <Outlet />;
}

function SoloInternos({ children }) {
  const { usuario } = useAuth();
  if (usuario.tipo === 'CLIENTE') return <Navigate to="/cliente" replace />;
  return children;
}

/** Configuración: visible y accesible solo para el rol SA. */
function SoloSA({ children }) {
  const { usuario } = useAuth();
  if (usuario.rol !== 'SA') return <Navigate to="/" replace />;
  return children;
}

const VISTAS = { resumen: Resumen, modulo1: Modulo1, modulo2: Modulo2, modulo3: Modulo3, modulo4: Modulo4 };
// Rutas anteriores (y enlaces de notificaciones) que ahora abren un modal dentro de Resumen
const MODALES = { catalogo: 'catalogo', cedulas: 'cedulas' };

function EmpresaPagina() {
  const { empresaId, vista = 'resumen' } = useParams();
  const navigate = useNavigate();
  const q = useEmpresa(empresaId);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [vista]);
  if (q.isLoading) return <Cargando />;
  if (q.error) return <div className="p-8"><ErrorCarga error={q.error} reintentar={q.refetch} /></div>;
  const empresa = q.data;
  const modal = MODALES[vista];
  const actual = modal ? 'resumen' : VISTAS[vista] ? vista : 'resumen';
  const Vista = VISTAS[actual];
  const ir = (v) => navigate(`/empresas/${empresaId}/${v}`);
  return (
    <EmpresaLayout empresa={empresa} vista={actual} ir={ir}>
      <div key={actual} className="animate-entrada">
        <Vista empresa={empresa} periodo={empresa.periodoActual} ir={ir} abrir={modal} />
      </div>
    </EmpresaLayout>
  );
}

function Raiz() {
  const { usuario } = useAuth();
  return usuario.tipo === 'CLIENTE' ? <Navigate to="/cliente" replace /> : <Inicio />;
}

export default function App() {
  return (
    <>
      <PwaEstado />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Protegido />}>
          <Route path="/" element={<Raiz />} />
          <Route path="/configuracion" element={<SoloInternos><SoloSA><Configuracion /></SoloSA></SoloInternos>} />
          <Route path="/admin" element={<Navigate to="/configuracion" replace />} />
          <Route path="/empresas/:empresaId/:vista?" element={<SoloInternos><EmpresaPagina /></SoloInternos>} />
          <Route path="/cliente" element={<PortalCliente />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
