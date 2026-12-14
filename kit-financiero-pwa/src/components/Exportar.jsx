import { FileDown, Printer } from 'lucide-react';
import { useDescargar } from '../api/hooks';
import { Button } from './ui';

const ETIQUETAS = { xlsx: 'XLSX', csv: 'CSV', pdf: 'PDF' };

/**
 * Botonera de exportación reutilizable.
 * `ruta` es el endpoint de descarga sin el parámetro de formato (se agrega `?formato=` o `&formato=`).
 */
export function BotonesExportar({ ruta, formatos = ['xlsx', 'csv', 'pdf'], imprimir, size = 'sm', disabled }) {
  const handleDescargar = useDescargar();
  const sep = ruta?.includes('?') ? '&' : '?';
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Exportar">
      {formatos.map((f) => (
        <Button key={f} size={size} variant="secondary" icon={FileDown} disabled={disabled || !ruta} onClick={() => handleDescargar(`${ruta}${sep}formato=${f}`)}>
          {ETIQUETAS[f] ?? f.toUpperCase()}
        </Button>
      ))}
      {imprimir && (
        <Button size={size} variant="secondary" icon={Printer} disabled={disabled} onClick={imprimir}>
          IMPRIMIR
        </Button>
      )}
    </div>
  );
}
