import { useEffect, useState } from 'react';
import { useStore } from './store';
import { Toasts } from './components/ui';
import Login from './views/Login';
import Inicio from './views/Inicio';
import Admin from './views/Admin';
import EmpresaLayout from './components/EmpresaLayout';
import Resumen from './views/Resumen';
import Catalogo from './views/Catalogo';
import Modulo1 from './views/Modulo1';
import Modulo2 from './views/Modulo2';
import Modulo3 from './views/Modulo3';
import Modulo4 from './views/Modulo4';
import { CedulasEmpresa, PortalCliente } from './views/Cedulas';

export default function App() {
  const { usuario, state } = useStore();
  const [empresaId, setEmpresaId] = useState(null);
  const [vista, setVista] = useState('resumen');
  const [pantalla, setPantalla] = useState('inicio');

  useEffect(() => {
    setEmpresaId(null);
    setVista('resumen');
    setPantalla('inicio');
  }, [usuario?.id]);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.getElementById('contenido')?.scrollTo(0, 0);
  }, [vista, empresaId, pantalla]);

  let contenido;
  if (!usuario) contenido = <Login />;
  else if (usuario.rol === 'CLIENTE') contenido = <PortalCliente />;
  else {
    const empresa = state.empresas.find((e) => e.id === empresaId);
    if (!empresa) {
      contenido =
        pantalla === 'admin' && usuario.rol === 'SA' ? (
          <Admin onVolver={() => setPantalla('inicio')} />
        ) : (
          <Inicio
            onAdmin={() => setPantalla('admin')}
            onAbrir={(id, v = 'resumen') => {
              setEmpresaId(id);
              setVista(v);
            }}
          />
        );
    } else {
      const props = { empresa, ir: setVista };
      const vistas = {
        resumen: <Resumen {...props} />,
        catalogo: <Catalogo {...props} />,
        modulo1: <Modulo1 {...props} />,
        modulo2: <Modulo2 {...props} />,
        modulo3: <Modulo3 {...props} />,
        modulo4: <Modulo4 {...props} />,
        cedulas: <CedulasEmpresa {...props} />,
      };
      contenido = (
        <EmpresaLayout empresa={empresa} vista={vista} setVista={setVista} onCambiarEmpresa={() => setEmpresaId(null)}>
          <div key={vista} className="animate-entrada">
            {vistas[vista] ?? vistas.resumen}
          </div>
        </EmpresaLayout>
      );
    }
  }

  return (
    <>
      {contenido}
      <Toasts />
    </>
  );
}
